import {useText} from './i18n'
import {useState,type ReactNode,type FormEvent} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import * as Dialog from '@radix-ui/react-dialog'
import {X} from 'lucide-react'

export type App={id:string,name:string,framework:string,environment:string,count:number,last_seen:string|null,health?:string,credential_active:boolean,archived:boolean}
export type Me={user_id:string,name:string,workspace:string,workspace_id:string,role:string,demo:boolean,retention:number}
export type Entry={id:string,name:string,status:string,created:string,app_id:string,data:Record<string,unknown>}
export type Event={id:string,timestamp:string,event_type:string,route:string,method:string,status:number,duration_ms:number,source:string,severity:string}
export const str=(v:unknown)=>String(v??'')
export const pretty=(v:unknown)=>str(v).replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())
export const pct=(v:unknown)=>typeof v==='number'?(100*v).toFixed(1)+'%':'—'
export const num=(v:unknown)=>typeof v==='number'?v.toLocaleString(undefined,{maximumFractionDigits:4}):'—'
export const time=(v:unknown)=>typeof v==='string'?new Date(v).toLocaleString():'—'
export const obj=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{}
export const writable=(m:Me)=>!m.demo&&['owner','analyst'].includes(m.role)
export function Head({title,description,children}:{title:string,description?:string,children?:ReactNode}){
  const t=useText()
  return <header className="page-head"><div><h1>{t(title)}</h1>{description&&<p>{t(description)}</p>}</div><div className="actions">{children}</div></header>
}
export function Alert({text}:{text?:string}){return text?<p className="notice error" role="alert">{text}</p>:null}
export function Badge({value}:{value:unknown}){const t=useText();return <span className={'badge tone-'+str(value)}>{t(pretty(value))}</span>}
export function Skeleton({rows=3}:{rows?:number}){
  const t=useText()

  return <div className="skeleton" role="status" aria-label={t("Loading records")}>{Array.from({length:rows},(_,i)=><span key={i}/>)}</div>
}
export function Empty({text='No matching records.'}:{text?:string}){const t=useText();return <p className="empty">{t(text)}</p>}
export function Modal({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
  const t=useText()

  return <Dialog.Root open onOpenChange={open=>{if(!open)close()}}><Dialog.Portal><Dialog.Overlay className="detail-overlay"/><Dialog.Content className="detail-sheet" aria-describedby={undefined}><header><Dialog.Title>{t(title)}</Dialog.Title><Dialog.Close aria-label={t("Close")}><X size={19}/></Dialog.Close></header>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>
}
export function Action({children,submit,label}:{children?:ReactNode,submit:(f:FormData)=>Promise<unknown>,label:string}){
  const t=useText()
  const [error,setError]=useState('')
  const [pending,setPending]=useState(false)
  const cache=useQueryClient()
  async function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setPending(true);setError('')
    try{await submit(new FormData(e.currentTarget));void cache.invalidateQueries()}catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  return <form className="form-grid" onSubmit={send}>{children}<Alert text={error}/><button className="btn primary" disabled={pending}>{t(pending?'Working…':label)}</button></form>
}
export function AppSelect({apps,optional,value,onChange}:{apps:App[],optional?:boolean,value?:string,onChange?:(value:string)=>void}){
  const t=useText()
  return <select name="app_id" aria-label="Application" required={!optional} value={value} onChange={e=>onChange?.(e.target.value)}><option value="">{t(optional?'All applications':'Select application')}</option>{apps.filter(a=>!a.archived).map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select>
}
export function Select({name,values,current}:{name:string,values:(string|number)[],current?:unknown}){
  const t=useText()
  return <select name={name} defaultValue={str(current??values[0])}>{values.map(v=><option key={v} value={v}>{t(pretty(v))}</option>)}</select>
}
export function Table({heads,children}:{heads:string[],children:ReactNode}){
  const t=useText()
  return <div className="table-wrap"><table><thead><tr>{heads.map((h,i)=><th scope="col" key={i}>{t(h)}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
export function Values({values}:{values:Record<string,unknown>}){
  const t=useText()
  return <dl className="detail-values">{Object.entries(values).map(([k,v])=><div key={k}><dt>{t(pretty(k))}</dt><dd>{typeof v==='number'?num(v):str(v)||'—'}</dd></div>)}</dl>
}
export function Json({value}:{value:unknown}){return <pre className="record-json">{JSON.stringify(value,null,2)}</pre>}
