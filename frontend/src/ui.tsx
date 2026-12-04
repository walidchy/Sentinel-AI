import {useState,type ReactNode,type FormEvent} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import * as Dialog from '@radix-ui/react-dialog'
import {X} from 'lucide-react'

export type App={id:string,name:string,framework:string,environment:string,count:number,last_seen:string|null,health?:string,credential_active:boolean,archived:boolean}
export type Me={user_id:string,name:string,workspace:string,workspace_id:string,role:string,demo:boolean,retention:number}
export type Entry={id:string,name:string,status:string,created:string,app_id:string,data:Record<string,unknown>}
export type Event={id:string,timestamp:string,route:string,method:string,status:number,duration_ms:number,source:string,severity:string}
export const str=(v:unknown)=>String(v??'')
export const pretty=(v:unknown)=>str(v).replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())
export const pct=(v:unknown)=>typeof v==='number'?(100*v).toFixed(1)+'%':'—'
export const num=(v:unknown)=>typeof v==='number'?v.toLocaleString(undefined,{maximumFractionDigits:4}):'—'
export const time=(v:unknown)=>typeof v==='string'?new Date(v).toLocaleString():'—'
export const obj=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{}
export const writable=(m:Me)=>!m.demo&&['owner','analyst'].includes(m.role)
export function Head({title,description,children}:{title:string,description?:string,children?:ReactNode}){
  return <header className="page-head"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div><div className="actions">{children}</div></header>
}
export function Alert({text}:{text?:string}){return text?<p className="notice error" role="alert">{text}</p>:null}
export function Badge({value}:{value:unknown}){return <span className={'badge tone-'+str(value)}>{pretty(value)}</span>}
export function Empty({text='No matching records.'}:{text?:string}){return <p className="empty">{text}</p>}
export function Modal({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
  return <Dialog.Root open onOpenChange={open=>{if(!open)close()}}><Dialog.Portal><Dialog.Overlay className="detail-overlay"/><Dialog.Content className="detail-sheet" aria-describedby={undefined}><header><Dialog.Title>{title}</Dialog.Title><Dialog.Close aria-label="Close"><X size={19}/></Dialog.Close></header>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>
}
export function Action({children,submit,label}:{children?:ReactNode,submit:(f:FormData)=>Promise<unknown>,label:string}){
  const [error,setError]=useState('')
  const [pending,setPending]=useState(false)
  const cache=useQueryClient()
  async function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setPending(true);setError('')
    try{await submit(new FormData(e.currentTarget));void cache.invalidateQueries()}catch(e){setError((e as Error).message)}finally{setPending(false)}
  }
  return <form className="form-grid" onSubmit={send}>{children}<Alert text={error}/><button className="btn primary" disabled={pending}>{pending?'Working…':label}</button></form>
}
export function AppSelect({apps,optional,value,onChange}:{apps:App[],optional?:boolean,value?:string,onChange?:(value:string)=>void}){
  return <select name="app_id" aria-label="Application" required={!optional} value={value} onChange={e=>onChange?.(e.target.value)}><option value="">{optional?'All applications':'Select application'}</option>{apps.filter(a=>!a.archived).map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select>
}
export function Select({name,values,current}:{name:string,values:(string|number)[],current?:unknown}){
  return <select name={name} defaultValue={str(current??values[0])}>{values.map(v=><option key={v} value={v}>{pretty(v)}</option>)}</select>
}
export function Table({heads,children}:{heads:string[],children:ReactNode}){
  return <div className="table-wrap"><table><thead><tr>{heads.map((h,i)=><th scope="col" key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
export function Values({values}:{values:Record<string,unknown>}){
  return <dl className="detail-values">{Object.entries(values).map(([k,v])=><div key={k}><dt>{pretty(k)}</dt><dd>{typeof v==='number'?num(v):str(v)||'—'}</dd></div>)}</dl>
}
export function Json({value}:{value:unknown}){return <pre className="record-json">{JSON.stringify(value,null,2)}</pre>}
