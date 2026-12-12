import {currentLanguage,useText} from './i18n'
import {useRef,useState,type ReactNode,type FormEvent} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import * as Dialog from '@radix-ui/react-dialog'
import {Check,Inbox,X,type LucideIcon} from 'lucide-react'

export type App={id:string,name:string,framework:string,environment:string,description:string,count:number,last_seen:string|null,health?:string,credential_active:boolean,archived:boolean}
export type Me={user_id:string,name:string,workspace:string,workspace_id:string,role:string,demo:boolean,retention:number}
export type Entry={id:string,name:string,status:string,created:string,app_id:string,data:Record<string,unknown>}
export type Event={id:string,timestamp:string,event_type:string,route:string,method:string,status:number,duration_ms:number,source:string,severity:string}
export const str=(v:unknown)=>String(v??'')
export const pretty=(v:unknown)=>str(v).replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())
export const pct=(v:unknown)=>typeof v==='number'?v.toLocaleString(currentLanguage(),{style:'percent',minimumFractionDigits:1,maximumFractionDigits:1}):'—'
export const num=(v:unknown)=>typeof v==='number'?v.toLocaleString(currentLanguage(),{maximumFractionDigits:4}):'—'
export const time=(v:unknown)=>typeof v==='string'?new Date(v).toLocaleString(currentLanguage()):'—'
export const obj=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{}
export const writable=(m:Me)=>!m.demo&&['owner','analyst'].includes(m.role)
export const chartTooltip={backgroundColor:'var(--cc-panel)',borderColor:'var(--cc-field)',color:'var(--cc-fg)',borderRadius:8}
export function Head({title,description,icon:Icon,children}:{title:string,description?:string,icon?:LucideIcon,children?:ReactNode}){
  const t=useText()
  return <header className="page-head"><div className="page-heading">{Icon&&<span className="page-icon"><Icon size={21} aria-hidden="true"/></span>}<div><h1>{t(title)}</h1>{description&&<p>{t(description)}</p>}</div></div>{children&&<div className="actions">{children}</div>}</header>
}
export function Alert({text}:{text?:string}){
  const t=useText()
  return text?<p className="notice error" role="alert">{t(text)}</p>:null
}
export function Badge({value}:{value:unknown}){
  const t=useText()
  const tone=typeof value==='number'&&value>=100&&value<600?'http-'+Math.floor(value/100):str(value).toLowerCase().replace(/[^a-z0-9]+/g,'-')
  return <span className={'badge tone-'+tone}>{t(pretty(value))}</span>
}
export function Skeleton({rows=3}:{rows?:number}){
  const t=useText()

  return <div className="skeleton" role="status" aria-label={t("Loading records")}>{Array.from({length:rows},(_,i)=><span key={i}/>)}</div>
}
export function Empty({text='No matching records.'}:{text?:string}){const t=useText();return <div className="empty"><Inbox size={20} aria-hidden="true"/><p>{t(text)}</p></div>}
export function Modal({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
  const t=useText()
  const trigger=useRef(document.activeElement)

  return <Dialog.Root open onOpenChange={open=>{if(!open)close()}}><Dialog.Portal><Dialog.Overlay className="detail-overlay"/><Dialog.Content lang={currentLanguage()} className="detail-sheet" aria-describedby={undefined} onCloseAutoFocus={e=>{
    if(trigger.current instanceof HTMLElement&&trigger.current.isConnected){e.preventDefault();trigger.current.focus({preventScroll:true})}
  }}><header><Dialog.Title>{title}</Dialog.Title><Dialog.Close aria-label={t("Close")}><X size={19}/></Dialog.Close></header>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>
}
export function Action({children,submit,label,success,disabled=false}:{children?:ReactNode,submit:(f:FormData)=>Promise<unknown>,label:string,success?:string,disabled?:boolean}){
  const t=useText()
  const [error,setError]=useState('')
  const [pending,setPending]=useState(false)
  const [saved,setSaved]=useState(false)
  const cache=useQueryClient()
  async function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(disabled||pending)return
    setPending(true);setSaved(false);setError('')
    try{await submit(new FormData(e.currentTarget));setSaved(true);void cache.invalidateQueries()}catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  return <form className="form-grid" onSubmit={send}>{children}<Alert text={error}/><button className="btn primary" disabled={pending||disabled}>{t(pending?'Working…':label)}</button>{success&&saved&&<small className="notice success" role="status"><Check size={14}/>{t(success)}</small>}</form>
}
export function AppSelect({apps,optional,value,onChange}:{apps:App[],optional?:boolean,value?:string,onChange?:(value:string)=>void}){
  const t=useText()
  return <select name="app_id" aria-label={t("Application")} required={!optional} value={value} onChange={e=>onChange?.(e.target.value)}><option value="">{t(optional?'All applications':'Select application')}</option>{apps.filter(a=>!a.archived).map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select>
}
export function Select({name,values,current}:{name:string,values:(string|number)[],current?:unknown}){
  const t=useText()
  return <select name={name} defaultValue={str(current??values[0])}>{values.map(v=><option key={v} value={v}>{t(pretty(v))}</option>)}</select>
}
export function Table({heads,children,className}:{heads:string[],children:ReactNode,className?:string}){
  const t=useText()
  return <div className={className?'table-wrap '+className:'table-wrap'} tabIndex={0}><table><thead><tr>{heads.map((h,i)=><th scope="col" key={i}>{t(h)}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
export function Values({values}:{values:Record<string,unknown>}){
  const t=useText()
  return <dl className="detail-values">{Object.entries(values).map(([k,v])=><div key={k}><dt>{t(pretty(k))}</dt><dd>{typeof v==='number'?num(v):str(v)||'—'}</dd></div>)}</dl>
}
export function Json({value}:{value:unknown}){return <pre className="record-json">{JSON.stringify(value,null,2)}</pre>}
