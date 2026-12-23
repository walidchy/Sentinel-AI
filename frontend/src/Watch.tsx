import {useMemo,useState} from 'react'
import {useText} from './i18n'
import {num} from './format'
import './watch.css'

export type Hour={time:string,count:number,failed:number}
export type Flag={id:string,name:string,severity:string|null,observed:string}
const center=210
const inner=88
const reach=70
const orbit=172

const polar=(angle:number,radius:number)=>{
  const radians=(angle-90)*Math.PI/180
  return [center+radius*Math.cos(radians),center+radius*Math.sin(radians)]
}
/** A block of the ring between two angles and two radii. */
function sector(from:number,to:number,low:number,high:number){
  const [ax,ay]=polar(from,high),[bx,by]=polar(to,high),[cx,cy]=polar(to,low),[dx,dy]=polar(from,low)
  return `M${ax} ${ay}A${high} ${high} 0 0 1 ${bx} ${by}L${cx} ${cy}A${low} ${low} 0 0 0 ${dx} ${dy}Z`
}
const pad=(hour:number)=>String(hour).padStart(2,'0')+':00'

function Dial(){
  return <>
    <g className="watch-rings"><circle cx={center} cy={center} r={inner-5}/><circle cx={center} cy={center} r={inner+reach/2}/><circle cx={center} cy={center} r={inner+reach}/><circle cx={center} cy={center} r={orbit+22}/></g>
    {Array.from({length:96},(_,i)=>{
      const [x1,y1]=polar(i*3.75,orbit+22),[x2,y2]=polar(i*3.75,orbit+(i%4?18:13))
      return <line key={i} className="watch-tick" x1={x1} y1={y1} x2={x2} y2={y2}/>
    })}
  </>
}

/** The watch without anything to report, for pages that wait or that found nothing. */
export function QuietWatch({value,note}:{value?:string,note?:string}){
  return <div className="watch watch-quiet" aria-hidden="true"><span className="watch-sweep"/>
    <svg viewBox="0 0 420 420"><Dial/>{value&&<text className="watch-value" x={center} y={center+(note?6:14)} textAnchor="middle">{value}</text>}{note&&<text className="watch-note" x={center} y={center+30} textAnchor="middle">{note}</text>}</svg>
  </div>
}

/**
 * One day as a watch. Each hour of the clock collects the events of that hour
 * over the whole period, its tip the failed ones, and every alert sits at the
 * minute in which it was first observed.
 */
export default function Watch({hours,flagged,caption}:{hours:Hour[],flagged:Flag[],caption?:string}){
  const t=useText()
  const [active,setActive]=useState<number|null>(null)
  const clock=useMemo(()=>{
    const result=Array.from({length:24},()=>({count:0,failed:0}))
    for(const row of hours){
      const slot=result[Number(row.time.slice(11,13))]
      if(slot){slot.count+=row.count;slot.failed+=row.failed}
    }
    return result
  },[hours])
  const marks=useMemo(()=>{
    const lanes:number[][]=[[],[],[]]
    return flagged.map(flag=>{
      const time=new Date(flag.observed)
      const angle=(time.getUTCHours()*60+time.getUTCMinutes())/4
      // Alerts within a few minutes of each other move to the next lane.
      const lane=lanes.findIndex(taken=>taken.every(other=>Math.abs(other-angle)>3.4))
      const place=lane<0?2:lane
      lanes[place].push(angle)
      return {...flag,angle,position:polar(angle,orbit+place*9)}
    })
  },[flagged])
  const total=clock.reduce((sum,slot)=>sum+slot.count,0)
  const peak=clock.reduce((best,slot,hour)=>slot.count>clock[best].count?hour:best,0)
  const highest=Math.max(1,clock[peak].count)
  const shown=active===null?null:clock[active]
  return <figure className="watch">
    <span className="watch-sweep" aria-hidden="true"/>
    <svg viewBox="0 0 420 420" role="img" onPointerLeave={()=>setActive(null)}
      aria-label={t('watch_summary',{events:num(total),hour:pad(peak),peak:num(clock[peak].count),alerts:num(flagged.length)})}>
      <Dial/>
      {clock.map((slot,hour)=>{
        const from=hour*15+1.6,to=hour*15+13.4
        const full=inner+Math.max(slot.count?2:0,reach*slot.count/highest)
        const tip=slot.failed?Math.min(full-inner,Math.max(1.5,reach*slot.failed/highest)):0
        return <g key={hour} className={active===hour?'watch-hour on':'watch-hour'} onPointerEnter={()=>setActive(hour)}>
          <path className="watch-hit" d={sector(hour*15,hour*15+15,inner-5,orbit+22)}/>
          {slot.count>0&&<path className="watch-events" d={sector(from,to,inner,full-tip)}/>}
          {tip>0&&<path className="watch-failed" d={sector(from,to,full-tip,full)}/>}
        </g>
      })}
      {marks.map(mark=><circle key={mark.id} className={'watch-alert tone-'+(mark.severity??'info')} cx={mark.position[0]} cy={mark.position[1]} r="3.6"><title>{mark.name}</title></circle>)}
      {[0,3,6,9,12,15,18,21].map(hour=>{
        const [x,y]=polar(hour*15,orbit+34)
        return <text key={hour} className="watch-label" x={x} y={y+4} textAnchor="middle">{String(hour).padStart(2,'0')}</text>
      })}
      <text className="watch-value" x={center} y={center+2} textAnchor="middle">{num(shown?shown.count:total)}</text>
      <text className="watch-note" x={center} y={center+23} textAnchor="middle">{active===null?t('events'):pad(active)+' UTC'}</text>
      <text className="watch-note" x={center} y={center-30} textAnchor="middle">{shown?t('failed_count',{count:num(shown.failed)}):caption??''}</text>
    </svg>
    <figcaption><span className="watch-key events">{t('Events')}</span><span className="watch-key failed">{t('Failed responses')}</span><span className="watch-key alert">{t('Alerts')}</span></figcaption>
  </figure>
}
