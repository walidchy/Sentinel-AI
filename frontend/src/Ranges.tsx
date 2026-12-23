import {num,obj,pretty} from './format'
import {useText} from './i18n'
import './ranges.css'

/** A measurement on its own scale: the usual range as a band and the observed value as a mark. */
function Range({label,value,low,high,middle,note}:{label:string,value:number,low:number,high:number,middle?:number,note:string}){
  const smallest=Math.min(value,low,middle??low),largest=Math.max(value,high,middle??high)
  const pad=(largest-smallest||1)*.09
  const place=(point:number)=>100*(point-smallest+pad)/(largest-smallest+2*pad)
  const outside=value<low||value>high
  return <li className={outside?'range outside':'range'}>
    <span>{label}</span><strong>{num(value)}</strong>
    <div aria-hidden="true"><i style={{left:place(low)+'%',width:Math.max(1,place(high)-place(low))+'%'}}/>{middle!==undefined&&<u style={{left:place(middle)+'%'}}/>}<b style={{left:place(value)+'%'}}/></div>
    <small>{note}</small>
  </li>
}
export function Measurements({evidence}:{evidence:unknown[]}){
  const t=useText()
  return <ul className="ranges">{evidence.map((item,i)=>{
    const e=obj(item)
    return <Range key={i} label={t(pretty(e.feature))} value={Number(e.observed)} low={Number(e.p05)} high={Number(e.p95)} middle={Number(e.expected_median)}
      note={t('usual_range',{low:num(e.p05),high:num(e.p95),median:num(e.expected_median)})}/>
  })}</ul>
}
export function Conditions({conditions}:{conditions:unknown[]}){
  const t=useText()
  return <ul className="ranges">{conditions.map((item,i)=>{
    const c=obj(item)
    const threshold=Number(c.threshold),value=Number(c.observed),below=c.comparison==='lte'
    return <Range key={i} label={t(pretty(c.feature))} value={value} low={below?threshold:0} high={below?Math.max(threshold*2,value):threshold}
      note={t(c.matched?'condition_met':'condition_open',{limit:(below?'≤ ':'≥ ')+num(threshold)})}/>
  })}</ul>
}
