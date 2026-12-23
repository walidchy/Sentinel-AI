import {useText} from './i18n'
import {useEffect,useRef,useState} from 'react'
import {flexRender,getCoreRowModel,useReactTable,type ColumnDef,type VisibilityState} from '@tanstack/react-table'
import {useSearchParams} from 'react-router-dom'
import {Activity, Boxes, Fingerprint, Radio, Search} from 'lucide-react'
import Overview from './Overview'
import {api,download,useData,useEventStream} from './api'
import {Action,Alert,AppSelect,Badge,Empty,Head,Modal,Select,Skeleton,Table,Values,num,pretty,time,writable,type App,type Event,type Me} from './ui'
import {Studio,Features} from './Studio'
import Settings from './Settings'
import {CredentialSetup,IntegrationSummary} from './Integration'
import {EventHistogram,Spark} from './Signals'
import Records,{titles} from './Records'

function Applications({apps,me}:{apps:App[],me:Me}){
  const t=useText()

  const [link,setLink]=useSearchParams()
  const [selected,setSelected]=useState<App|true>()
  const selectedApp=selected??(link.get('create')==='1'&&!me.demo&&['owner','developer'].includes(me.role)?true:apps.find(app=>app.id===link.get('inspect')))
  const closeApp=()=>{setSelected(undefined);setLink({},{replace:true})}
  const [credential,setCredential]=useState<{key:string,appId:string}>()
  const [q,setQ]=useState('')
  const volume=useData<{app_volume:{app_id:string,count:number}[]}>('/overview?days=30')
  const edit=!me.demo&&['owner','developer'].includes(me.role)
  return <><Head title="Applications" icon={Boxes} description="Monitor integrations and manage application credentials.">{edit&&<button className="btn primary" onClick={()=>setSelected(true)}>{t("Register application")}</button>}</Head><section className="panel card-panel">
  <div className="toolbar"><input aria-label={t("Search applications")} placeholder={t("Search applications")} value={q} onChange={e=>setQ(e.target.value)}/></div>
  {apps.length?<ul className="app-cards">{apps.filter(a=>a.name.toLowerCase().includes(q.toLowerCase())).map(a=><li key={a.id} className="app-card">
    <header><span className="page-icon"><Boxes size={18} aria-hidden="true"/></span><div><h2>{a.name}</h2><small>{a.framework} · {t(pretty(a.environment))}</small></div><Badge value={a.archived?'archived':a.credential_active?'active':me.demo?'synthetic':'disconnected'}/></header>
    {a.description&&<p>{a.description}</p>}
    <Spark points={volume.data?.app_volume.filter(row=>row.app_id===a.id).map(row=>row.count)??[]}/>
    <dl><div><dt>{t('Events')}</dt><dd>{num(a.count)}</dd></div><div><dt>{t('Last received')}</dt><dd>{time(a.last_seen)}</dd></div></dl>
    <footer><Badge value={a.health}/><button className="btn" aria-label={t('inspect_record',{name:a.name})} onClick={()=>setSelected(a)}>{t('Details')}</button></footer>
  </li>)}</ul>:<Empty text={t("Register an application to start monitoring.")}/>}</section>
  {selectedApp&&<Modal title={selectedApp===true?t('Register application'):selectedApp.name} close={()=>closeApp()}>
    {selectedApp!==true&&<IntegrationSummary app={selectedApp}/>}
    {edit&&<Action label={selectedApp===true?'Register application':'Save changes'} submit={async f=>{const d=await api<{id:string,credential?:string}>(selectedApp===true?'/applications':'/applications/'+selectedApp.id,selectedApp===true?'POST':'PUT',Object.fromEntries(f));if(d.credential)setCredential({key:d.credential,appId:d.id});closeApp()}}>
      <label>{t("Application name")}<input name="name" required defaultValue={selectedApp===true?'':selectedApp.name}/></label><label>{t("Framework")}<input name="framework" required defaultValue={selectedApp===true?'Laravel':selectedApp.framework}/></label>
      <label>{t("Environment")}<Select name="environment" values={['development','testing','staging','production']} current={selectedApp===true?'production':selectedApp.environment}/></label><label>{t("Description")}<textarea name="description" defaultValue={selectedApp===true?'':selectedApp.description} maxLength={500}/></label>
    </Action>}
    {selectedApp!==true&&me.role==='owner'&&<Action label={t("Apply credential action")} submit={async f=>{const operation=f.get('operation');if(!window.confirm(t('Apply this credential action?')))return;const d=await api<{id:string,credential?:string}>('/applications/'+selectedApp.id+'/credentials/'+operation,'POST');if(d.credential)setCredential({key:d.credential,appId:d.id});closeApp()}}><label>{t("Operation")}<Select name="operation" values={selectedApp.archived?['restore']:['rotate','revoke','archive']}/></label></Action>}
  </Modal>}
  {credential&&<Modal title={t("Integration credential")} close={()=>setCredential(undefined)}>
    <CredentialSetup credential={credential.key} appId={credential.appId}/>
  </Modal>}</>
}

function EventTable({rows,arrivals,inspect}:{rows:Event[],arrivals:string[],inspect:(row:Event)=>void}){
  const t=useText()

  const [visibility,setVisibility]=useState<VisibilityState>({source:false,event_type:false})
  const columns:ColumnDef<Event>[]=[
    {accessorKey:'timestamp',header:t('Time'),cell:({row})=><time className="event-time" dateTime={row.original.timestamp}>{time(row.original.timestamp)}</time>},
    {accessorKey:'route',header:t('Route'),enableHiding:false,cell:({row})=><button className="text-button mono event-route" onClick={()=>inspect(row.original)}><span>{row.original.method}</span>{' '}{row.original.route}</button>},
    {accessorKey:'status',header:t('Response'),cell:({row})=><Badge value={row.original.status}/>},
    {accessorKey:'duration_ms',header:t('Duration'),cell:({row})=>num(row.original.duration_ms)+' ms'},
    {accessorKey:'severity',header:t('Severity'),cell:({row})=><Badge value={row.original.severity}/>},
    {accessorKey:'event_type',header:t('Event type'),cell:({row})=><Badge value={row.original.event_type}/>},
    {accessorKey:'source',header:t('Source'),cell:({row})=><code>{row.original.source||'—'}</code>},
  ]
  const table=useReactTable({data:rows,columns,state:{columnVisibility:visibility},
    onColumnVisibilityChange:setVisibility,
    getRowId:row=>row.id,getCoreRowModel:getCoreRowModel()})
  return <><details className="event-columns"><summary>{t("Visible columns")}</summary><div className="toolbar">{table.getAllLeafColumns().filter(c=>c.getCanHide()).map(c=><label key={c.id}><input type="checkbox" checked={c.getIsVisible()} onChange={c.getToggleVisibilityHandler()}/> {String(c.columnDef.header)}</label>)}</div></details>
    <div className="table-wrap event-table" tabIndex={0} role="region" aria-label={t('Event results')}><table><thead>{table.getHeaderGroups().map(group=><tr key={group.id}>{group.headers.map(h=><th scope="col" key={h.id}>{flexRender(h.column.columnDef.header,h.getContext())}</th>)}</tr>)}</thead>
    <tbody>{table.getRowModel().rows.map(row=><tr key={row.id} className={arrivals.includes(row.id)?'event-arrived':undefined}>{row.getVisibleCells().map(c=><td key={c.id}>{flexRender(c.column.columnDef.cell,c.getContext())}</td>)}</tr>)}</tbody></table></div></>
}
const defaultEventFilters={app_id:'',q:'',status:'',days:'7',source:'',severity:'',min_duration:'',start:'',end:'',event_type:'',method:'',auth_result:''}

function Events({apps,me}:{apps:App[],me:Me}){
  const t=useText()

  const [paramsFromLink,setParamsFromLink]=useSearchParams()
  const requestedDays=paramsFromLink.get('days')||'7'
  const [filters,set]=useState({...defaultEventFilters,app_id:paramsFromLink.get('app')||'',days:['1','7','30','90'].includes(requestedDays)?requestedDays:'7'})
  const [submittedRoute,setSubmittedRoute]=useState('')
  const [page,setPage]=useState(1)
  const [live,setLive]=useState(true)
  const [detail,setDetail]=useState<Event>()
  const inspectId=paramsFromLink.get('inspect')||''
  const linkedEvent=useData<Event>('/events/'+encodeURIComponent(inspectId),false,Boolean(inspectId))
  const inspected=detail??linkedEvent.data
  function closeDetails(){
    setDetail(undefined)
    if(inspectId)setParamsFromLink(params=>{params.delete('inspect');return params},{replace:true})
  }
  const [importing,setImporting]=useState(false)
  const [result,setResult]=useState('')
  const connected=useEventStream(live)
  const storageKey='sentinel-event-filters-'+me.workspace_id+'-'+me.user_id
  const [saved,setSaved]=useState(()=>localStorage.getItem(storageKey)||'')
  const [viewId,setViewId]=useState('')
  const [viewName,setViewName]=useState('')
  const [notice,setNotice]=useState('')
  const views=useData<{id:string,name:string,filters:Record<string,string|number>}[]>('/event-views',false,!me.demo)
  const routeText=filters.q.trim()
  useEffect(()=>{
    const timer=window.setTimeout(()=>setSubmittedRoute(routeText),250)
    return ()=>window.clearTimeout(timer)
  },[routeText])
  const waiting=routeText!==submittedRoute
  const start=filters.start?new Date(filters.start):null
  const end=filters.end?new Date(filters.end):null
  const invalidTime=[start,end].some(date=>date!==null&&!Number.isFinite(date.getTime()))
  const timeError=invalidTime
    ? t('Enter a valid start and end time.')
    : start&&end&&start>end?t('Start time must precede end time.'):''
  const canSearch=!timeError&&!waiting
  const params=new URLSearchParams(Object.entries({...filters,q:submittedRoute,start:'',end:''}).filter(([,value])=>value))
  if(!timeError){
    if(start)params.set('start',start.toISOString())
    if(end)params.set('end',end.toISOString())
  }
  const query=useData<{items:Event[],more:boolean}>('/events?'+params+'&page='+page,live&&!connected?5000:false,canSearch)
  const hasFilters=Object.entries(filters).some(([key,value])=>value!==defaultEventFilters[key as keyof typeof filters])
  const rendered=useRef(new Set<string>())
  const [arrivals,setArrivals]=useState<string[]>([])
  useEffect(()=>{
    if(!query.data)return
    const ids=query.data.items.map(e=>e.id)
    const samePage=rendered.current.size>0&&ids.some(id=>rendered.current.has(id))
    const incoming=samePage&&page===1&&live?ids.filter(id=>!rendered.current.has(id)):[]
    rendered.current=new Set(ids)
    const handle=window.setTimeout(()=>setArrivals(incoming),0)
    return ()=>window.clearTimeout(handle)
  },[query.data,page,live])
  function applySaved(raw:Record<string,string|number>){
    const local=(value:string)=>{
      const date=new Date(value)
      return Number.isFinite(date.getTime())?localTime(date):''
    }
    const next={...filters}
    for(const key of Object.keys(next) as (keyof typeof next)[]){
      const value=String(raw[key]??(key==='days'?'7':''))
      next[key]=(key==='start'||key==='end')&&/(?:Z|[+-]\d{2}:\d{2})$/.test(value)?local(value):value
    }
    set(next);setPage(1)
  }
  const change=(k:keyof typeof filters,v:string)=>{set(current=>({...current,[k]:v}));setPage(1)}
  const localTime=(date:Date)=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)
  function narrow(from:Date,to:Date){set(current=>({...current,start:localTime(from),end:localTime(new Date(to.getTime()+1000))}));setPage(1)}
  function resetFilters(){
    set(defaultEventFilters);setSubmittedRoute('');setPage(1);setViewId('');setViewName('');setNotice('')
    setParamsFromLink(current=>{
      const next=new URLSearchParams(current)
      next.delete('app');next.delete('days')
      return next
    },{replace:true})
  }
  return <><Head title="Event explorer" icon={Activity} description="Search sanitized telemetry and follow recent activity.">{writable(me)&&<button className="btn" onClick={()=>{setResult('');setImporting(true)}}>{t("Import events")}</button>}<button className="btn" onClick={()=>setLive(!live)}>{t(live?'Pause live updates':'Resume live updates')}</button>{!me.demo&&['owner','analyst'].includes(me.role)&&<Action label={t("Export CSV")} submit={()=>download('/exports/events.csv?'+params,'sentinel-events.csv')} disabled={!canSearch}/>}</Head><section className="panel event-console">
    <div className="event-filter-bar"><div className="event-filter-heading"><div className="event-feed-state" role="status" data-live={live&&connected}><Radio size={15} aria-hidden="true"/>{t(live?(connected?'Live stream connected':'Polling every 5 seconds'):'Live updates paused')}</div>
      <button type="button" className="text-button" onClick={resetFilters} disabled={!hasFilters}>{t('Reset filters')}</button>
    </div>
    <div className="toolbar"><AppSelect optional apps={apps} value={filters.app_id} onChange={v=>change('app_id',v)}/><div className="filter-search"><Search size={15} aria-hidden="true"/><input aria-label={t("Route search")} placeholder={t("Filter by route")} value={filters.q} maxLength={100} onChange={e=>change('q',e.target.value)}/></div><input aria-label={t("HTTP status")} placeholder={t("HTTP status")} type="number" value={filters.status} onChange={e=>change('status',e.target.value)}/><select aria-label={t("Severity")} value={filters.severity} onChange={e=>change('severity',e.target.value)}><option value="">{t("All severities")}</option>{['info','medium','high'].map(v=><option key={v} value={v}>{t(v[0].toUpperCase()+v.slice(1))}</option>)}</select><select aria-label={t("Date range")} value={filters.days} onChange={e=>change('days',e.target.value)}>{[1,7,30,90].map(v=><option key={v} value={v}>{t('last_days',{count:v})}</option>)}</select></div></div>
    <details className="more-filters"><summary>{t("Time range and saved view")}</summary><div className="toolbar">
      <input aria-label={t("Source identifier")} placeholder={t("Pseudonymous source ID")} value={filters.source} onChange={e=>change('source',e.target.value)}/>
      <input aria-label={t("Minimum duration")} placeholder={t("Minimum duration (ms)")} type="number" min={0} value={filters.min_duration} onChange={e=>change('min_duration',e.target.value)}/>
      <label>{t("From (local)")}<input type="datetime-local" value={filters.start} aria-invalid={!!timeError} aria-describedby={timeError?'event-time-error':undefined} onChange={e=>change('start',e.target.value)}/></label>
      <label>{t("Through (local)")}<input type="datetime-local" value={filters.end} aria-invalid={!!timeError} aria-describedby={timeError?'event-time-error':undefined} onChange={e=>change('end',e.target.value)}/></label>
      <label>{t("Event type")}<SelectType value={filters.event_type} change={v=>change('event_type',v)}/></label>
      <button className="btn" onClick={()=>{const value=JSON.stringify(filters);localStorage.setItem(storageKey,value);setSaved(value)}}>{t("Save current filters")}</button>
      <button className="btn" disabled={!saved} onClick={()=>{try{applySaved(JSON.parse(saved))}catch{setSaved('')}}}>{t("Restore saved filters")}</button>
      <label>{t("HTTP method")}<select value={filters.method} onChange={e=>change('method',e.target.value)}><option value="">{t("Any method")}</option>{['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>{t("Authentication result")}<select value={filters.auth_result} onChange={e=>change('auth_result',e.target.value)}><option value="">{t("Any outcome")}</option>{['success','failure','none'].map(v=><option key={v} value={v}>{t(v[0].toUpperCase()+v.slice(1))}</option>)}</select></label>
    </div>
    {!me.demo&&<div className="saved-views"><Action label={t("Save named view")} submit={async()=>{
      const savedView=await api<{id:string}>('/event-views','PUT',{name:viewName,filters:Object.fromEntries(params)})
      setViewId(savedView.id);setNotice('View saved')
    }} disabled={!canSearch}><label>{t("View name")}<input value={viewName} onChange={e=>setViewName(e.target.value)} maxLength={80} required/></label></Action>
    <label>{t("Workspace views")}<select value={viewId} onChange={e=>{
      setViewId(e.target.value)
      const chosen=views.data?.find(v=>v.id===e.target.value)
      if(chosen){applySaved(chosen.filters);setViewName(chosen.name)}
    }}><option value="">{t("Choose a view")}</option>{views.data?.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
    {viewId&&<Action label={t("Delete selected view")} submit={async()=>{await api('/event-views/'+viewId,'DELETE');setViewId('');setNotice('View deleted')}}/>}
    {notice&&<small role="status">{t(notice)}</small>}</div>}
    </details>
    <EventHistogram params={params.toString()} refresh={live&&!connected?15000:false} enabled={canSearch} narrow={narrow}/>
    {timeError?<p className="notice error" id="event-time-error" role="alert">{timeError}</p>
      :waiting||query.isPending?<Skeleton rows={5}/>
      :query.isError?<div className="event-query-error"><Alert text={query.error.message}/><button type="button" className="btn" disabled={query.isFetching} onClick={()=>void query.refetch()}>{t('Retry event search')}</button></div>
      :query.data?.items.length?<EventTable rows={query.data.items} arrivals={arrivals} inspect={setDetail}/>
      :<Empty text={t("No events match these filters.")}/>}
    {!timeError&&<div className="toolbar"><button className="btn" disabled={page<=1||waiting} onClick={()=>setPage(page-1)}>{t("Previous")}</button><span>{t("Page")+" "}{page}</span><button className="btn" disabled={!query.data?.more||waiting||query.isError} onClick={()=>setPage(page+1)}>{t("Next")}</button></div>}</section>
    {importing&&<Modal title={t("Import structured events")} close={()=>setImporting(false)}>
      <p>{t("Import up to 200 sanitized events in CSV or JSON using the ingestion fields.")}</p>
      <Action label={t("Import file")} submit={async f=>{
        const file=f.get('file')
        if(!(file instanceof File)||!file.size||file.size>240000)throw new Error('Select a CSV or JSON file smaller than 240 kB.')
        const counts=await api<{accepted:number,duplicates:number}>('/applications/'+f.get('app_id')+'/events/import','POST',{name:'Structured event import',format:file.name.toLowerCase().endsWith('.csv')?'csv':'json',content:await file.text()})
        setResult(counts.accepted+' accepted · '+counts.duplicates+' duplicates')
      }}><AppSelect apps={apps}/><label>{t("Event file")}<input name="file" type="file" accept=".csv,.json" required/></label></Action>
      {result&&<p className="notice" role="status">{result}</p>}
    </Modal>}
    {inspected?<Modal title={inspected.method+' '+inspected.route} close={closeDetails}>
      <div className="detail-summary"><Badge value={inspected.severity}/> <Badge value={inspected.status}/> <span>{time(inspected.timestamp)}</span></div>
      <Values values={{...inspected,timestamp:time(inspected.timestamp)}}/><EventTimeline event={inspected} inspect={setDetail}/>
    </Modal>:inspectId&&<Modal title={t('Event details')} close={closeDetails}>
      <Alert text={linkedEvent.error?.message}/>{linkedEvent.isPending&&<Skeleton/>}
    </Modal>}</>
}
function EventTimeline({event,inspect}:{event:Event,inspect:(event:Event)=>void}){
  const t=useText()
  const q=useData<{source_scoped:boolean,items:Event[]}>('/events/'+event.id+'/timeline')
  return <section className="event-context"><h3>{t('Related event timeline')}</h3>
    <p>{t(q.data?.source_scoped?'Same source and application within five minutes of the selected event.':'Same application within five minutes of the selected event.')}</p>
    <Alert text={q.error?.message}/>
    {q.isPending?<Skeleton rows={3}/>:<ol className="timeline">{q.data?.items.map(row=><li key={row.id} aria-current={row.id===event.id?'true':undefined}>
      <span className="signal"><button className="text-button mono" disabled={row.id===event.id} onClick={()=>inspect(row)}>{row.method} {row.route}</button><Badge value={row.status}/></span>
      <small>{time(row.timestamp)}</small>
    </li>)}</ol>}
  </section>
}
function SelectType({value,change}:{value:string,change:(v:string)=>void}){
  const t=useText()

  return <select value={value} onChange={e=>change(e.target.value)}><option value="">{t("Any event type")}</option>{['http','authentication','authorization','error','input_warning'].map(v=><option key={v} value={v}>{t(v==='http'?'HTTP':v[0].toUpperCase()+v.slice(1).replace('_',' '))}</option>)}</select>
}
function Sources(){
  const q=useData<{source:string,events:number,first_seen:string,last_seen:string}[]>('/sources')
  const highest=Math.max(1,...q.data?.map(row=>row.events)??[])
  return <><Head title="Source activity" icon={Fingerprint} description="Event activity by application-scoped pseudonymous identifier."/><section className="panel"><Alert text={q.error?.message}/>
    {q.isPending?<Skeleton rows={5}/>:<Table heads={['Source','Events','First seen','Last seen']}>{q.data?.map(r=><tr key={r.source}><td className="mono">{r.source}</td><td><span className="share">{num(r.events)}<i style={{width:100*r.events/highest+'%'}}/></span></td><td>{time(r.first_seen)}</td><td>{time(r.last_seen)}</td></tr>)}</Table>}</section></>
}
export default function Pages({page,me}:{page:string,me:Me}){
  const t=useText()

  const q=useData<App[]>('/applications')
  const apps=q.data||[]
  if(page==='overview')return <Overview apps={apps} me={me}/>
  if(page==='applications')return <Applications apps={apps} me={me}/>
  if(page==='events')return <Events apps={apps} me={me}/>
  if(page==='studio')return <Studio me={me}/>
  if(page==='features')return <Features/>
  if(page==='sources')return <Sources/>
  if(page==='settings')return <Settings me={me}/>
  if(page in titles)return <Records page={page} apps={apps} me={me}/>
  return <Head title={t("Page not found")}/>
}
