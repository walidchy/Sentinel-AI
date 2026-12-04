import {useState} from 'react'
import {Link} from 'react-router-dom'
import {api,download,useData} from './api'
import {Action,Alert,AppSelect,Badge,Empty,Head,Json,Modal,Select,Table,Values,obj,pct,str,time,writable,type App,type Entry,type Event,type Me} from './ui'
import {ModelDetails} from './Studio'

export const titles:Record<string,string>={alerts:'Alerts',incidents:'Incidents',rules:'Detection rules',datasets:'Datasets',models:'Model registry',comparison:'Model comparison',reports:'Reports',jobs:'Background jobs',audit:'Audit log',notifications:'Notifications'}
const fields=['failed_auth_count','denied_count','request_count','server_error_ratio','mean_duration_ms','client_error_ratio','max_route_share']

function RuleForm({item,apps,done}:{item?:Entry,apps:App[],done:()=>void}){
  const d=item?.data||{}
  return <Action label={item?'Update rule':'Create rule'} submit={async f=>{await api(item?'/rules/'+item.id:'/applications/'+f.get('app_id')+'/rules',item?'PUT':'POST',{name:f.get('name'),feature:f.get('feature'),threshold:Number(f.get('threshold')),severity:f.get('severity'),window_seconds:Number(f.get('window_seconds')),cooldown_minutes:Number(f.get('cooldown_minutes')),enabled:f.has('enabled')});done()}}>
    {!item&&<label>Application<AppSelect apps={apps}/></label>}<label>Rule name<input name="name" required defaultValue={item?.name}/></label><label>Feature<Select name="feature" values={fields} current={d.feature}/></label>
    <label>Threshold<input name="threshold" type="number" min={.001} step="any" required defaultValue={str(d.threshold??8)}/></label><label>Severity<Select name="severity" values={['low','medium','high','critical']} current={d.severity??'high'}/></label>
    <label>Window (seconds)<Select name="window_seconds" values={[60,300,900]} current={d.window_seconds??300}/></label><label>Cooldown (minutes)<input name="cooldown_minutes" type="number" min={0} max={1440} defaultValue={str(d.cooldown_minutes??15)}/></label><label><input name="enabled" type="checkbox" defaultChecked={d.enabled!==false}/> Enabled</label>
  </Action>
}
function Create({page,apps,done}:{page:string,apps:App[],done:()=>void}){
  const alerts=useData<Entry[]>('/records/alerts')
  if(page==='rules')return <RuleForm apps={apps} done={done}/>
  const label=page==='incidents'?'Create incident':page==='reports'?'Generate report':'Save dataset'
  return <Action label={label} submit={async f=>{
    if(page==='incidents')await api('/incidents','POST',{name:f.get('name'),description:f.get('description'),assignee:f.get('assignee'),alerts:f.getAll('alerts')})
    if(page==='reports')await api('/reports','POST',{name:f.get('name'),days:Number(f.get('days')),app_id:f.get('app_id')||null,findings:f.get('findings')})
    if(page==='datasets'){
      const file=f.get('file')
      const base='/applications/'+f.get('app_id')+'/datasets'
      const data={name:f.get('name'),window_seconds:Number(f.get('window_seconds'))}
      if(file instanceof File&&file.size){
        if(file.size>3000000)throw new Error('Choose a file smaller than 3 MB.')
        await api(base+'/import','POST',{...data,format:file.name.endsWith('.csv')?'csv':'json',content:await file.text(),mapping:JSON.parse(str(f.get('mapping'))||'{}')})
      }else await api(base,'POST',data)
    }
    done()
  }}>
    <label>Name<input name="name" required maxLength={100}/></label>{page!=='incidents'&&<label>Application<AppSelect apps={apps} optional={page==='reports'}/></label>}
    {page==='incidents'&&<><label>Related alerts<select name="alerts" required multiple>{alerts.data?.map(a=><option key={a.id} value={a.id}>{a.name} · {a.id.slice(0,8)}</option>)}</select></label><label>Assignee<input name="assignee"/></label><label>Description<textarea name="description"/></label></>}
    {page==='reports'&&<><label>Days<Select name="days" values={[1,7,30]} current={7}/></label><label>Analyst findings<textarea name="findings"/></label></>}
    {page==='datasets'&&<><label>Window seconds<Select name="window_seconds" values={[60,300,900]} current={300}/></label><label>CSV or JSON file<input type="file" name="file" accept=".csv,.json"/></label><label>Column mapping JSON<input name="mapping" placeholder='{"event_time":"timestamp"}'/></label><p>Leave the file empty to snapshot collected application events.</p></>}
  </Action>
}
function Evidence({id}:{id:string}){
  const {data,error}=useData<Event>('/events/'+id)
  return <p className="signal">{data?<><span className="mono">{data.method} {data.route}</span><Badge value={data.status}/><small>{time(data.timestamp)}</small></>:error?'Evidence unavailable':'Loading evidence…'}</p>
}
function Timeline({data}:{data:unknown}){
  const list=Array.isArray(data)?data:[]
  return <><h3>Activity timeline</h3>{list.length?<ol className="timeline">{list.map((v,i)=>{const x=obj(v);return <li key={i}><Badge value={x.status}/><p>{str(x.note)||'Status updated'}</p><small>{str(x.actor)} · {time(x.at)}</small></li>})}</ol>:<Empty text="No analyst activity recorded."/>}</>
}
function Assignee({value}:{value:string}){
  const analysts=useData<{id:string,name:string}[]>('/analysts')
  return <label>Assigned analyst<select name="assignee" defaultValue={value}><option value="">Unassigned</option>{analysts.data?.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
}
function Details({r,kind,apps,me,close}:{r:Entry,kind:string,apps:App[],me:Me,close:()=>void}){
  const d=r.data
  const edit=writable(me)
  if(kind==='models')return <ModelDetails entry={r} me={me} appName={apps.find(a=>a.id===r.app_id)?.name}/>
  if(kind==='rules')return edit?<RuleForm item={r} apps={apps} done={close}/>:<Values values={d}/>
  if(kind==='alerts')return <><p><Badge value={d.severity}/> <Badge value={r.status}/></p><p>{str(d.explanation??d.recommendation)}</p><Values values={{method:d.method,'Risk score':d.risk,'Observed value':d.observed,threshold:d.threshold,feedback:d.feedback}}/>
    {Array.isArray(d.evidence)&&<Json value={d.evidence}/>}<h3>Related events</h3>{Array.isArray(d.events)&&d.events.slice(0,8).map(id=><Evidence id={str(id)} key={str(id)}/>)}<Timeline data={d.timeline}/>
    {edit&&<Action label="Save review" submit={f=>api('/alerts/'+r.id,'PATCH',{status:f.get('status'),assignee:f.get('assignee'),feedback:f.get('feedback')||null,note:f.get('note')})}><label>Status<Select name="status" values={['new','acknowledged','investigating','resolved','dismissed','reopened']} current={r.status}/></label><Assignee value={str(d.assignee)}/><label>Feedback<Select name="feedback" values={['','confirmed suspicious','benign','false positive','needs investigation','insufficient evidence']}/></label><label>Note<textarea name="note"/></label></Action>}</>
  if(kind==='incidents')return <><p>{str(d.description)}</p><Values values={{assignee:d.assignee,severity:d.severity,status:r.status,alerts:Array.isArray(d.alerts)?d.alerts.join(', '):''}}/><Timeline data={d.timeline}/>
    {edit&&<Action label="Export incident PDF" submit={()=>download('/incidents/'+r.id+'/pdf','sentinel-incident.pdf')}/>}
    {edit&&<Action label="Record incident update" submit={f=>api('/incidents/'+r.id,'PATCH',Object.fromEntries(f))}><label>Status<Select name="status" values={['open','triaged','investigating','contained','resolved','closed','reopened']} current={r.status}/></label><label>Assignee<input name="assignee" defaultValue={str(d.assignee)}/></label><label>Finding or resolution note<textarea name="note" required/></label></Action>}</>
  if(kind==='reports')return <><p>{str(d.findings)}</p><Values values={Object.fromEntries(Object.entries(obj(d.metrics)).filter(([,v])=>typeof v==='number'))}/>{edit&&<div className="toolbar">{['pdf','csv'].map(fmt=><Action key={fmt} label={'Download '+fmt.toUpperCase()} submit={()=>download('/reports/'+r.id+'/'+fmt,'sentinel-report.'+fmt)}/>)}</div>}</>
  return <><Json value={d}/>{kind==='jobs'&&edit&&['queued','running'].includes(r.status)&&<Action label="Request cancellation" submit={()=>api('/jobs/'+r.id+'/cancel','POST')}/>}
    {kind==='notifications'&&!me.demo&&r.status==='unread'&&<Action label="Mark as read" submit={()=>api('/notifications/'+r.id+'/read','POST')}/>}
    {kind==='datasets'&&me.role==='owner'&&<Action label="Delete dataset" submit={async()=>{if(window.confirm('Permanently delete this dataset?')){await api('/datasets/'+r.id,'DELETE');close()}}}/>}</>
}

export default function Records({page,apps,me}:{page:string,apps:App[],me:Me}){
  const kind=page==='comparison'?'models':page
  const [id,setId]=useState('')
  const [search,setSearch]=useState('')
  const [create,setCreate]=useState(false)
  const [pipeline,setPipeline]=useState('')
  const q=useData<Entry[]>('/records/'+kind,['jobs','alerts','notifications'].includes(kind)?5000:false)
  const detail=q.data?.find(r=>r.id===id)
  const [checked,setChecked]=useState<string[]>([])
  const [compare,setCompare]=useState<string[]>([])
  const models=kind==='models'
  const label:Record<string,string>={datasets:'Add dataset',rules:'Create rule',incidents:'Create incident',reports:'Generate report'}
  const data=q.data?.filter(r=>r.name.toLowerCase().includes(search.toLowerCase())&&(!pipeline||r.data.pipeline===pipeline))||[]
  return <><Head title={titles[page]} description={models?'Inspect measured experiments and their dataset provenance.':undefined}>{writable(me)&&label[page]&&<button className="btn primary" onClick={()=>setCreate(true)}>{label[page]}</button>}{models&&<Link className="btn" to="/console/studio">ML Studio</Link>}</Head>
    <section className="panel"><div className="toolbar"><input aria-label="Search records" placeholder={'Search '+titles[page].toLowerCase()} value={search} onChange={e=>setSearch(e.target.value)}/>{models&&<select aria-label="Detection pipeline" onChange={e=>setPipeline(e.target.value)}><option value="">All pipelines</option><option value="application">Application behavior</option><option value="network">Network benchmark</option></select>}</div>
    {page==='alerts'&&writable(me)&&checked.length>0&&<Action label={'Acknowledge selected ('+checked.length+')'} submit={async()=>{await api('/alerts/acknowledge','POST',{ids:checked});setChecked([])}}/>}
    {page==='comparison'&&compare.length>0&&<div className="comparison-grid" aria-label="Selected experiment metrics">{data.filter(r=>compare.includes(r.id)).map(r=>{const m=obj(r.data.evaluation);return <article className="compare-model" key={r.id}><h3>{r.name}</h3><small>{str(m.evaluation_split??r.data.dataset_name)}</small>{Object.entries({Precision:m.binary_precision,Recall:m.binary_recall,F1:m.binary_f1,'False-positive rate':m.false_positive_rate}).map(([label,value])=>typeof value==='number'&&<label key={label}>{label} <span>{pct(value)}</span><meter min={0} max={1} value={value}/></label>)}</article>})}</div>}
    <Alert text={q.error?.message}/>{data.length?<Table heads={models?['Experiment','Pipeline','Status','F1','False-positive rate','Details']:['Name','Status','Application','Created','Details']}>{data.map(r=>{
      const m=obj(r.data.evaluation)
      return <tr key={r.id}><td>{page==='alerts'&&writable(me)&&['new','reopened'].includes(r.status)&&<input type="checkbox" aria-label={'Select '+r.name} checked={checked.includes(r.id)} onChange={e=>setChecked(e.target.checked?[...checked,r.id].slice(0,100):checked.filter(id=>id!==r.id))}/>}{page==='comparison'&&<input type="checkbox" aria-label={'Compare '+r.name} checked={compare.includes(r.id)} disabled={!compare.includes(r.id)&&compare.length>=4} onChange={e=>setCompare(e.target.checked?[...compare,r.id]:compare.filter(id=>id!==r.id))}/>}<button className="text-button" onClick={()=>setId(r.id)}>{r.name}</button>{models&&<small>{apps.find(a=>a.id===r.app_id)?.name||str(r.data.dataset_name)}</small>}</td>{models?<><td><Badge value={r.data.pipeline}/></td><td><Badge value={r.status}/></td><td>{pct(m.binary_f1??m.f1_macro)}</td><td>{pct(m.false_positive_rate)}</td></>:<><td><Badge value={r.status}/></td><td>{apps.find(a=>a.id===r.app_id)?.name||'Workspace'}</td><td>{time(r.created)}</td></>}
      <td><button className="btn" aria-label={'Inspect '+r.name} onClick={()=>setId(r.id)}>Inspect</button></td></tr>
    })}</Table>:<Empty text={q.isPending?'Loading records…':'No matching records.'}/>}</section>
    {create&&<Modal title={label[page]} close={()=>setCreate(false)}><Create page={page} apps={apps} done={()=>setCreate(false)}/></Modal>}
    {detail&&<Modal title={detail.name} close={()=>setId('')}><Details r={detail} kind={kind} apps={apps} me={me} close={()=>setId('')}/></Modal>}
  </>
}
