import {useText} from './i18n'
import {useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {api,useData} from './api'
import {Action,Alert,Badge,Empty,Head,Select,time,type Me} from './ui'

type Member={id:string,name:string,email:string,role:string}
type Workspace={id:string,name:string,role:string}
export default function Settings({me}:{me:Me&{workspace_id:string}}){
  const t=useText()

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
  return <><Head title={t("Workspace settings")}/><div className="grid-two">
    <section className="panel"><h2>{t("Workspaces")}</h2><label>{t("Current workspace")+" "}<select value={me.workspace_id} onChange={e=>switchWorkspace(e.target.value)}>{workspaces.data?.map(w=><option key={w.id} value={w.id}>{w.name} · {w.role}</option>)}</select></label>
    {!me.demo&&<Action label={t("Create workspace")} submit={async f=>{const w=await api<Workspace>('/workspaces','POST',{name:f.get('name')});switchWorkspace(w.id)}}><label>{t("New workspace name")}<input name="name" maxLength={100} required/></label></Action>}</section>
    <section className="panel"><h2>{t("Data retention")}</h2>{me.role==='owner'?<Action label={t("Save retention")} submit={async f=>{const purge=f.has('purge');if(purge&&!window.confirm('Permanently delete events older than the configured retention period?'))return;await api('/retention?days='+Number(f.get('days'))+'&purge='+purge,'POST')}}><label>{t("Retention days")}<input name="days" type="number" min={1} max={366} defaultValue={me.retention}/></label><label><input type="checkbox" name="purge"/> {" "+t("Delete expired events now")}</label></Action>:<p>{me.retention} days</p>}</section>
    {me.role==='owner'&&prefs&&<section className="panel"><h2>{t("Notification and cleanup policy")}</h2>
    <Action label={t("Save policy")} submit={f=>api('/operations/preferences','PUT',{minimum_severity:f.get('minimum_severity'),quiet_start_utc:Number(f.get('start')),quiet_end_utc:Number(f.get('end')),scheduled_retention:f.has('scheduled')})}>
      <label>{t("Notify at severity")}<Select name="minimum_severity" values={['low','medium','high','critical']} current={prefs.minimum_severity}/></label>
      <label>{t("Quiet hours start (UTC)")}<input name="start" type="number" min={0} max={23} defaultValue={prefs.quiet_start_utc} required/></label>
      <label>{t("Quiet hours end (UTC)")}<input name="end" type="number" min={0} max={23} defaultValue={prefs.quiet_end_utc} required/></label><small>{t("Equal hours allow notifications throughout the day.")}</small>
      <label><input name="scheduled" type="checkbox" defaultChecked={prefs.scheduled_retention}/> {" "+t("Automatically delete expired events using the workspace retention period")}</label>
    </Action></section>}
    {me.role==='owner'&&<section className="panel"><h2>{t("Workspace members")}</h2><Alert text={members.error?.message}/>{members.data?.map(m=><div className="signal" key={m.id}><span><b>{m.name}</b><small>{m.email}</small></span><Badge value={m.role}/>
    {m.role!=='owner'&&<Action label="Remove member" submit={()=>api('/members/'+m.id,'DELETE')}/>}</div>)}<Action label={t("Set membership")} submit={f=>api('/members','PUT',Object.fromEntries(f))}><label>{t("Registered email")}<input type="email" name="email" required/></label><label>{t("Role")}<Select name="role" values={['analyst','developer','viewer']}/></label></Action></section>}
    {!me.demo&&<><section className="panel"><h2>{t("Profile")}</h2><Action label={t("Update name")} submit={f=>api('/profile','PUT',Object.fromEntries(f))}><label>{t("Display name")}<input name="name" defaultValue={me.name} required maxLength={80}/></label></Action>
    <Action label={t("Change password")} submit={async f=>{const result=await api<{recovery_code:string}>('/profile/password','PUT',Object.fromEntries(f));setRecovery(result.recovery_code)}}><label>{t("Current password")}<input type="password" name="current" minLength={12} required autoComplete="current-password"/></label><label>{t("New password")}<input type="password" name="password" minLength={12} required autoComplete="new-password"/></label></Action>
    {recovery&&<output className="recovery-code">{t("New recovery code")+" "}{recovery}</output>}</section>
    <section className="panel"><h2>{t("Active sessions")}</h2>{sessions.data?.map(s=><div key={s.id}>{time(s.created)} · {s.current?'Current session':<Action label={t("Revoke session")} submit={()=>api('/sessions/'+s.id,'DELETE')}/>}</div>)||<Empty/>}</section></>}
  </div></>
}
