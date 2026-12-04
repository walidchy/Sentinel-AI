import {useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {useQueryClient} from '@tanstack/react-query'
import {Bell,Database,KeyRound,Users} from 'lucide-react'
import {api,useData} from './api'
import {useText} from './i18n'
import {Action,Alert,Badge,Empty,Head,Select,Skeleton,Table,num,pretty,time,type Me} from './ui'

type Member={id:string,name:string,email:string,role:string}
type Workspace={id:string,name:string,role:string}
type Policy={minimum_severity:string,quiet_start_utc:number,quiet_end_utc:number,scheduled_retention:boolean}
type Retention={expired_events:number,cutoff:string,last_scheduled_cleanup:string|null,last_scheduled_removed:number|null}

function Workspaces({me}:{me:Me}){
  const t=useText()
  const cache=useQueryClient()
  const list=useData<Workspace[]>('/workspaces')
  const members=useData<Member[]>('/members',false,me.role==='owner'&&!me.demo)
  function switchWorkspace(id:string){
    sessionStorage.setItem('sentinel-workspace',id)
    cache.clear()
    window.location.reload()
  }
  return <div className="settings-layout">
    <section className="panel"><h2>{t('Workspaces')}</h2>
      <Alert text={list.error?.message}/>
      {list.isPending?<Skeleton/>:<label>{t('Current workspace')}<select value={me.workspace_id} onChange={e=>switchWorkspace(e.target.value)}>{list.data?.map(w=><option key={w.id} value={w.id}>{w.name} · {t(pretty(w.role))}</option>)}</select></label>}
      {me.role==='owner'&&<Action label="Rename workspace" success="Workspace renamed" submit={f=>api('/workspaces/current','PUT',Object.fromEntries(f))}>
        <label>{t('Workspace name')}<input name="name" maxLength={100} required defaultValue={me.workspace}/></label>
      </Action>}
      {!me.demo&&<Action label="Create workspace" submit={async f=>{const w=await api<Workspace>('/workspaces','POST',{name:f.get('name')});switchWorkspace(w.id)}}>
        <label>{t('New workspace name')}<input name="name" maxLength={100} required/></label>
      </Action>}
    </section>
    {me.role==='owner'&&<section className="panel"><h2>{t('Workspace members')}</h2><Alert text={members.error?.message}/>
      {members.isPending?<Skeleton/>:<Table heads={['Name','Role','Actions']}>{members.data?.map(m=><tr key={m.id}>
        <td><b>{m.name}</b><small>{m.email}</small></td><td><Badge value={m.role}/></td>
        <td>{m.role!=='owner'&&<Action label="Remove member" submit={async()=>{if(window.confirm(t('Remove this member from the workspace?')))await api('/members/'+m.id,'DELETE')}}/>}</td>
      </tr>)}</Table>}
      <Action label="Set membership" success="Membership saved" submit={f=>api('/members','PUT',Object.fromEntries(f))}>
        <label>{t('Registered email')}<input type="email" name="email" required/></label>
        <label>{t('Role')}<Select name="role" values={['analyst','developer','viewer']}/></label>
      </Action>
    </section>}
  </div>
}

function Notifications(){
  const t=useText()
  const q=useData<Policy>('/operations/preferences')
  const p=q.data
  return <section className="panel settings-policy">
    <h2>{t('Alert notifications')}</h2>
    <p>{t('Configure in-app notifications for the whole workspace. Alerts stay available during quiet hours.')}</p>
    <Alert text={q.error?.message}/>
    {p&&<Action label="Save notification preferences" success="Notification preferences saved" submit={f=>api('/operations/preferences','PATCH',{
      minimum_severity:f.get('minimum_severity'),quiet_start_utc:Number(f.get('start')),quiet_end_utc:Number(f.get('end')),
    })}>
      <label>{t('Notify at severity')}<Select name="minimum_severity" values={['low','medium','high','critical']} current={p.minimum_severity}/></label>
      <div className="grid-two">
        <label>{t('Quiet hours start (UTC)')}<input name="start" type="number" min={0} max={23} defaultValue={p.quiet_start_utc} required/></label>
        <label>{t('Quiet hours end (UTC)')}<input name="end" type="number" min={0} max={23} defaultValue={p.quiet_end_utc} required/></label>
      </div>
      <small>{t('Equal hours allow notifications throughout the day.')}</small>
    </Action>}
    {q.isPending&&<Skeleton/>}
  </section>
}

function RetentionPolicy({me}:{me:Me}){
  const t=useText()
  const q=useData<Policy>('/operations/preferences')
  const [days,setDays]=useState(String(me.retention))
  const valid=Number.isInteger(Number(days))&&Number(days)>=1&&Number(days)<=366
  const preview=useData<Retention>('/operations/retention?days='+days,false,valid)
  const [lastPurge,setLastPurge]=useState<number|null>(null)
  return <div className="settings-layout"><section className="panel"><h2>{t('Data retention')}</h2>
    <p>{t('The scheduler removes expired application events in small batches. Incidents can preserve separate evidence snapshots.')}</p>
    {q.data&&<Action label="Save retention policy" success="Retention policy saved" submit={f=>api('/operations/retention','PUT',{days:Number(days),scheduled:f.has('scheduled')})}>
      <label>{t('Retention days')}<input name="days" type="number" min={1} max={366} value={days} onChange={e=>setDays(e.target.value)} required/></label>
      {q.data&&<label><input name="scheduled" type="checkbox" defaultChecked={q.data.scheduled_retention}/> {t('Automatically delete expired events using the workspace retention period')}</label>}
    </Action>}<Alert text={q.error?.message}/>{q.isPending&&<Skeleton rows={2}/>}</section>
    <section className="panel"><h2>{t('Cleanup status')}</h2><Alert text={preview.error?.message}/>
      {preview.isPending&&valid?<Skeleton rows={2}/>:preview.data&&<>
        <div className="settings-stat"><strong>{num(preview.data.expired_events)}</strong><span>{t('Events past the selected cutoff')}</span></div>
        <p>{t('Cutoff')} · {time(preview.data.cutoff)}</p>
        <p>{t('Last scheduled deletion')} · {time(preview.data.last_scheduled_cleanup)}</p>
        {preview.data.last_scheduled_removed!=null&&<p>{t('Events deleted in last scheduled run')} · {num(preview.data.last_scheduled_removed)}</p>}
        <Action label="Delete an expired batch" submit={async()=>{
          if(!window.confirm(t('Delete the next batch of expired events?')))return
          const result=await api<{events_removed:number}>('/retention?days='+Number(days)+'&purge=true','POST')
          setLastPurge(result.events_removed)
        }}/>
        {lastPurge!=null&&<p role="status" className="notice success">{t('Events deleted')} · {num(lastPurge)}</p>}
      </>}
    </section>
  </div>
}

function Account({me}:{me:Me}){
  const t=useText()
  const q=useData<{id:string,created:string,expires:string,current:boolean}[]>('/sessions')
  const [recovery,setRecovery]=useState('')
  return <div className="settings-layout">
    <section className="panel"><h2>{t('Profile')}</h2>
      <Action label="Update name" success="Profile saved" submit={f=>api('/profile','PUT',Object.fromEntries(f))}>
        <label>{t('Display name')}<input name="name" defaultValue={me.name} required maxLength={80}/></label>
      </Action>
      <h3>{t('Change password')}</h3>
      <Action label="Change password" submit={async f=>{
        const result=await api<{recovery_code:string}>('/profile/password','PUT',Object.fromEntries(f))
        setRecovery(result.recovery_code)
      }}>
        <label>{t('Current password')}<input name="current" type="password" minLength={12} required autoComplete="current-password"/></label>
        <label>{t('New password')}<input name="password" type="password" minLength={12} required autoComplete="new-password"/></label>
      </Action>
      {recovery&&<div role="status"><p>{t('New recovery code')}</p><output className="recovery-code">{recovery}</output><button className="btn" onClick={()=>setRecovery('')}>{t('Dismiss code')}</button></div>}
    </section>
    <section className="panel"><h2>{t('Active sessions')}</h2>
      <Alert text={q.error?.message}/>
      {q.isPending?<Skeleton/>:q.data?.length?<Table heads={['Created','Expires','Actions']}>{q.data.map(s=><tr key={s.id}><td>{time(s.created)}</td><td>{time(s.expires)}</td><td>{s.current?t('Current session'):<Action label="Revoke session" submit={()=>api('/sessions/'+s.id,'DELETE')}/>}</td></tr>)}</Table>:<Empty/>}
      {q.data?.some(s=>!s.current)&&<Action label="Revoke other sessions" success="Other sessions revoked" submit={()=>api('/sessions/revoke-others','POST')}/>}
    </section>
  </div>
}

export default function Settings({me}:{me:Me}){
  const t=useText()
  const [params]=useSearchParams()
  const panels=[
    {slug:'workspace',label:'Workspaces',Icon:Users,allowed:true,element:<Workspaces me={me}/>},
    {slug:'notifications',label:'Notifications',Icon:Bell,allowed:me.role==='owner',element:<Notifications/>},
    {slug:'retention',label:'Data retention',Icon:Database,allowed:me.role==='owner',element:<RetentionPolicy me={me}/>},
    {slug:'account',label:'Account security',Icon:KeyRound,allowed:!me.demo,element:<Account me={me}/>},
  ].filter(tab=>tab.allowed)
  const view=panels.find(tab=>tab.slug===params.get('section'))||panels[0]
  return <>
    <Head title="Workspace settings" description="Manage access, notifications, and the data lifecycle."/>
    <nav className="settings-nav" aria-label={t('Settings sections')}>{panels.map(({slug,label,Icon})=><Link key={slug} to={'?section='+slug} aria-current={slug===view.slug?'page':undefined}><Icon size={17}/>{t(label)}</Link>)}</nav>
    {view.element}
  </>
}
