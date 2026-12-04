import {useState} from 'react'
import {Link} from 'react-router-dom'
import {Activity,Boxes,Folder,ShieldAlert} from 'lucide-react'
import {Area,AreaChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {api,download,useData,useEventStream} from './api'
import {Action,Alert,AppSelect,Badge,Empty,Head,Modal,Select,Table,Values,num,pct,time,writable,type App,type Event,type Me} from './ui'
import {Studio,Features} from './Studio'
import Settings from './Settings'
import Records,{titles} from './Records'

function Overview({apps}:{apps:App[]}){
  type Stats={applications:number,events:number,alerts:number,incidents:number,failures:number,error_rate:number,resolved_incidents:number,mean_duration_ms:number,volume:{time:string,count:number}[],severity:{name:string,count:number}[]}
  const [selected,setSelected]=useState('')
  const [days,setDays]=useState('7')
  const q=useData<Stats>('/overview?days='+days+(selected?'&app_id='+selected:''),15000)
  const d=q.data
  const stat=(name:string,value:unknown,to:string,Icon:typeof Activity)=><Link className="panel kpi" to={'/console/'+to}><span><Icon size={17}/>{name}</span><strong>{num(value)}</strong></Link>
  return <><Head title="Security overview" description="Application telemetry, detections, and investigations."><AppSelect optional apps={apps} value={selected} onChange={setSelected}/><select aria-label="Date range" value={days} onChange={e=>setDays(e.target.value)}><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></Head>
    <Alert text={q.error?.message}/>{d?<><div className="kpis">{stat('Applications',d.applications,'applications',Boxes)}{stat('Events',d.events,'events',Activity)}{stat('Alerts',d.alerts,'alerts',ShieldAlert)}{stat('Open incidents',d.incidents,'incidents',Folder)}</div>
    <div className="grid-two overview-grid"><section className="panel chart-panel"><h2>Event volume</h2><div style={{height:270}}>{d.volume.length?<ResponsiveContainer><AreaChart data={d.volume}><defs><linearGradient id="event-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3bd4b3" stopOpacity={.4}/><stop offset="1" stopColor="#3bd4b3" stopOpacity={.02}/></linearGradient></defs><XAxis dataKey="time" tickFormatter={s=>s.slice(5)}/><YAxis width={55}/><Tooltip/><Area isAnimationActive={false} type="monotone" dataKey="count" stroke="#3bd4b3" strokeWidth={2} fill="url(#event-fill)"/></AreaChart></ResponsiveContainer>:<Empty text="Waiting for application events."/>}</div></section>
    <section className="panel"><h2>Application signals</h2><Values values={{'Authentication failures':d.failures,'Server error rate':pct(d.error_rate),'Mean response duration':num(d.mean_duration_ms)+' ms','Resolved incidents':d.resolved_incidents}}/><h3>Alert severity</h3>{d.severity.map(x=><p className="signal" key={x.name}><Badge value={x.name}/><b>{x.count}</b></p>)}</section></div></>:q.isPending?<p role="status" className="panel">Loading workspace data…</p>:null}</>
}

function Applications({apps,me}:{apps:App[],me:Me}){
  const [selected,setSelected]=useState<App|true>()
  const [credential,setCredential]=useState('')
  const [q,setQ]=useState('')
  const edit=!me.demo&&['owner','developer'].includes(me.role)
  return <><Head title="Applications" description="Monitor integrations and manage application credentials.">{edit&&<button className="btn primary" onClick={()=>setSelected(true)}>Register application</button>}</Head><section className="panel">
  <div className="toolbar"><input aria-label="Search applications" placeholder="Search applications" value={q} onChange={e=>setQ(e.target.value)}/></div>
  {apps.length?<Table heads={['Application','Environment','Integration','Telemetry','Events','Last received','Actions']}>{apps.filter(a=>a.name.toLowerCase().includes(q.toLowerCase())).map(a=><tr key={a.id}><td><b>{a.name}</b><small>{a.framework}</small></td><td><Badge value={a.environment}/></td><td><Badge value={a.archived?'archived':a.credential_active?'active':me.demo?'synthetic':'disconnected'}/></td><td><Badge value={a.health}/></td><td>{num(a.count)}</td><td>{time(a.last_seen)}</td><td><button className="btn" onClick={()=>setSelected(a)}>Details</button></td></tr>)}</Table>:<Empty text="Register an application to start monitoring."/>}</section>
  {selected&&<Modal title={selected===true?'Register application':selected.name} close={()=>setSelected(undefined)}>
    {selected!==true&&<Values values={{framework:selected.framework,environment:selected.environment,events:selected.count}}/>}
    {edit&&<Action label={selected===true?'Register application':'Save changes'} submit={async f=>{const d=await api<{credential?:string}>(selected===true?'/applications':'/applications/'+selected.id,selected===true?'POST':'PUT',Object.fromEntries(f));setCredential(d.credential||'');setSelected(undefined)}}>
      <label>Application name<input name="name" required defaultValue={selected===true?'':selected.name}/></label><label>Framework<input name="framework" required defaultValue={selected===true?'Laravel':selected.framework}/></label>
      <label>Environment<Select name="environment" values={['development','testing','staging','production']} current={selected===true?'production':selected.environment}/></label><label>Description<textarea name="description"/></label>
    </Action>}
    {selected!==true&&me.role==='owner'&&!selected.archived&&<Action label="Apply credential action" submit={async f=>{const operation=f.get('operation');if(!window.confirm('Apply '+operation+' to '+selected.name+'?'))return;const d=await api<{credential?:string}>('/applications/'+selected.id+'/credentials/'+operation,'POST');setCredential(d.credential||'');setSelected(undefined)}}><label>Operation<Select name="operation" values={['rotate','revoke','archive']}/></label></Action>}
  </Modal>}
  {credential&&<Modal title="Integration credential" close={()=>setCredential('')}><p>Save this credential to your application's private configuration.</p><output className="recovery-code">{credential}</output><p>POST /api/v1/ingest/events</p></Modal>}</>
}

function Events({apps,me}:{apps:App[],me:Me}){
  const [filters,set]=useState({app_id:'',q:'',status:'',days:'7',source:'',severity:'',min_duration:'',start:'',end:'',event_type:''})
  const [page,setPage]=useState(1)
  const [live,setLive]=useState(true)
  const [detail,setDetail]=useState<Event>()
  const [importing,setImporting]=useState(false)
  const [result,setResult]=useState('')
  const connected=useEventStream(live)
  const storageKey='sentinel-event-filters-'+me.workspace_id+'-'+me.user_id
  const [saved,setSaved]=useState(()=>localStorage.getItem(storageKey)||'')
  const params=new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([,v])=>v)))
  for(const key of ['start','end'] as const)if(filters[key])params.set(key,new Date(filters[key]).toISOString())
  const query=useData<{items:Event[],more:boolean}>('/events?'+params+'&page='+page,live&&!connected?5000:false)
  const change=(k:keyof typeof filters,v:string)=>{set({...filters,[k]:v});setPage(1)}
  return <><Head title="Event explorer" description="Search sanitized telemetry and follow recent activity.">{writable(me)&&<button className="btn" onClick={()=>{setResult('');setImporting(true)}}>Import events</button>}<button className="btn" onClick={()=>setLive(!live)}>{live?'Pause live updates':'Resume live updates'}</button>{!me.demo&&['owner','analyst'].includes(me.role)&&<Action label="Export CSV" submit={()=>download('/exports/events.csv?'+params,'sentinel-events.csv')}/>}</Head><section className="panel">
    <div className="toolbar"><AppSelect optional apps={apps} value={filters.app_id} onChange={v=>change('app_id',v)}/><input aria-label="Route search" placeholder="Filter by route" value={filters.q} onChange={e=>change('q',e.target.value)}/><input aria-label="HTTP status" placeholder="HTTP status" type="number" value={filters.status} onChange={e=>change('status',e.target.value)}/><select aria-label="Severity" value={filters.severity} onChange={e=>change('severity',e.target.value)}><option value="">All severities</option>{['info','medium','high'].map(v=><option key={v}>{v}</option>)}</select><select aria-label="Date range" value={filters.days} onChange={e=>change('days',e.target.value)}>{[1,7,30,90].map(v=><option key={v} value={v}>Last {v} days</option>)}</select></div>
    <div className="toolbar"><input aria-label="Source identifier" placeholder="Pseudonymous source ID" value={filters.source} onChange={e=>change('source',e.target.value)}/><input aria-label="Minimum duration" placeholder="Minimum duration (ms)" type="number" min={0} value={filters.min_duration} onChange={e=>change('min_duration',e.target.value)}/></div>
    <details className="more-filters"><summary>Time range and saved view</summary><div className="toolbar">
      <label>From (local)<input type="datetime-local" value={filters.start} onChange={e=>change('start',e.target.value)}/></label>
      <label>Through (local)<input type="datetime-local" value={filters.end} onChange={e=>change('end',e.target.value)}/></label>
      <label>Event type<SelectType value={filters.event_type} change={v=>change('event_type',v)}/></label>
      <button className="btn" onClick={()=>{const value=JSON.stringify(filters);localStorage.setItem(storageKey,value);setSaved(value)}}>Save current filters</button>
      <button className="btn" disabled={!saved} onClick={()=>{try{set({...filters,...JSON.parse(saved)});setPage(1)}catch{setSaved('')}}}>Restore saved filters</button>
    </div></details><small role="status">{live?(connected?'Live stream connected':'Polling every 5 seconds'):'Live updates paused'}</small>
    <Alert text={query.error?.message}/>{query.data?.items.length?<Table heads={['Time','Route','Response','Duration','Severity']}>{query.data.items.map(e=><tr key={e.id}><td>{time(e.timestamp)}</td><td><button className="text-button mono" onClick={()=>setDetail(e)}>{e.method} {e.route}</button></td><td>{e.status}</td><td>{num(e.duration_ms)} ms</td><td><Badge value={e.severity}/></td></tr>)}</Table>:<Empty/>}
    <div className="toolbar"><button className="btn" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button className="btn" disabled={!query.data?.more} onClick={()=>setPage(page+1)}>Next</button></div></section>
    {importing&&<Modal title="Import structured events" close={()=>setImporting(false)}>
      <p>Import up to 200 sanitized events in CSV or JSON using the ingestion fields.</p>
      <Action label="Import file" submit={async f=>{
        const file=f.get('file')
        if(!(file instanceof File)||!file.size||file.size>240000)throw new Error('Select a CSV or JSON file smaller than 240 kB.')
        const counts=await api<{accepted:number,duplicates:number}>('/applications/'+f.get('app_id')+'/events/import','POST',{name:'Structured event import',format:file.name.toLowerCase().endsWith('.csv')?'csv':'json',content:await file.text()})
        setResult(counts.accepted+' accepted · '+counts.duplicates+' duplicates')
      }}><AppSelect apps={apps}/><label>Event file<input name="file" type="file" accept=".csv,.json" required/></label></Action>
      {result&&<p className="notice" role="status">{result}</p>}
    </Modal>}
    {detail&&<Modal title={detail.method+' '+detail.route} close={()=>setDetail(undefined)}><Values values={{...detail,timestamp:time(detail.timestamp)}}/></Modal>}</>
}
function SelectType({value,change}:{value:string,change:(v:string)=>void}){
  return <select value={value} onChange={e=>change(e.target.value)}><option value="">Any event type</option>{['http','authentication','authorization','error'].map(v=><option key={v}>{v}</option>)}</select>
}
function Sources(){
  const q=useData<{source:string,events:number,first_seen:string,last_seen:string}[]>('/sources')
  return <><Head title="Source activity" description="Event activity by application-scoped pseudonymous identifier."/><section className="panel"><Alert text={q.error?.message}/><Table heads={['Source','Events','First seen','Last seen']}>{q.data?.map(r=><tr key={r.source}><td className="mono">{r.source}</td><td>{r.events}</td><td>{time(r.first_seen)}</td><td>{time(r.last_seen)}</td></tr>)}</Table></section></>
}
export default function Pages({page,me}:{page:string,me:Me}){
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
  return <Head title="Page not found"/>
}
