import {useState} from 'react'
import {Link} from 'react-router-dom'
import {Activity, Boxes, CheckCircle2, Clock3, Cpu, FolderOpen, Layers3, Radio, ShieldAlert, type LucideIcon} from 'lucide-react'
import {Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts'
import {useData} from './api'
import {currentLanguage, useText} from './i18n'
import {Alert, AppSelect, Badge, Empty, Skeleton, chartTooltip, num, pct, pretty, time, type App, type Event, type Me} from './ui'
import './overview.css'

type CaseRecord = {id:string, name:string, status:string, app_id:string|null, created:string, severity:string|null}
type Stats = {
  events:number, alerts:number, incidents:number, failures:number, error_rate:number,
  resolved_incidents:number, mean_duration_ms:number, apps:App[], recent:(Event & {app_id:string})[],
  volume:{time:string,count:number}[], severity:{name:string|null,count:number}[],
  recent_alerts:CaseRecord[], recent_incidents:CaseRecord[],
}
type ActiveModel = {application_id:string, application:string, model_id:string, model:string, monitoring:{warnings?:unknown[],sample_windows?:number}}
const priority:Record<string,number> = {critical:4, high:3, medium:2, low:1}

function timeLabel(stamp:string) {
  return new Date(stamp).toLocaleTimeString(currentLanguage(), {hour:'2-digit', minute:'2-digit', second:'2-digit'})
}

function SectionTitle({icon:Icon,title,to,action='View all'}:{icon:LucideIcon,title:string,to?:string,action?:string}) {
  const t=useText()
  return <div className="ops-section-head"><h2><Icon size={18} aria-hidden="true"/>{t(title)}</h2>
    {to&&<Link to={to} className="ops-link">{t(action)}</Link>}
  </div>
}

function OverviewMark() {
  return <div className="ops-mark" aria-hidden="true">
    <svg viewBox="0 0 490 248" fill="none">
      <g stroke="currentColor">
        <circle cx="325" cy="124" r="48"/><circle cx="325" cy="124" r="70"/>
        <circle cx="325" cy="124" r="96" strokeDasharray="2 6"/><circle cx="325" cy="124" r="119"/>
        <path d="M325 0v56m0 136v56M175 124h82m136 0h74M237 36l22 22m132 132 22 22m0-176-22 22M259 190l-22 22"/>
        <path d="M0 161h73l11-12h56l8 12h39l14-14h20m198 46h26l14-14h31M96 53h58l15 15h42"/>
      </g>
      <g fill="currentColor"><circle cx="229" cy="124" r="3"/><circle cx="391" cy="190" r="3"/><circle cx="361" cy="63" r="2.5"/><circle cx="140" cy="149" r="2.5"/></g>
      <image href="/sentinel.svg" x="302" y="98" width="46" height="50"/>
    </svg>
  </div>
}

function Traffic({data,days,updatedAt}:{data:Stats,days:string,updatedAt:number}) {
  const t=useText()
  const hourly=days==='1'
  const tick=(label:string)=>hourly?label.slice(11)+':00':label.slice(5)
  const bucketWidth=hourly?3_600_000:86_400_000
  const bucketLength=hourly?13:10
  const lastBucket=Math.floor(updatedAt/bucketWidth)*bucketWidth
  const counts=new Map(data.volume.map(point=>[point.time,point.count]))
  const buckets=Array.from({length:hourly?25:Number(days)+1},(_,index)=>{
    const timestamp=new Date(lastBucket-(hourly?24-index:Number(days)-index)*bucketWidth).toISOString().slice(0,bucketLength)
    return {time:timestamp,count:counts.get(timestamp)??0}
  })
  const signals=[
    ['Authentication failures',num(data.failures)],
    ['Server error rate',pct(data.error_rate)],
    ['Mean response duration',data.events?num(Math.round(data.mean_duration_ms))+' ms':'—'],
    ['Resolved incidents',num(data.resolved_incidents)],
  ]
  return <section className="ops-panel ops-traffic">
    <div className="ops-section-head"><h2><Activity size={18} aria-hidden="true"/>{t('Event volume')}</h2>
      <span className="ops-chip"><Clock3 size={13} aria-hidden="true"/>{t(hourly?'Hourly · UTC':'Daily · UTC')}</span>
    </div>
    <div className="ops-chart">
      {data.volume.length?<ResponsiveContainer minWidth={0} minHeight={0}>
        <AreaChart data={buckets} margin={{top:12,right:12,left:0,bottom:0}} accessibilityLayer>
          <defs><linearGradient id="ops-traffic-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--cc-accent)" stopOpacity={.25}/>
            <stop offset="100%" stopColor="var(--cc-accent)" stopOpacity={.015}/>
          </linearGradient></defs>
          <CartesianGrid vertical={false} stroke="var(--cc-border)" strokeDasharray="3 5"/>
          <XAxis dataKey="time" stroke="var(--cc-muted)" axisLine={false} tickLine={false} tickMargin={9} minTickGap={22} tickFormatter={tick}/>
          <YAxis stroke="var(--cc-muted)" axisLine={false} tickLine={false} width={47} tickFormatter={n=>Intl.NumberFormat(currentLanguage(),{notation:'compact'}).format(n)}/>
          <Tooltip labelFormatter={label=>hourly?String(label).replace('T',' ')+':00 UTC':String(label)} formatter={value=>num(value)} contentStyle={chartTooltip} itemStyle={{color:'var(--cc-fg)'}} cursor={{stroke:'var(--cc-muted)',strokeDasharray:'3 4'}}/>
          <Area name={t('Events')} isAnimationActive={false} type="monotone" dataKey="count" stroke="var(--cc-accent)" strokeWidth={2.5} fill="url(#ops-traffic-fill)" activeDot={{r:5,stroke:'var(--cc-panel)',strokeWidth:2}}/>
        </AreaChart>
      </ResponsiveContainer>:<Empty text="Waiting for application events."/>}
    </div>
    <dl className="ops-signals">{signals.map(([label,value])=><div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
  </section>
}

function Severity({data}:{data:Stats}) {
  const t=useText()
  const levels=[...data.severity].sort((a,b)=>(priority[b.name??'']??0)-(priority[a.name??'']??0))
  const highest=Math.max(1,...levels.map(level=>level.count))
  return <section className="ops-panel ops-severity">
    <SectionTitle icon={ShieldAlert} title="Alert severity" to="/console/alerts"/>
    {levels.length?<ul className="ops-severity-list">{levels.map(({name,count})=><li key={name??'unclassified'} className={'ops-level tone-'+(name??'info')}>
      <span className="ops-level-name">{t(pretty(name||'Unclassified'))}</span>
      <span className="ops-level-track" aria-hidden="true"><span style={{width:count/highest*100+'%'}}/></span>
      <strong>{num(count)}</strong>
    </li>)}</ul>:<Empty text="No alerts in this period."/>}
  </section>
}

function Models({selected}:{selected:string}) {
  const t=useText()
  const q=useData<ActiveModel[]>('/model-health',15000)
  const models=q.data?.filter(model=>!selected||model.application_id===selected)
  return <section className="ops-panel">
    <SectionTitle icon={Cpu} title="Active models" to="/console/models" action="Model registry"/>
    <Alert text={q.error?.message}/>
    {q.isPending?<Skeleton rows={2}/>:models?.length?<ul className="ops-list ops-models">{models.slice(0,3).map(model=><li key={model.model_id}>
      <div><Link to={'/console/models?inspect='+model.model_id}>{model.model}</Link><small>{model.application}</small></div>
      <Badge value={model.monitoring?.warnings?.length?'review':(model.monitoring?.sample_windows??0)>=30?'stable':'collecting'}/>
    </li>)}</ul>:!q.isError&&<Empty text={selected?'No model is active for this application.':'No models are enabled for this workspace.'}/>}
    {models&&models.length>3&&<p className="ops-model-count">{t('active_model_count',{count:models.length})}</p>}
  </section>
}

function CaseQueue({title,kind,items,apps,days,selected}:{title:string,kind:'alerts'|'incidents',items:CaseRecord[],apps:App[],days:string,selected:string}) {
  const t=useText()
  const Icon=kind==='alerts'?ShieldAlert:FolderOpen
  const ordered=kind==='alerts'?[...items].sort((a,b)=>(priority[b.severity??'']??0)-(priority[a.severity??'']??0)):items
  return <section className="ops-panel">
    <SectionTitle icon={Icon} title={title} to={'/console/'+kind}/>
    {ordered.length?<ul className="ops-list ops-queue">{ordered.slice(0,4).map(item=><li key={item.id}>
      <div><Link to={'/console/'+kind+'?inspect='+item.id}>{item.name}</Link>
        <small>{apps.find(app=>app.id===item.app_id)?.name||t('Workspace')} <span aria-hidden="true">·</span> <time dateTime={item.created}>{days==='1'?timeLabel(item.created):time(item.created)}</time></small>
      </div><Badge value={kind==='alerts'?item.severity||item.status:item.status}/>
    </li>)}</ul>:<Empty text={selected?'No records for this application in this period.':'No records in this period.'}/>}
  </section>
}

export default function Overview({apps,me}:{apps:App[],me:Me}) {
  const t=useText()
  const [selected,setSelected]=useState('')
  const [days,setDays]=useState('7')
  const q=useData<Stats>('/overview?days='+days+(selected?'&app_id='+encodeURIComponent(selected):''),15000)
  const data=q.data
  const activeApps=(data?.apps??apps).filter(app=>!app.archived&&(!selected||app.id===selected))
  const eventsPath='/console/events?days='+days+(selected?'&app='+encodeURIComponent(selected):'')
  const metrics:{label:string,value:number|undefined,to:string,icon:LucideIcon,tone:string}[]=[
    {label:'Events',value:data?.events,to:eventsPath,icon:Activity,tone:'teal'},
    {label:'Alerts',value:data?.alerts,to:'/console/alerts',icon:ShieldAlert,tone:'amber'},
    {label:'Open incidents',value:data?.incidents,to:'/console/incidents',icon:FolderOpen,tone:'rose'},
    {label:'Applications',value:data?activeApps.length:undefined,to:'/console/applications',icon:Boxes,tone:'blue'},
  ]
  return <div className="ops-dashboard">
    <header className="ops-hero">
      <OverviewMark/>
      <div className="ops-hero-inner">
        <div className="ops-eyebrow"><Layers3 size={15} aria-hidden="true"/><span>{me.workspace}</span>
          {me.demo&&<span className="ops-demo">{t('Synthetic demo workspace')}</span>}
        </div>
        <h1>{t('Security overview')}</h1>
        <p>{t('Application telemetry, detections, and investigations.')}</p>
        <div className="ops-hero-footer">
          <div className="ops-filters"><AppSelect optional apps={apps} value={selected} onChange={setSelected}/>
            <select aria-label={t('Date range')} value={days} onChange={e=>setDays(e.target.value)}>
              <option value="1">{t('Last 24 hours')}</option><option value="7">{t('Last 7 days')}</option><option value="30">{t('Last 30 days')}</option>
            </select></div>
          {data&&!q.isError&&<span className="ops-updated"><span aria-hidden="true"/>{t('Updated')} <time dateTime={new Date(q.dataUpdatedAt).toISOString()}>{timeLabel(new Date(q.dataUpdatedAt).toISOString())}</time></span>}
        </div>
      </div>
    </header>
    <Alert text={q.error?.message}/>
    <div className="ops-metrics" aria-busy={q.isPending}>{metrics.map(({label,value,to,icon:Icon,tone})=><Link key={label} to={to} className={'ops-metric ops-'+tone}>
      <span><Icon size={17} aria-hidden="true"/>{t(label)}</span><strong>{num(value)}</strong>
    </Link>)}</div>
    {q.isPending&&<div className="ops-panel"><Skeleton rows={5}/></div>}
    {data&&<>
      <div className="ops-main-grid">
        <Traffic data={data} days={days} updatedAt={q.dataUpdatedAt}/>
        <div className="ops-rail"><Severity data={data}/><Models selected={selected}/></div>
      </div>
      <div className="ops-activity-grid">
        <section className="ops-panel">
          <SectionTitle icon={Radio} title="Latest events" to={eventsPath} action="Event explorer"/>
          {data.recent.length?<ul className="ops-list ops-queue">{data.recent.slice(0,4).map(event=><li key={event.id}>
            <div><Link className="mono" to={eventsPath+'&inspect='+encodeURIComponent(event.id)}>{event.method} {event.route}</Link>
              <small>{data.apps.find(app=>app.id===event.app_id)?.name??t('Workspace')} <span aria-hidden="true">·</span> <time dateTime={event.timestamp}>{timeLabel(event.timestamp)}</time></small>
            </div><Badge value={event.status}/>
          </li>)}</ul>:<Empty text="Waiting for application events."/>}
        </section>
        <CaseQueue title="Recent alerts" kind="alerts" items={data.recent_alerts} apps={data.apps} days={days} selected={selected}/>
        <CaseQueue title="Recent incidents" kind="incidents" items={data.recent_incidents} apps={data.apps} days={days} selected={selected}/>
      </div>
      <section className="ops-panel">
        <SectionTitle icon={Boxes} title="Monitored applications" to="/console/applications"/>
        {activeApps.length?<ul className="ops-apps">{activeApps.slice(0,6).map(app=><li key={app.id}>
          <div className="ops-app-icon"><Boxes size={18} aria-hidden="true"/></div>
          <div><Link to={'/console/applications?inspect='+app.id}>{app.name}</Link><small>{app.framework} <span aria-hidden="true">·</span> {t(pretty(app.environment))}</small></div>
          <Badge value={app.health}/>
        </li>)}</ul>:<div className="ops-ready"><CheckCircle2 size={19} aria-hidden="true"/><p>{t('Register an application to start monitoring.')}</p></div>}
      </section>
    </>}
  </div>
}
