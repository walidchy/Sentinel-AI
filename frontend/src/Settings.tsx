import {useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {api,useData} from './api'
import {Action,Empty,Head,Select,time,type Me} from './ui'

type Member={id:string,name:string,email:string,role:string}
type Workspace={id:string,name:string,role:string}
export default function Settings({me}:{me:Me&{workspace_id:string}}){
  const sessions=useData<{id:string,created:string,current:boolean}[]>('/sessions')
  const workspaces=useData<Workspace[]>('/workspaces')
  const prefs=useData<{minimum_severity:string,quiet_start_utc:number,quiet_end_utc:number,scheduled_retention:boolean}>('/operations/preferences').data
  const members=useData<Member[]>('/members')
  const [recovery,setRecovery]=useState('')
  const cache=useQueryClient()
  function switchWorkspace(id:string){
    sessionStorage.setItem('sentinel-workspace',id)
    cache.clear()
    window.location.reload()
  }
  return <><Head title="Workspace settings"/><div className="grid-two">
    <section className="panel"><h2>Workspaces</h2><label>Current workspace <select value={me.workspace_id} onChange={e=>switchWorkspace(e.target.value)}>{workspaces.data?.map(w=><option key={w.id} value={w.id}>{w.name} · {w.role}</option>)}</select></label>
    {!me.demo&&<Action label="Create workspace" submit={async f=>{const w=await api<Workspace>('/workspaces','POST',{name:f.get('name')});switchWorkspace(w.id)}}><label>New workspace name<input name="name" maxLength={100} required/></label></Action>}</section>
    <section className="panel"><h2>Data retention</h2>{me.role==='owner'?<Action label="Save retention" submit={async f=>{const purge=f.has('purge');if(purge&&!window.confirm('Permanently delete events older than the configured retention period?'))return;await api('/retention?days='+Number(f.get('days'))+'&purge='+purge,'POST')}}><label>Retention days<input name="days" type="number" min={1} max={366} defaultValue={me.retention}/></label><label><input type="checkbox" name="purge"/> Delete expired events now</label></Action>:<p>{me.retention} days</p>}</section>
    {me.role==='owner'&&prefs&&<section className="panel"><h2>Notification and cleanup policy</h2>
    <Action label="Save policy" submit={f=>api('/operations/preferences','PUT',{minimum_severity:f.get('minimum_severity'),quiet_start_utc:Number(f.get('start')),quiet_end_utc:Number(f.get('end')),scheduled_retention:f.has('scheduled')})}>
      <label>Notify at severity<Select name="minimum_severity" values={['low','medium','high','critical']} current={prefs.minimum_severity}/></label>
      <label>Quiet hours start (UTC)<input name="start" type="number" min={0} max={23} defaultValue={prefs.quiet_start_utc} required/></label>
      <label>Quiet hours end (UTC)<input name="end" type="number" min={0} max={23} defaultValue={prefs.quiet_end_utc} required/></label><small>Equal hours allow notifications throughout the day.</small>
      <label><input name="scheduled" type="checkbox" defaultChecked={prefs.scheduled_retention}/> Automatically delete expired events using the workspace retention period</label>
    </Action></section>}
    {me.role==='owner'&&<section className="panel"><h2>Workspace members</h2>{members.data?.map(m=><p className="signal" key={m.id}><span>{m.name} · {m.email}</span>{m.role}</p>)}<Action label="Set membership" submit={f=>api('/members','PUT',Object.fromEntries(f))}><label>Registered email<input type="email" name="email" required/></label><label>Role<Select name="role" values={['analyst','developer','viewer']}/></label></Action></section>}
    {!me.demo&&<><section className="panel"><h2>Profile</h2><Action label="Update name" submit={f=>api('/profile','PUT',Object.fromEntries(f))}><label>Display name<input name="name" defaultValue={me.name} required maxLength={80}/></label></Action>
    <Action label="Change password" submit={async f=>{const result=await api<{recovery_code:string}>('/profile/password','PUT',Object.fromEntries(f));setRecovery(result.recovery_code)}}><label>Current password<input type="password" name="current" minLength={12} required autoComplete="current-password"/></label><label>New password<input type="password" name="password" minLength={12} required autoComplete="new-password"/></label></Action>
    {recovery&&<output className="recovery-code">New recovery code {recovery}</output>}</section>
    <section className="panel"><h2>Active sessions</h2>{sessions.data?.map(s=><div key={s.id}>{time(s.created)} · {s.current?'Current session':<Action label="Revoke session" submit={()=>api('/sessions/'+s.id,'DELETE')}/>}</div>)||<Empty/>}</section></>}
  </div></>
}
