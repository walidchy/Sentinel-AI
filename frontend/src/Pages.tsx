import {useText} from './i18n'
import {useEffect,useRef,useState} from 'react'
import {flexRender,getCoreRowModel,useReactTable,type ColumnDef,type VisibilityState} from '@tanstack/react-table'
import {Link,useSearchParams} from 'react-router-dom'
import {Activity,Boxes,Folder,ShieldAlert} from 'lucide-react'
import {Area,AreaChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {api,download,useData,useEventStream} from './api'
import {Action,Alert,AppSelect,Badge,Empty,Head,Modal,Select,Skeleton,Table,Values,num,pct,time,writable,type App,type Event,type Me} from './ui'
import {Studio,Features} from './Studio'
import Settings from './Settings'
import Records,{titles} from './Records'

function Overview({apps}:{apps:App[]}){
  const t=useText()

  type Stats={applications:number,events:number,alerts:number,incidents:number,failures:number,error_rate:number,resolved_incidents:number,mean_duration_ms:number,volume:{time:string,count:number}[],severity:{name:string,count:number}[]}
  const [selected,setSelected]=useState('')
  const [days,setDays]=useState('7')
  const q=useData<Stats>('/overview?days='+days+(selected?'&app_id='+selected:''),15000)
  const d=q.data
  const stat=(name:string,value:unknown,to:string,Icon:typeof Activity)=><Link className="panel kpi" to={'/console/'+to}><span><Icon size={17}/>{name}</span><strong>{num(value)}</strong></Link>
  return <><Head title={t("Security overview")} description={t("Application telemetry, detections, and investigations.")}><AppSelect optional apps={apps} value={selected} onChange={setSelected}/><select aria-label={t("Date range")} value={days} onChange={e=>setDays(e.target.value)}><option value="1">{t("Last 24 hours")}</option><option value="7">{t("Last 7 days")}</option><option value="30">{t("Last 30 days")}</option></select></Head>
    <Alert text={q.error?.message}/>{d?<><div className="kpis">{stat(t('Applications'),d.applications,'applications',Boxes)}{stat(t('Events'),d.events,'events',Activity)}{stat(t('Alerts'),d.alerts,'alerts',ShieldAlert)}{stat(t('Open incidents'),d.incidents,'incidents',Folder)}</div>
    <div className="grid-two overview-grid"><section className="panel chart-panel"><h2>{t("Event volume")}</h2><div style={{height:270}}>{d.volume.length?<ResponsiveContainer><AreaChart data={d.volume}><defs><linearGradient id="event-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3bd4b3" stopOpacity={.4}/><stop offset="1" stopColor="#3bd4b3" stopOpacity={.02}/></linearGradient></defs><XAxis dataKey="time" stroke="var(--cc-muted)" tickFormatter={s=>s.slice(5)}/><YAxis stroke="var(--cc-muted)" width={55}/><Tooltip/><Area isAnimationActive={false} type="monotone" dataKey="count" stroke="#3bd4b3" strokeWidth={2} fill="url(#event-fill)"/></AreaChart></ResponsiveContainer>:<Empty text={t("Waiting for application events.")}/>}</div></section>
    <section className="panel"><h2>{t("Application signals")}</h2><Values values={{'Authentication failures':d.failures,'Server error rate':pct(d.error_rate),'Mean response duration':num(d.mean_duration_ms)+' ms','Resolved incidents':d.resolved_incidents}}/><h3>{t("Alert severity")}</h3>{d.severity.map(x=><p className="signal" key={x.name}><Badge value={x.name}/><b>{x.count}</b></p>)}</section></div></>:q.isPending?<section className="panel"><Skeleton rows={5}/></section>:null}</>
}

function Applications({apps,me}:{apps:App[],me:Me}){
  const t=useText()

  const [link,setLink]=useSearchParams()
  const [selected,setSelected]=useState<App|true>()
  const selectedApp=selected??(link.get('create')==='1'&&!me.demo&&['owner','developer'].includes(me.role)?true:apps.find(app=>app.id===link.get('inspect')))
  const closeApp=()=>{setSelected(undefined);setLink({},{replace:true})}
  const [credential,setCredential]=useState('')
  const [q,setQ]=useState('')
  const edit=!me.demo&&['owner','developer'].includes(me.role)
  return <><Head title="Applications" description={t("Monitor integrations and manage application credentials.")}>{edit&&<button className="btn primary" onClick={()=>setSelected(true)}>{t("Register application")}</button>}</Head><section className="panel">
  <div className="toolbar"><input aria-label={t("Search applications")} placeholder={t("Search applications")} value={q} onChange={e=>setQ(e.target.value)}/></div>
  {apps.length?<Table heads={['Application','Environment','Integration','Telemetry','Events','Last received','Actions']}>{apps.filter(a=>a.name.toLowerCase().includes(q.toLowerCase())).map(a=><tr key={a.id}><td><b>{a.name}</b><small>{a.framework}</small></td><td><Badge value={a.environment}/></td><td><Badge value={a.archived?'archived':a.credential_active?'active':me.demo?'synthetic':'disconnected'}/></td><td><Badge value={a.health}/></td><td>{num(a.count)}</td><td>{time(a.last_seen)}</td><td><button className="btn" onClick={()=>setSelected(a)}>{t("Details")}</button></td></tr>)}</Table>:<Empty text={t("Register an application to start monitoring.")}/>}</section>
  {selectedApp&&<Modal title={selectedApp===true?'Register application':selectedApp.name} close={()=>closeApp()}>
    {selectedApp!==true&&<Values values={{framework:selectedApp.framework,environment:selectedApp.environment,events:selectedApp.count}}/>}
    {edit&&<Action label={selectedApp===true?'Register application':'Save changes'} submit={async f=>{const d=await api<{credential?:string}>(selectedApp===true?'/applications':'/applications/'+selectedApp.id,selectedApp===true?'POST':'PUT',Object.fromEntries(f));setCredential(d.credential||'');closeApp()}}>
      <label>{t("Application name")}<input name="name" required defaultValue={selectedApp===true?'':selectedApp.name}/></label><label>{t("Framework")}<input name="framework" required defaultValue={selectedApp===true?'Laravel':selectedApp.framework}/></label>
      <label>{t("Environment")}<Select name="environment" values={['development','testing','staging','production']} current={selectedApp===true?'production':selectedApp.environment}/></label><label>Description<textarea name="description"/></label>
    </Action>}
    {selectedApp!==true&&me.role==='owner'&&!selectedApp.archived&&<Action label={t("Apply credential action")} submit={async f=>{const operation=f.get('operation');if(!window.confirm('Apply '+operation+' to '+selectedApp.name+'?'))return;const d=await api<{credential?:string}>('/applications/'+selectedApp.id+'/credentials/'+operation,'POST');setCredential(d.credential||'');closeApp()}}><label>{t("Operation")}<Select name="operation" values={['rotate','revoke','archive']}/></label></Action>}
  </Modal>}
  {credential&&<Modal title={t("Integration credential")} close={()=>setCredential('')}><p>{t("Save this credential to your application's private configuration.")}</p><output className="recovery-code">{credential}</output><p>POST /api/v1/ingest/events</p></Modal>}</>
}

function EventTable({rows,arrivals,inspect}:{rows:Event[],arrivals:string[],inspect:(row:Event)=>void}){
  const t=useText()

  const [visibility,setVisibility]=useState<VisibilityState>({source:false,event_type:false})
  const columns:ColumnDef<Event>[]=[
    {accessorKey:'timestamp',header:t('Time'),cell:({row})=>time(row.original.timestamp)},
    {accessorKey:'route',header:t('Route'),enableHiding:false,cell:({row})=><button className="text-button mono" onClick={()=>inspect(row.original)}>{row.original.method} {row.original.route}</button>},
    {accessorKey:'status',header:t('Response')},
    {accessorKey:'duration_ms',header:t('Duration'),cell:({row})=>num(row.original.duration_ms)+' ms'},
    {accessorKey:'severity',header:t('Severity'),cell:({row})=><Badge value={row.original.severity}/>},
    {accessorKey:'event_type',header:t('Event type'),cell:({row})=><Badge value={row.original.event_type}/>},
    {accessorKey:'source',header:t('Source'),cell:({row})=><code>{row.original.source||'—'}</code>},
  ]
  const table=useReactTable({data:rows,columns,state:{columnVisibility:visibility},
    onColumnVisibilityChange:setVisibility,
    getRowId:row=>row.id,getCoreRowModel:getCoreRowModel()})
  return <><details className="event-columns"><summary>{t("Visible columns")}</summary><div className="toolbar">{table.getAllLeafColumns().filter(c=>c.getCanHide()).map(c=><label key={c.id}><input type="checkbox" checked={c.getIsVisible()} onChange={c.getToggleVisibilityHandler()}/> {String(c.columnDef.header)}</label>)}</div></details>
    <div className="table-wrap"><table><thead>{table.getHeaderGroups().map(group=><tr key={group.id}>{group.headers.map(h=><th scope="col" key={h.id}>{flexRender(h.column.columnDef.header,h.getContext())}</th>)}</tr>)}</thead>
    <tbody>{table.getRowModel().rows.map(row=><tr key={row.id} className={arrivals.includes(row.id)?'event-arrived':undefined}>{row.getVisibleCells().map(c=><td key={c.id}>{flexRender(c.column.columnDef.cell,c.getContext())}</td>)}</tr>)}</tbody></table></div></>
}
function Events({apps,me}:{apps:App[],me:Me}){
  const t=useText()

  const [filters,set]=useState({app_id:'',q:'',status:'',days:'7',source:'',severity:'',min_duration:'',start:'',end:'',event_type:'',method:'',auth_result:''})
  const [page,setPage]=useState(1)
  const [live,setLive]=useState(true)
  const [detail,setDetail]=useState<Event>()
  const [importing,setImporting]=useState(false)
  const [result,setResult]=useState('')
  const connected=useEventStream(live)
  const storageKey='sentinel-event-filters-'+me.workspace_id+'-'+me.user_id
  const [saved,setSaved]=useState(()=>localStorage.getItem(storageKey)||'')
  const [viewId,setViewId]=useState('')
  const [viewName,setViewName]=useState('')
  const [notice,setNotice]=useState('')
  const views=useData<{id:string,name:string,filters:Record<string,string|number>}[]>('/event-views',false,!me.demo)
  const params=new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([,v])=>v)))
  for(const key of ['start','end'] as const)if(filters[key])params.set(key,new Date(filters[key]).toISOString())
  const query=useData<{items:Event[],more:boolean}>('/events?'+params+'&page='+page,live&&!connected?5000:false)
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
    const localTime=(value:string)=>{
      const date=new Date(value)
      return Number.isFinite(date.getTime())?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16):''
    }
    const next={...filters}
    for(const key of Object.keys(next) as (keyof typeof next)[]){
      const value=String(raw[key]??(key==='days'?'7':''))
      next[key]=(key==='start'||key==='end')&&/(?:Z|[+-]\d{2}:\d{2})$/.test(value)?localTime(value):value
    }
    set(next);setPage(1)
  }
  const change=(k:keyof typeof filters,v:string)=>{set({...filters,[k]:v});setPage(1)}
  return <><Head title={t("Event explorer")} description={t("Search sanitized telemetry and follow recent activity.")}>{writable(me)&&<button className="btn" onClick={()=>{setResult('');setImporting(true)}}>{t("Import events")}</button>}<button className="btn" onClick={()=>setLive(!live)}>{t(live?'Pause live updates':'Resume live updates')}</button>{!me.demo&&['owner','analyst'].includes(me.role)&&<Action label={t("Export CSV")} submit={()=>download('/exports/events.csv?'+params,'sentinel-events.csv')}/>}</Head><section className="panel">
    <div className="toolbar"><AppSelect optional apps={apps} value={filters.app_id} onChange={v=>change('app_id',v)}/><input aria-label={t("Route search")} placeholder={t("Filter by route")} value={filters.q} onChange={e=>change('q',e.target.value)}/><input aria-label={t("HTTP status")} placeholder={t("HTTP status")} type="number" value={filters.status} onChange={e=>change('status',e.target.value)}/><select aria-label={t("Severity")} value={filters.severity} onChange={e=>change('severity',e.target.value)}><option value="">{t("All severities")}</option>{['info','medium','high'].map(v=><option key={v}>{v}</option>)}</select><select aria-label={t("Date range")} value={filters.days} onChange={e=>change('days',e.target.value)}>{[1,7,30,90].map(v=><option key={v} value={v}>Last {v} days</option>)}</select></div>
    <div className="toolbar"><input aria-label={t("Source identifier")} placeholder={t("Pseudonymous source ID")} value={filters.source} onChange={e=>change('source',e.target.value)}/><input aria-label={t("Minimum duration")} placeholder={t("Minimum duration (ms)")} type="number" min={0} value={filters.min_duration} onChange={e=>change('min_duration',e.target.value)}/></div>
    <details className="more-filters"><summary>{t("Time range and saved view")}</summary><div className="toolbar">
      <label>{t("From (local)")}<input type="datetime-local" value={filters.start} onChange={e=>change('start',e.target.value)}/></label>
      <label>{t("Through (local)")}<input type="datetime-local" value={filters.end} onChange={e=>change('end',e.target.value)}/></label>
      <label>{t("Event type")}<SelectType value={filters.event_type} change={v=>change('event_type',v)}/></label>
      <button className="btn" onClick={()=>{const value=JSON.stringify(filters);localStorage.setItem(storageKey,value);setSaved(value)}}>{t("Save current filters")}</button>
      <button className="btn" disabled={!saved} onClick={()=>{try{applySaved(JSON.parse(saved))}catch{setSaved('')}}}>{t("Restore saved filters")}</button>
      <label>{t("HTTP method")}<select value={filters.method} onChange={e=>change('method',e.target.value)}><option value="">{t("Any method")}</option>{['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>{t("Authentication result")}<select value={filters.auth_result} onChange={e=>change('auth_result',e.target.value)}><option value="">{t("Any outcome")}</option>{['success','failure','none'].map(v=><option key={v}>{v}</option>)}</select></label>
    </div>
    {!me.demo&&<div className="saved-views"><Action label={t("Save named view")} submit={async()=>{
      const savedView=await api<{id:string}>('/event-views','PUT',{name:viewName,filters:Object.fromEntries(params)})
      setViewId(savedView.id);setNotice('View saved')
    }}><label>{t("View name")}<input value={viewName} onChange={e=>setViewName(e.target.value)} maxLength={80} required/></label></Action>
    <label>{t("Workspace views")}<select value={viewId} onChange={e=>{
      setViewId(e.target.value)
      const chosen=views.data?.find(v=>v.id===e.target.value)
      if(chosen){applySaved(chosen.filters);setViewName(chosen.name)}
    }}><option value="">{t("Choose a view")}</option>{views.data?.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
    {viewId&&<Action label={t("Delete selected view")} submit={async()=>{await api('/event-views/'+viewId,'DELETE');setViewId('');setNotice('View deleted')}}/>}
    {notice&&<small role="status">{t(notice)}</small>}</div>}
    </details><small role="status">{t(live?(connected?'Live stream connected':'Polling every 5 seconds'):'Live updates paused')}</small>
    <Alert text={query.error?.message}/>{query.isPending?<Skeleton rows={5}/>:query.data?.items.length?<EventTable rows={query.data.items} arrivals={arrivals} inspect={setDetail}/>:<Empty text={t("No events match these filters.")}/>}
    <div className="toolbar"><button className="btn" disabled={page<=1} onClick={()=>setPage(page-1)}>{t("Previous")}</button><span>{t("Page")+" "}{page}</span><button className="btn" disabled={!query.data?.more} onClick={()=>setPage(page+1)}>{t("Next")}</button></div></section>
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
    {detail&&<Modal title={detail.method+' '+detail.route} close={()=>setDetail(undefined)}><Values values={{...detail,timestamp:time(detail.timestamp)}}/><EventTimeline event={detail} inspect={setDetail}/></Modal>}</>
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

  return <select value={value} onChange={e=>change(e.target.value)}><option value="">{t("Any event type")}</option>{['http','authentication','authorization','error','input_warning'].map(v=><option key={v}>{v}</option>)}</select>
}
function Sources(){
  const t=useText()

  const q=useData<{source:string,events:number,first_seen:string,last_seen:string}[]>('/sources')
  return <><Head title={t("Source activity")} description={t("Event activity by application-scoped pseudonymous identifier.")}/><section className="panel"><Alert text={q.error?.message}/><Table heads={['Source','Events','First seen','Last seen']}>{q.data?.map(r=><tr key={r.source}><td className="mono">{r.source}</td><td>{r.events}</td><td>{time(r.first_seen)}</td><td>{time(r.last_seen)}</td></tr>)}</Table></section></>
}
export default function Pages({page,me}:{page:string,me:Me}){
  const t=useText()

  const q=useData<App[]>('/applications')
  const apps=q.data||[]
  if(page==='overview')return <Overview apps={apps}/>
  if(page==='applications')return <Applications apps={apps} me={me}/>
  if(page==='events')return <Events apps={apps} me={me}/>
  if(page==='studio')return <Studio me={me}/>
  if(page==='features')return <Features/>
  if(page==='sources')return <Sources/>
  if(page==='settings')return <Settings me={me}/>
  if(page in titles)return <Records page={page} apps={apps} me={me}/>
  return <Head title={t("Page not found")}/>
}
