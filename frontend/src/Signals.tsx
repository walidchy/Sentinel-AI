import {useMemo,useState} from 'react'
import {CartesianGrid,ResponsiveContainer,Scatter,ScatterChart,Tooltip,XAxis,YAxis} from 'recharts'
import {currentLanguage,useText} from './i18n'
import {useData} from './api'
import {Badge,num,obj,pct,pretty,str,time,type App,type Entry} from './ui'
import './signals.css'

const HOUR=3_600_000
const observed=(alert:Entry)=>Date.parse(str(alert.data.first_observed??alert.data.window_start??alert.created))
const utc=(moment:number,options:Intl.DateTimeFormatOptions)=>new Date(moment).toLocaleString(currentLanguage(),{timeZone:'UTC',...options})
const hourLabel=(moment:number)=>new Date(moment).getUTCHours()===0?utc(moment,{day:'numeric',month:'short'}):new Date(moment).toISOString().slice(11,16)

/** One lane per detection and one line per application, with every alert at the moment it was observed. */
export function AlertLanes({alerts,apps,inspect}:{alerts:Entry[],apps:App[],inspect:(id:string)=>void}){
  const t=useText()
  const lanes=useMemo(()=>{
    const groups=new Map<string,Entry[]>()
    for(const alert of alerts)groups.set(alert.name,[...groups.get(alert.name)??[],alert])
    return [...groups].sort(([,a],[,b])=>b.length-a.length)
  },[alerts])
  const owners=useMemo(()=>apps.filter(app=>alerts.some(alert=>alert.app_id===app.id)),[alerts,apps])
  if(!alerts.length)return null
  const moments=alerts.map(observed)
  const until=(Math.floor(Math.max(...moments)/HOUR)+1)*HOUR
  const from=Math.min(until-6*HOUR,Math.floor(Math.min(...moments)/HOUR)*HOUR)
  const step=[1,2,3,6,12,24,48,168,720].find(hours=>(until-from)/HOUR/hours<=8)??720
  const ticks:number[]=[]
  for(let tick=Math.ceil(from/(step*HOUR))*step*HOUR;tick<until;tick+=step*HOUR)ticks.push(tick)
  const place=(moment:number)=>100*(moment-from)/(until-from)
  const count=(test:(alert:Entry)=>boolean)=>num(alerts.filter(test).length)
  return <section className="signal-board" aria-label={t('Alert timeline')}>
    <dl className="signal-stats">
      <div><dt>{t('Alerts')}</dt><dd>{num(alerts.length)}</dd></div>
      <div className="is-high"><dt>{t('High severity')}</dt><dd>{count(alert=>['high','critical'].includes(str(alert.data.severity)))}</dd></div>
      <div><dt>{t('Found by a model')}</dt><dd>{count(alert=>alert.data.method==='model')}</dd></div>
      <div className="is-new"><dt>{t('Waiting for review')}</dt><dd>{count(alert=>['new','reopened'].includes(alert.status))}</dd></div>
    </dl>
    <div className="lanes" aria-hidden="true">
      <div className="lanes-axis"><span/><div>{ticks.map(tick=><i key={tick} style={{left:place(tick)+'%'}}><small>{hourLabel(tick)}</small></i>)}</div></div>
      {lanes.map(([name,items])=><div className="lane" key={name}><span>{t(name)}<b>{num(items.length)}</b></span><div style={{height:Math.max(1,owners.length)*14+10}}>
        {ticks.map(tick=><i key={tick} style={{left:place(tick)+'%'}}/>)}
        {owners.map((app,i)=><u key={app.id} style={{top:12+i*14}}/>)}
        {items.map(alert=><button key={alert.id} type="button" tabIndex={-1} className={'lane-mark tone-'+str(alert.data.severity)}
          style={{left:place(observed(alert))+'%',top:12+Math.max(0,owners.findIndex(app=>app.id===alert.app_id))*14}} onClick={()=>inspect(alert.id)}
          title={[t(alert.name),apps.find(app=>app.id===alert.app_id)?.name,utc(observed(alert),{dateStyle:'medium',timeStyle:'short'})+' UTC'].filter(Boolean).join(' · ')}/>)}
      </div></div>)}
    </div>
    <p className="signal-key"><span className="key-high">{t('High')}</span><span className="key-medium">{t('Medium')}</span>{owners.length>1&&<span>{t('Lines from top to bottom:')} {owners.map(app=>app.name).join(' · ')}</span>}</p>
  </section>
}

const comparison:Record<string,string>={gte:'≥',lte:'≤'}
export function RuleSentence({rule}:{rule:Record<string,unknown>}){
  const t=useText()
  const parts=[rule,...Array.isArray(rule.conditions)?rule.conditions.map(obj):[]]
  return <span className="rule-sentence">{parts.map((part,i)=><span key={i}>{i>0&&<em>{t(rule.match==='any'?'or':'and')}</em>} {t(pretty(part.feature))} <b>{comparison[str(part.comparison)]??'≥'} {num(part.threshold)}</b></span>)} <small>{t('rule_window',{minutes:num(Number(rule.window_seconds??300)/60)})}</small></span>
}

type Bucket={time:string,count:number,failed:number}
/** The events that the current search finds, over time. A click narrows the search to one bar. */
export function EventHistogram({params,refresh,enabled,narrow}:{params:string,refresh:number|false,enabled:boolean,narrow:(from:Date,to:Date)=>void}){
  const t=useText()
  const [active,setActive]=useState<number>()
  const q=useData<{unit:'hour'|'day',items:Bucket[]}>('/events/histogram?'+params,refresh,enabled)
  const unit=q.data?.unit==='day'?24*HOUR:HOUR
  const buckets=useMemo(()=>{
    const items=q.data?.items??[]
    if(!items.length)return []
    const start=(item:Bucket)=>Date.parse(item.time+(item.time.length>10?':00:00Z':'T00:00:00Z'))
    const known=new Map(items.map(item=>[start(item),item]))
    const result=[]
    for(let moment=start(items[0]);moment<=start(items[items.length-1]);moment+=unit)result.push({moment,count:known.get(moment)?.count??0,failed:known.get(moment)?.failed??0})
    return result
  },[q.data,unit])
  if(!buckets.length)return null
  const highest=Math.max(...buckets.map(bucket=>bucket.count))
  const total=buckets.reduce((sum,bucket)=>sum+bucket.count,0),failed=buckets.reduce((sum,bucket)=>sum+bucket.failed,0)
  const shown=active===undefined?undefined:buckets[active]
  const long=unit===HOUR&&buckets.length>48
  const every=Math.max(1,Math.ceil(buckets.length/6))
  // A week of hours is labelled at midnight, every other range at even distances.
  const marked=(moment:number,i:number)=>long?new Date(moment).getUTCHours()===0:i%every===0
  const label=(moment:number)=>utc(moment,unit===HOUR?{weekday:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}:{day:'numeric',month:'short'})
  return <figure className="event-chart">
    <figcaption><b>{t('Events over time')}</b><span>{shown?label(shown.moment)+(unit===HOUR?' UTC':''):t(unit===HOUR?'Hourly · UTC':'Daily · UTC')}</span><span>{t('failed_of',{failed:num(shown?.failed??failed),count:num(shown?.count??total)})}</span></figcaption>
    <div className="event-bars" role="img" aria-label={t('histogram_summary',{count:num(total),failed:num(failed)})} onPointerLeave={()=>setActive(undefined)}>
      {buckets.map((bucket,i)=><span key={bucket.moment} className={active===i?'on':undefined} onPointerEnter={()=>setActive(i)} onClick={()=>narrow(new Date(bucket.moment),new Date(bucket.moment+unit-1000))}>
        <i style={{height:100*(bucket.count-bucket.failed)/highest+'%'}}/><i className="failed" style={{height:100*bucket.failed/highest+'%'}}/>
      </span>)}
    </div>
    <div className="event-ticks" aria-hidden="true">{buckets.map((bucket,i)=>marked(bucket.moment,i)&&<small key={i} style={{left:100*i/buckets.length+'%'}}>{unit===HOUR?long?utc(bucket.moment,{weekday:'short',day:'numeric'}):new Date(bucket.moment).toISOString().slice(11,16):label(bucket.moment)}</small>)}</div>
  </figure>
}

type Point={id:string,name:string,app:string,x:number,y:number,status:string}
/** Each experiment by the false alarms it raises and by its F1 score. The upper left corner is best. */
export function ModelField({models,apps,selected,toggle}:{models:Entry[],apps:App[],selected:string[],toggle:(id:string)=>void}){
  const t=useText()
  const points:Point[]=models.flatMap(model=>{
    const m=obj(model.data.evaluation)
    const y=Number(m.binary_f1??m.f1_macro),x=Number(m.false_positive_rate)
    return Number.isFinite(x)&&Number.isFinite(y)?[{id:model.id,name:model.name,app:apps.find(app=>app.id===model.app_id)?.name??str(model.data.dataset_name),x,y,status:model.status}]:[]
  })
  if(points.length<2)return null
  const mark=({cx,cy,payload}:{cx?:number,cy?:number,payload?:Point})=>{
    if(cx===undefined||cy===undefined||!payload)return <g/>
    const place=selected.indexOf(payload.id)
    return <g className={'field-mark'+(place>=0?' on':'')+(payload.status==='active'?' active':'')} onClick={()=>toggle(payload.id)}>
      <circle cx={cx} cy={cy} r={16} fill="transparent" stroke="none"/><circle cx={cx} cy={cy} r={place>=0?11:6}/>
      {place>=0&&<text x={cx} y={cy+4} textAnchor="middle">{place+1}</text>}
    </g>
  }
  return <figure className="model-field"><figcaption><b>{t('F1 by false-positive rate')}</b><span>{t('Choose a point to compare it. Models near the upper left corner detect more and disturb less.')}</span></figcaption>
    <ResponsiveContainer width="100%" height={270} minWidth={0}><ScatterChart margin={{top:14,right:22,bottom:20,left:4}}>
      <CartesianGrid stroke="var(--cc-border)" strokeDasharray="3 4"/>
      <XAxis type="number" dataKey="x" name={t('False-positive rate')} tickFormatter={value=>pct(value)} domain={[0,'auto']} stroke="var(--cc-muted)" label={{value:t('False-positive rate'),position:'insideBottom',offset:-12,fill:'var(--cc-muted)',fontSize:12}}/>
      <YAxis type="number" dataKey="y" name="F1" tickFormatter={value=>pct(value)} domain={[0,1]} width={62} stroke="var(--cc-muted)"/>
      <Tooltip cursor={false} content={({active,payload})=>{
        const point=active?payload?.[0]?.payload as Point|undefined:undefined
        return point?<div className="field-tip"><b>{point.name}</b><span>{point.app}</span><span>F1 {pct(point.y)} · {t('False-positive rate')} {pct(point.x)}</span></div>:null
      }}/>
      <Scatter data={points} shape={mark} isAnimationActive={false}/>
    </ScatterChart></ResponsiveContainer>
  </figure>
}

const lifecycle=['open','triaged','investigating','contained','resolved','closed']
/** Incidents as case files, with how far each investigation has come. */
export function CaseFiles({incidents,apps,inspect}:{incidents:Entry[],apps:App[],inspect:(id:string)=>void}){
  const t=useText()
  return <ul className="case-files">{incidents.map(entry=>{
    const d=entry.data
    const reached=lifecycle.indexOf(entry.status==='reopened'?'open':entry.status)
    const notes=Array.isArray(d.timeline)?d.timeline.map(obj):[]
    const latest=notes[notes.length-1]
    return <li key={entry.id} className={'case-file tone-'+str(d.severity)}>
      <header><h2><button className="text-button" onClick={()=>inspect(entry.id)}>{entry.name}</button></h2><Badge value={d.severity}/><Badge value={entry.status}/></header>
      <p>{str(d.description)||t('No description recorded.')}</p>
      <ol aria-label={t('Investigation progress')}>{lifecycle.map((step,i)=><li key={step} className={i<reached?'done':undefined} aria-current={i===reached?'step':undefined}>{t(pretty(step))}</li>)}</ol>
      <dl><div><dt>{t('Application')}</dt><dd>{apps.find(app=>app.id===entry.app_id)?.name??t('Workspace')}</dd></div>
        <div><dt>{t('Assigned analyst')}</dt><dd>{str(d.assignee_name??d.assignee)||t('Unassigned')}</dd></div>
        <div><dt>{t('Linked alerts')}</dt><dd>{num(Array.isArray(d.alerts)?d.alerts.length:0)}</dd></div>
        <div><dt>{t('Last note')}</dt><dd>{time(latest?.at??entry.created)}</dd></div></dl>
      <button className="btn" aria-label={t('inspect_record',{name:entry.name})} onClick={()=>inspect(entry.id)}>{t('Open case')}</button>
    </li>
  })}</ul>
}

/** The daily events of one application, drawn on its own scale. */
export function Spark({points}:{points:number[]}){
  if(points.length<2)return null
  const highest=Math.max(1,...points)
  const line=points.map((value,i)=>(i*120/(points.length-1)).toFixed(1)+','+(34-value/highest*30).toFixed(1)).join(' ')
  return <svg className="spark" viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true"><polygon points={'0,36 '+line+' 120,36'}/><polyline points={line}/></svg>
}

