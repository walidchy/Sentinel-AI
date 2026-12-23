import {useMemo,useState} from 'react'
import {currentLanguage,useText} from './i18n'
import {num} from './format'
import type {Flag,Hour} from './Watch'
import './watch.css'

/** Failed responses per day and hour. An outlined cell also raised an alert. */
export default function HeatMap({hours,flagged,days,until}:{hours:Hour[],flagged:Flag[],days:number,until:number}){
  const t=useText()
  const [active,setActive]=useState<string|null>(null)
  const byHour=useMemo(()=>new Map(hours.map(row=>[row.time,row])),[hours])
  const alerts=useMemo(()=>{
    const result=new Map<string,number>()
    for(const flag of flagged){const key=flag.observed.slice(0,13);result.set(key,(result.get(key)??0)+1)}
    return result
  },[flagged])
  const rows=useMemo(()=>Array.from({length:days===1?2:days},(_,i)=>
    new Date(until-(((days===1?2:days)-1)-i)*86_400_000).toISOString().slice(0,10)),[days,until])
  const highest=Math.max(1,...hours.map(row=>row.failed))
  const format=(day:string)=>new Date(day+'T12:00:00Z').toLocaleDateString(currentLanguage(),{weekday:'short',day:'numeric',timeZone:'UTC'})
  const shown=active?byHour.get(active)??{count:0,failed:0}:null
  const worst=hours.reduce<Hour|null>((best,row)=>row.failed>(best?.failed??0)?row:best,null)
  return <figure className={'heat'+(days>7?' heat-long':'')}>
    <div role="img" aria-label={worst?t('heat_summary',{hour:worst.time.slice(0,10)+' '+worst.time.slice(11)+':00',count:num(worst.failed)}):t('No failed responses in this period.')} onPointerLeave={()=>setActive(null)}>
      {rows.map(day=><div className="heat-row" key={day}><span>{format(day)}</span>{Array.from({length:24},(_,hour)=>{
        const key=day+'T'+String(hour).padStart(2,'0')
        const row=byHour.get(key)
        return <i key={hour} className={alerts.has(key)?'flagged':undefined} data-empty={!row||undefined} style={row?{'--heat':Math.round(100*Math.sqrt(row.failed/highest))+'%'} as React.CSSProperties:undefined} onPointerEnter={()=>setActive(key)}/>
      })}</div>)}
      <div className="heat-row heat-hours" aria-hidden="true"><span/>{Array.from({length:24},(_,hour)=><small key={hour}>{hour%3===0?String(hour).padStart(2,'0'):''}</small>)}</div>
    </div>
    <figcaption>{active&&shown
      ?<span>{format(active.slice(0,10))} {active.slice(11)}:00 UTC · {t('failed_of',{failed:num(shown.failed),count:num(shown.count)})}{alerts.has(active)&&' · '+t('alert_count',{count:num(alerts.get(active))})}</span>
      :<><span className="heat-scale">{t('Fewer')}<i/>{t('More')}</span><span className="heat-flag">{t('Raised an alert')}</span></>}</figcaption>
  </figure>
}
