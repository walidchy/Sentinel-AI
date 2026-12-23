import {currentLanguage,useText} from './i18n'
import {useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {Bell, Cpu, Database, FileText, FolderOpen, GitCompareArrows, ListFilter, Search, ShieldAlert} from 'lucide-react'
import {api,download,useData} from './api'
import {Action,Alert,AppSelect,Badge,Empty,Head,Json,Modal,Select,Skeleton,Table,Values,num,obj,pct,pretty,str,time,writable,type App,type Entry,type Event,type Me} from './ui'
import {Conditions,Measurements} from './Ranges'
import {AlertLanes,CaseFiles,ModelField,RuleSentence} from './Signals'
import {ComparisonChart,ModelDetails} from './Studio'

export const titles:Record<string,string>={alerts:'Alerts',incidents:'Incidents',rules:'Detection rules',datasets:'Datasets',models:'Model registry',comparison:'Model comparison',reports:'Reports',jobs:'Background jobs',audit:'Audit log',notifications:'Notifications'}
const pageAppearance={
  alerts:{icon:ShieldAlert,description:'Review detections, evidence, and analyst assignments.'},
  incidents:{icon:FolderOpen,description:'Track investigations from the first signal to resolution.'},
  rules:{icon:ListFilter,description:'Named limits that turn telemetry into alerts.'},
  datasets:{icon:Database,description:'Inspect versioned datasets and their provenance.'},
  models:{icon:Cpu,description:'Inspect measured experiments and their dataset provenance.'},
  comparison:{icon:GitCompareArrows,description:'Compare measured results across selected experiments.'},
  reports:{icon:FileText,description:'Review and export workspace findings.'},
  notifications:{icon:Bell,description:'Review workspace notifications and their status.'},
}
const fields=['failed_auth_count','denied_count','request_count','server_error_ratio','mean_duration_ms','client_error_ratio','max_route_share']

function RuleForm({item,apps,done}:{item?:Entry,apps:App[],done:()=>void}){
  const t=useText()

  const d=item?.data||{}
  const [conditions,setConditions]=useState(()=>Array.isArray(d.conditions)?d.conditions.map(obj):[])
  return <Action label={item?'Update rule':'Create rule'} submit={async f=>{await api(item?'/rules/'+item.id:'/applications/'+f.get('app_id')+'/rules',item?'PUT':'POST',{name:f.get('name'),feature:f.get('feature'),threshold:Number(f.get('threshold')),severity:f.get('severity'),window_seconds:Number(f.get('window_seconds')),cooldown_minutes:Number(f.get('cooldown_minutes')),enabled:f.has('enabled'),notify:f.has('notify'),comparison:f.get('comparison'),match:f.get('match'),conditions:conditions.map((_,i)=>({feature:f.get('feature-'+i),comparison:f.get('comparison-'+i),threshold:Number(f.get('threshold-'+i))}))});done()}}>
    {!item&&<label>{t('Application')}<AppSelect apps={apps}/></label>}<label>{t("Rule name")}<input name="name" required defaultValue={item?.name}/></label><label>{t("Feature")}<Select name="feature" values={fields} current={d.feature}/></label>
    <label>{t("Comparison")}<Select name="comparison" values={['gte','lte']} current={d.comparison}/></label><label>{t("Threshold")}<input name="threshold" type="number" min={0} step="any" required defaultValue={str(d.threshold??8)}/></label><label>{t("Severity")}<Select name="severity" values={['low','medium','high','critical']} current={d.severity??'high'}/></label>
    <label>{t("Window (seconds)")}<Select name="window_seconds" values={[60,300,900]} current={d.window_seconds??300}/></label><fieldset className="rule-conditions"><legend>{t("Additional conditions")}</legend>
      <label>{t("Match")}<Select name="match" values={['all','any']} current={d.match}/></label>
      {conditions.map((c,i)=><div key={i} className="rule-condition"><label>{t("Feature")}<Select name={'feature-'+i} values={fields} current={c.feature}/></label><label>{t("Comparison")}<Select name={'comparison-'+i} values={['gte','lte']} current={c.comparison}/></label><label>{t("Threshold")}<input name={'threshold-'+i} type="number" step="any" min={0} max={600000} required defaultValue={str(c.threshold??1)}/></label></div>)}
      <div className="toolbar"><button type="button" className="btn" disabled={conditions.length>=4} onClick={()=>setConditions([...conditions,{}])}>{t("Add condition")}</button><button type="button" className="btn" disabled={!conditions.length} onClick={()=>setConditions(conditions.slice(0,-1))}>{t("Remove last condition")}</button></div>
    </fieldset><label><input name="notify" type="checkbox" defaultChecked={d.notify!==false}/> {" "+t("Create in-app notification when policy allows")}</label><label>{t("Cooldown (minutes)")}<input name="cooldown_minutes" type="number" min={0} max={1440} defaultValue={str(d.cooldown_minutes??15)}/></label><label><input name="enabled" type="checkbox" defaultChecked={d.enabled!==false}/> {" "+t("Enabled")}</label>
  </Action>
}
async function saveDataset(form:FormData,app:string,name:string,parent?:string){
  const file=form.get('file')
  const target='/applications/'+app+'/datasets'
  const data={name,window_seconds:Number(form.get('window_seconds')),parent_version:parent}
  if(file instanceof File&&file.size){
    if(file.size>3000000)throw new Error('Choose a file smaller than 3 MB.')
    return api<Entry>(target+'/import','POST',{...data,format:file.name.toLowerCase().endsWith('.csv')?'csv':'json',content:await file.text(),mapping:JSON.parse(str(form.get('mapping'))||'{}')})
  }
  return api<Entry>(target,'POST',data)
}

function DatasetInput({width=300}:{width?:number}){
  const t=useText()
  return <>
    <label>{t('Window seconds')}<Select name="window_seconds" values={[60,300,900]} current={width}/></label>
    <label>{t('CSV or JSON file')}<input type="file" name="file" accept=".csv,.json"/></label>
    <label>{t('Column mapping JSON')}<input name="mapping" placeholder='{"event_time":"timestamp"}'/></label>
    <p>{t('Leave the file empty to snapshot collected application events.')}</p>
  </>
}

function Create({page,apps,done}:{page:string,apps:App[],done:()=>void}){
  const t=useText()

  const alerts=useData<Entry[]>('/records/alerts')
  if(page==='rules')return <RuleForm apps={apps} done={done}/>
  const label=page==='incidents'?'Create incident':page==='reports'?'Generate report':'Save dataset'
  return <Action label={label} submit={async f=>{
    if(page==='incidents')await api('/incidents','POST',{name:f.get('name'),description:f.get('description'),assignee:str(f.get('assignee')),alerts:f.getAll('alerts')})
    if(page==='reports')await api('/reports','POST',{name:f.get('name'),days:Number(f.get('days')),app_id:f.get('app_id')||null,findings:f.get('findings')})
    if(page==='datasets')await saveDataset(f,str(f.get('app_id')),str(f.get('name')))
    done()
  }}>
    <label>{t("Name")}<input name="name" required maxLength={100}/></label>{page!=='incidents'&&<label>{t('Application')}<AppSelect apps={apps} optional={page==='reports'}/></label>}
    {page==='incidents'&&<><label>{t("Related alerts")}<select name="alerts" required multiple>{alerts.data?.map(a=><option key={a.id} value={a.id}>{a.name} · {a.id.slice(0,8)}</option>)}</select></label><Assignee value=""/><label>{t("Description")}<textarea name="description" maxLength={1200}/></label></>}
    {page==='reports'&&<><label>{t("Days")}<Select name="days" values={[1,7,30]} current={7}/></label><label>{t("Analyst findings")}<textarea name="findings"/></label></>}
    {page==='datasets'&&<DatasetInput/>}
  </Action>
}
/** Leaves out what a record doesn't hold, such as the threshold of a model alert. */
const recorded=(values:Record<string,unknown>)=>Object.fromEntries(Object.entries(values).filter(([,value])=>value!==undefined&&value!==null&&value!==''))

function Evidence({id}:{id:string}){
  const t=useText()
  const {data,error}=useData<Event>('/events/'+id)
  return <div className="evidence-row">{data?<><Link className="mono" to={'/console/events?inspect='+encodeURIComponent(id)}>{data.method} {data.route}</Link><Badge value={data.status}/><time dateTime={data.timestamp}>{time(data.timestamp)}</time></>:error?t('Evidence unavailable'):t('Loading evidence…')}</div>
}
function Timeline({data}:{data:unknown}){
  const t=useText()

  const list=Array.isArray(data)?data:[]
  return <><h3>{t("Activity timeline")}</h3>{list.length?<ol className="timeline">{list.map((v,i)=>{const x=obj(v);return <li key={i}><Badge value={x.status}/><p>{(str(x.note)||t(str(x.action)||'Status updated'))}</p><small>{str(x.actor)} · {time(x.at)}</small></li>})}</ol>:<Empty text={t("No analyst activity recorded.")}/>}</>
}
function Assignee({value}:{value:string}){
  const t=useText()

  const analysts=useData<{id:string,name:string}[]>('/analysts')
  return <label>{t("Assigned analyst")}<select name="assignee" defaultValue={value} key={analysts.isPending?'loading':'ready'} disabled={analysts.isPending}><option value="">{t("Unassigned")}</option>{analysts.data?.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
}
function RelatedAlert({id}:{id:string}){
  const q=useData<Entry>('/records/alerts/'+id)
  return <p className="signal"><Link to={'/console/alerts?inspect='+id}>{q.data?.name||'Alert '+id.slice(0,8)}</Link>{q.data&&<Badge value={q.data.status}/>}</p>
}
const caseTransitions:Record<string,string[]>={
  open:['triaged','investigating','resolved'],
  triaged:['investigating','resolved'],
  investigating:['contained','resolved'],
  contained:['investigating','resolved'],
  resolved:['closed','reopened'],
  closed:['reopened'],
  reopened:['triaged','investigating','resolved'],
}

function CaseEvidence({incident,me}:{incident:Entry,me:Me}){
  const t=useText()
  const edit=writable(me)
  const list=useData<Entry[]>('/records/alerts',false,edit)
  const links=Array.isArray(incident.data.alerts)?incident.data.alerts.map(str):[]
  const rows=Array.isArray(incident.data.preserved_events)?incident.data.preserved_events as Event[]:[]
  return <section className="case-evidence">
    <h3>{t('Related alerts')}</h3>{links.map(id=><RelatedAlert key={id} id={id}/>)}
    <h3>{t('Preserved evidence')}</h3>
    {rows.length?<Table heads={['Time','Route','Response','Duration']}>{rows.map(e=><tr key={e.id}><td>{time(e.timestamp)}</td><td><code>{e.method} {e.route}</code></td><td>{e.status}</td><td>{e.duration_ms} ms</td></tr>)}</Table>:<Empty text="No event snapshots are preserved."/>}
    {edit&&<details><summary>{t('Attach and preserve evidence')}</summary>
      <p>{t('Preserved snapshots stay with the incident after scheduled log deletion.')}</p>
      <Action label="Save evidence" success="Evidence saved" submit={f=>{
        const alerts=f.getAll('alerts')
        const preserve=f.has('preserve')
        if(!alerts.length&&!preserve)throw new Error('Select alerts or preserve the linked evidence.')
        return api('/incidents/'+incident.id+'/evidence','POST',{alerts,preserve})
      }}>
        <label>{t('Additional alerts')}<select name="alerts" multiple>{list.data?.filter(a=>!links.includes(a.id)).map(a=><option key={a.id} value={a.id}>{a.name} · {a.id.slice(0,8)}</option>)}</select></label>
        <label><input type="checkbox" name="preserve"/> {t('Preserve event snapshots')}</label>
      </Action>
      {me.role==='owner'&&rows.length>0&&<Action label="Release preserved evidence" submit={async()=>{
        if(window.confirm(t('Release all snapshots saved with this incident?')))await api('/incidents/'+incident.id+'/evidence','DELETE')
      }}/>}
    </details>}
  </section>
}

function DatasetDetails({entry,me,close}:{entry:Entry,me:Me,close:()=>void}){
  const t=useText()
  const d=entry.data
  const [,setParams]=useSearchParams()
  const history=useData<{id:string,status:string,version:string|number,windows:number,created:string}[]>('/datasets/'+entry.id+'/versions')
  const application=d.pipeline==='application'
  const latest=history.data?.[0]?.id===entry.id
  return <>
    <Values values={{Source:d.source,Version:d.version,Events:d.events,Windows:d.windows,'Window seconds':d.window_seconds,Duplicates:d.duplicates}}/>
    <h3>{t('Version history')}</h3><Alert text={history.error?.message}/>
    {history.isPending?<Skeleton rows={2}/>:<Table heads={['Version','Status','Windows','Created']}>{history.data?.map(v=><tr key={v.id}><td>
      <button className="text-button" disabled={v.id===entry.id} onClick={()=>setParams({inspect:v.id},{replace:true})}>{v.version}</button>
    </td><td><Badge value={v.status}/></td><td>{v.windows??'—'}</td><td>{time(v.created)}</td></tr>)}</Table>}
    {application&&writable(me)&&latest&&<details><summary>{t('Add dataset version')}</summary><Action label="Create next version" submit={async f=>{
      const next=await saveDataset(f,entry.app_id,entry.name,entry.id)
      setParams({inspect:next.id},{replace:true})
    }}><DatasetInput width={Number(d.window_seconds)}/></Action></details>}
    <h3>{t('Class distribution')}</h3><Values values={obj(d.classes)}/>
    <details><summary>{t('Dataset provenance and sample')}</summary><Json value={{protocol:d.protocol,sha256:d.sha256,cohorts:d.cohorts,preview:d.preview}}/></details>
    {me.role==='owner'&&application&&<div className="toolbar">
      <Action label={entry.status==='archived'?'Restore dataset version':'Archive dataset version'} submit={()=>
        api('/datasets/'+entry.id+(entry.status==='archived'?'/restore':'/archive'),'POST')}/>
      <Action label="Delete dataset" submit={async()=>{if(window.confirm(t('Permanently delete this dataset?'))){await api('/datasets/'+entry.id,'DELETE');close()}}}/>
    </div>}
  </>
}

function Details({r,kind,apps,me,close}:{r:Entry,kind:string,apps:App[],me:Me,close:()=>void}){
  const t=useText()

  const d=r.data
  const edit=writable(me)
  if(kind==='models')return <ModelDetails entry={r} me={me} appName={apps.find(a=>a.id===r.app_id)?.name}/>
  if(kind==='rules')return <><p className="case-context"><RuleSentence rule={d}/></p>{edit?<RuleForm item={r} apps={apps} done={close}/>:<Values values={{severity:pretty(d.severity),'Cooldown (minutes)':d.cooldown_minutes,enabled:t(d.enabled===false?'No':'Yes')}}/>}</>
  if(kind==='alerts')return <><div className="detail-summary"><Badge value={d.severity}/> <Badge value={r.status}/><span>{time(r.created)}</span></div>
    <p className="case-context">{str(d.explanation??d.recommendation)}</p><Values values={recorded({method:t(pretty(d.method)),'Risk score':d.risk,'Observed value':d.observed,threshold:d.threshold,feedback:d.feedback})}/>
    {Array.isArray(d.conditions)&&<><h3>{t('Rule conditions')}</h3><Conditions conditions={d.conditions}/></>}
    {Array.isArray(d.evidence)&&d.evidence.length>0&&<><h3>{t('Model observations')}</h3><p className="range-note">{t('The band is the usual range of this application, the mark is what the alert observed.')}</p><Measurements evidence={d.evidence}/></>}<h3>{t("Related events")}</h3>{Array.isArray(d.events)&&d.events.slice(0,8).map(id=><Evidence id={str(id)} key={str(id)}/>)}<Timeline data={d.timeline}/>
    {edit&&<section className="case-action"><h3>{t('Analyst review')}</h3><Action label={t("Save review")} submit={f=>api('/alerts/'+r.id,'PATCH',{status:f.get('status'),assignee:f.get('assignee'),feedback:f.get('feedback')||null,note:f.get('note')})}><label>{t("Status")}<Select name="status" values={['new','acknowledged','investigating','resolved','dismissed','reopened']} current={r.status}/></label><Assignee value={str(d.assignee)}/><label>{t("Feedback")}<Select name="feedback" values={['','confirmed suspicious','benign','false positive','needs investigation','insufficient evidence']}/></label><label>{t("Note")}<textarea name="note"/></label></Action></section>}</>
  if(kind==='incidents')return <>
    <div className="detail-summary"><Badge value={d.severity}/><Badge value={r.status}/><span>{time(r.created)}</span></div>
    {d.description!=null&&<p className="case-context">{str(d.description)}</p>}
    <Values values={{assignee:d.assignee_name??d.assignee,
      'Affected applications':Array.isArray(d.affected_applications)?d.affected_applications.map(id=>apps.find(app=>app.id===id)?.name).filter(Boolean).join(', '):'',
      'First observed':time(d.first_observed),'Last observed':time(d.last_observed)}}/>
    {d.resolution!=null&&<section className="case-resolution"><h3>{t('Resolution')}</h3><p>{str(d.resolution)}</p></section>}
    <CaseEvidence incident={r} me={me}/><Timeline data={d.timeline}/>
    {edit&&<Action label="Export incident PDF" submit={()=>download('/incidents/'+r.id+'/pdf?lang='+currentLanguage(),'sentinel-incident.pdf')}/>}
    {edit&&<section className="case-action"><h3>{t('Investigation update')}</h3><Action label="Record incident update" success="Incident updated" submit={f=>api('/incidents/'+r.id,'PATCH',Object.fromEntries(f))}>
      <label>{t('Status')}<Select name="status" values={[r.status,...(caseTransitions[r.status]||[])]} current={r.status}/></label>
      <Assignee value={str(d.assignee)}/><label>{t('Finding or resolution note')}<textarea name="note" required maxLength={1200}/></label>
    </Action></section>}
  </>
  if(kind==='datasets')return <DatasetDetails entry={r} me={me} close={close}/>
  if(kind==='reports')return <><p>{str(d.findings)}</p><Values values={Object.fromEntries(Object.entries(obj(d.metrics)).filter(([,v])=>typeof v==='number'))}/>{edit&&<div className="toolbar">{['pdf','csv'].map(fmt=><Action key={fmt} label={'Download '+fmt.toUpperCase()} submit={()=>download('/reports/'+r.id+'/'+fmt+'?lang='+currentLanguage(),'sentinel-report.'+fmt)}/>)}</div>}</>
  return <><Json value={d}/>{kind==='jobs'&&edit&&['queued','running'].includes(r.status)&&<Action label={t("Request cancellation")} submit={()=>api('/jobs/'+r.id+'/cancel','POST')}/>}
    {kind==='notifications'&&!me.demo&&r.status==='unread'&&<Action label={t("Mark as read")} submit={()=>api('/notifications/'+r.id+'/read','POST')}/>}
</>
}

function Score({value}:{value:unknown}){
  return <span className="share">{pct(value)}<i style={{width:100*Number(value??0)+'%'}}/></span>
}

function DatasetCards({datasets,apps,inspect}:{datasets:Entry[],apps:App[],inspect:(id:string)=>void}){
  const t=useText()
  return <ul className="dataset-cards">{datasets.map(entry=><li key={entry.id} className="dataset-card">
    <div className="dataset-card-top"><span className="dataset-icon"><Database size={18} aria-hidden="true"/></span><Badge value={entry.status}/></div>
    <h2>{entry.name}</h2>
    <p>{str(entry.data.source)||t(pretty(entry.data.pipeline))}</p>
    <Values values={{Version:entry.data.version,[entry.data.pipeline==='application'?'Windows':'Events']:entry.data.pipeline==='application'?entry.data.windows:entry.data.events}}/>
    <div className="dataset-card-bottom">
      <div><strong>{apps.find(app=>app.id===entry.app_id)?.name||t('Workspace')}</strong><time dateTime={entry.created}>{time(entry.created)}</time></div>
      <button className="btn" aria-label={t('inspect_record',{name:entry.name})} onClick={()=>inspect(entry.id)}>{t('Inspect')}</button>
    </div>
  </li>)}</ul>
}

export default function Records({page,apps,me}:{page:string,apps:App[],me:Me}){
  const t=useText()

  const kind=page==='comparison'?'models':page
  const [params,setParams]=useSearchParams()
  const id=params.get('inspect')||''
  const setId=(next:string)=>setParams(next?{inspect:next}:{},{replace:true})
  const [search,setSearch]=useState('')
  const create=params.get('create')==='1'&&writable(me)
  const setCreate=(next:boolean)=>setParams(next?{create:'1'}:{},{replace:true})
  const [pipeline,setPipeline]=useState('')
  const q=useData<Entry[]>('/records/'+kind+(['models','datasets'].includes(kind)?'?compact=true':''),['jobs','alerts','notifications'].includes(kind)?5000:false)
  const detailQuery=useData<Entry>('/records/'+kind+'/'+id,false,Boolean(id))
  const detail=detailQuery.data
  const [checked,setChecked]=useState<string[]>([])
  const [picked,setCompare]=useState<string[]>()
  const models=kind==='models'
  const raised=useData<Entry[]>('/records/alerts',false,page==='rules')
  const investigation=page==='alerts'||page==='incidents'
  const appearance=pageAppearance[page as keyof typeof pageAppearance]
  const label:Record<string,string>={datasets:'Add dataset',rules:'Create rule',incidents:'Create incident',reports:'Generate report'}
  const evaluated=page==='comparison'?(q.data||[]).filter(r=>!pipeline||r.data.pipeline===pipeline):[]
  const compare=picked??evaluated.slice(0,2).map(r=>r.id)
  const toggle=(id:string)=>setCompare(compare.includes(id)?compare.filter(other=>other!==id):[...compare,id].slice(-4))
  const data=q.data?.filter(r=>r.name.toLowerCase().includes(search.toLowerCase())&&(!pipeline||r.data.pipeline===pipeline))||[]
  return <><Head title={titles[page]} description={appearance?.description} icon={appearance?.icon}>{writable(me)&&label[page]&&<button className="btn primary" onClick={()=>setCreate(true)}>{t(label[page])}</button>}{models&&<Link className="btn" to="/console/studio">{t("ML Studio")}</Link>}</Head>
    {page==='alerts'&&q.data&&<AlertLanes alerts={q.data} apps={apps} inspect={setId}/>}
    <section className={'panel record-panel'+(['datasets','incidents'].includes(page)?' card-panel':'')}><div className="toolbar record-toolbar"><div className="filter-search"><Search size={15} aria-hidden="true"/><input aria-label={t("Search records")} placeholder={t('Search records')} value={search} onChange={e=>setSearch(e.target.value)}/></div>{models&&<select aria-label={t("Detection pipeline")} onChange={e=>setPipeline(e.target.value)}><option value="">{t("All pipelines")}</option><option value="application">{t("Application behavior")}</option><option value="network">{t("Network benchmark")}</option></select>}</div>
    {page==='alerts'&&writable(me)&&checked.length>0&&<Action label={t('acknowledge_count',{count:checked.length})} submit={async()=>{await api('/alerts/acknowledge','POST',{ids:checked});setChecked([])}}/>}
    {page==='comparison'&&<ModelField models={evaluated} apps={apps} selected={compare} toggle={toggle}/>}
    {page==='comparison'&&compare.length>0&&<ComparisonChart models={(q.data||[]).filter(r=>compare.includes(r.id))} apps={apps}/>}
    <Alert text={q.error?.message}/>{q.isPending?<Skeleton rows={5}/>:!data.length?<Empty/>:page==='datasets'?<DatasetCards datasets={data} apps={apps} inspect={setId}/>:page==='incidents'?<CaseFiles incidents={data} apps={apps} inspect={setId}/>:<Table heads={models?['Experiment','Pipeline','Status','F1','False-positive rate','Details']:investigation?['Name','Severity','Status','Application','Created','Details']:page==='rules'?['Name','Raises an alert when','Severity','Alerts','Application','Details']:['Name','Status','Application','Created','Details']}>{data.map(r=>{
      const m=obj(r.data.evaluation)
      return <tr key={r.id}><td><div className="record-title">{page==='alerts'&&writable(me)&&['new','reopened'].includes(r.status)&&<input type="checkbox" aria-label={t('select_record',{name:r.name})} checked={checked.includes(r.id)} onChange={e=>setChecked(e.target.checked?[...checked,r.id].slice(0,100):checked.filter(id=>id!==r.id))}/>}{page==='comparison'&&<input type="checkbox" aria-label={t('compare_record',{name:r.name})} checked={compare.includes(r.id)} disabled={!compare.includes(r.id)&&compare.length>=4} onChange={()=>toggle(r.id)}/>}<div><button className="text-button" onClick={()=>setId(r.id)}>{r.name}</button>{models&&<small>{apps.find(a=>a.id===r.app_id)?.name||str(r.data.dataset_name)}</small>}</div></div></td>{models?<><td><Badge value={r.data.pipeline}/></td><td><Badge value={r.status}/></td><td><Score value={m.binary_f1??m.f1_macro}/></td><td>{pct(m.false_positive_rate)}</td></>:page==='rules'?<><td><RuleSentence rule={r.data}/></td><td><Badge value={r.data.severity}/></td><td>{num(raised.data?.filter(alert=>alert.data.rule_id===r.id).length)}</td><td>{apps.find(a=>a.id===r.app_id)?.name||t('Workspace')}</td></>:<>{investigation&&<td><Badge value={r.data.severity||'unclassified'}/></td>}<td><Badge value={r.status}/></td><td>{apps.find(a=>a.id===r.app_id)?.name||t('Workspace')}</td><td>{time(r.created)}</td></>}
      <td><button className="btn" aria-label={t('inspect_record',{name:r.name})} onClick={()=>setId(r.id)}>{t("Inspect")}</button></td></tr>
    })}</Table>}</section>
    {create&&label[page]&&<Modal title={t(label[page])} close={()=>setCreate(false)}><Create page={page} apps={apps} done={()=>setCreate(false)}/></Modal>}
    {id&&!detail&&<Modal title={t("Record details")} close={()=>setId('')}><Alert text={detailQuery.error?.message}/>{detailQuery.isPending&&<p role="status">{t("Loading record…")}</p>}</Modal>}
    {detail&&<Modal key={detail.id} title={detail.name} close={()=>setId('')}><Details r={detail} kind={kind} apps={apps} me={me} close={()=>setId('')}/></Modal>}
  </>
}
