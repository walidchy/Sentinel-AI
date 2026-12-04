import {useState} from 'react'
import {BarChart,Bar,LineChart,Line,ResponsiveContainer,XAxis,YAxis,Tooltip,CartesianGrid} from 'recharts'
import {Link} from 'react-router-dom'
import {api,useData} from './api'
import {Action,Badge,Empty,Head,Json,Table,Values,num,obj,pct,pretty,str,writable,type Entry,type Me} from './ui'

export function Studio({me}:{me:Me}){
  const ds=useData<Entry[]>('/records/datasets')
  const jobs=useData<Entry[]>('/records/jobs',2000)
  const fields=useData<{features:string[]}>('/features')
  const [algorithm,set]=useState('isolation_forest')
  const algorithms=['isolation_forest','statistical','logistic_regression','decision_tree','random_forest','extra_trees','validated_hybrid','dbscan']
  return <><Head title="ML Studio" description="Train and evaluate models on versioned application event windows."><Link className="btn" to="/console/comparison">Compare results</Link></Head><div className="grid-two"><section className="panel">
    <h2>Experiment setup</h2>{writable(me)?<Action label="Start training" submit={async f=>{
      const params:Record<string,number>={}
      for(const k of ['n_estimators','contamination','max_depth','C','eps','false_positive_budget'])if(f.get(k))params[k]=Number(f.get(k))
      return api('/training','POST',{dataset:f.get('dataset'),algorithm,features:f.getAll('features').length?f.getAll('features'):null,params,test_fraction:Number(f.get('test_fraction')),seed:Number(f.get('seed'))})
    }}>
    <label>Dataset<select name="dataset" required><option value="">Select a dataset</option>{ds.data?.filter(x=>x.data.pipeline==='application').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>Algorithm<select value={algorithm} onChange={e=>set(e.target.value)}>{algorithms.map(x=><option key={x} value={x}>{pretty(x)}</option>)}</select></label>
    {['isolation_forest','random_forest','extra_trees','validated_hybrid'].includes(algorithm)&&<label>Estimators<input type="number" name="n_estimators" min={8} max={256} defaultValue={80}/></label>}
    {algorithm==='isolation_forest'&&<label>Contamination<input name="contamination" type="number" min={.001} max={.5} step={.001} defaultValue={.03}/></label>}
    {['random_forest','extra_trees','decision_tree'].includes(algorithm)&&<label>Max depth<input name="max_depth" type="number" min={1} max={24} defaultValue={8}/></label>}
    {algorithm==='logistic_regression'&&<label>Regularization C<input name="C" type="number" min={.001} max={100} step="any" defaultValue={1}/></label>}
    {algorithm==='validated_hybrid'&&<label>Validation false-positive budget<input name="false_positive_budget" type="number" min={.001} max={.25} step={.001} defaultValue={.05}/></label>}
    {algorithm==='dbscan' &&<label>Neighborhood radius<input name="eps" type="number" min={.01} max={5} step="any" defaultValue={.8}/></label>}
    <label>Test fraction<input name="test_fraction" type="number" min={.1} max={.45} step={.01} defaultValue={.25}/></label><label>Random seed<input name="seed" type="number" min={0} max={2147483647} defaultValue={42}/></label>
    <label>Feature subset<select name="features" multiple>{fields.data?.features.map(x=><option key={x} value={x}>{pretty(x)}</option>)}</select></label>
    </Action>:<><p>View the saved experiments and actual metrics for the demonstration workspace.</p><Link className="btn primary" to="/console/models">Inspect trained models</Link></>}</section>
    <section className="panel"><h2>Training jobs</h2>{jobs.data?.length?jobs.data.map(j=><p className="signal" key={j.id}><span>{j.name}<small>{str(j.data.stage)}</small></span><Badge value={j.status}/></p>):<Empty text="No active training jobs."/>}<Link to="/console/jobs">View job history</Link></section></div></>
}
export function Features(){
  const ds=useData<Entry[]>('/records/datasets')
  const [selected,set]=useState('')
  const list=ds.data?.filter(x=>x.data.pipeline==='application')||[]
  const [feature,setFeature]=useState('request_count')
  const current=list.find(x=>x.id===selected)||list[0]
  return <><Head title="Feature explorer" description="Distributions computed from application windows."/><section className="panel">
    {current?<><label>Dataset <select value={current.id} onChange={e=>set(e.target.value)}>{list.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    {Array.isArray(obj(current.data.histograms)[feature])&&<><label>Distribution<select value={feature} onChange={e=>setFeature(e.target.value)}>{Object.keys(obj(current.data.histograms)).map(k=><option key={k} value={k}>{pretty(k)}</option>)}</select></label><ResponsiveContainer width="100%" height={190}><BarChart data={obj(current.data.histograms)[feature] as object[]}><XAxis dataKey="low" tickFormatter={num}/><YAxis/><Tooltip/><Bar name="Windows" dataKey="count" fill="#138c87"/></BarChart></ResponsiveContainer></>}
    <h3>Class distribution</h3><Values values={obj(current.data.classes)}/>
    <details><summary>Feature correlations</summary><Table heads={['Feature pair','Pearson r']}>{Object.entries(obj(current.data.correlations)).map(([pair,r])=><tr key={pair}><td>{pretty(pair.replace(' ? ',' × '))}</td><td>{num(r)}</td></tr>)}</Table></details>
    <Table heads={['Feature' ,'Minimum','Mean','Maximum','Missing']}>{Object.entries(obj(current.data.summary)).map(([k,v])=><tr key={k}><td>{pretty(k)}</td>{['min','mean','max','missing'].map(f=><td key={f}>{num(obj(v)[f])}</td>)}</tr>)}</Table></>:<Empty text="Import an application dataset to inspect its features."/>}
  </section></>
}
function Curve({title,data,x,y}:{title:string,data:unknown,x:string,y:string}){
  if(!Array.isArray(data)||!data.length)return null
  return <figure className="metric-curve"><figcaption>{title}</figcaption><ResponsiveContainer width="100%" height={170}><LineChart data={data} margin={{left:0,right:22,top:8}}><CartesianGrid strokeDasharray="3 4" opacity={.25}/><XAxis type="number" dataKey={x} domain={[0,1]} tickFormatter={pct} stroke="var(--cc-muted)"/><YAxis width={65} domain={[0,1]} tickFormatter={pct} stroke="var(--cc-muted)"/><Tooltip formatter={pct}/><Line name={pretty(y)} dataKey={y} stroke="#19a39b" strokeWidth={2.5} dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></figure>
}
export function ModelDetails({entry,me,appName}:{entry:Entry,me:Me,appName?:string}){
  const d=entry.data
  const m=obj(d.evaluation)
  const matrix=Array.isArray(m.confusion_matrix)?m.confusion_matrix:Array.isArray(m.binary_confusion_matrix)?m.binary_confusion_matrix:[]
  const labels=Array.isArray(m.classes)&&m.classes.length===matrix.length?m.classes.map(str):['Normal','Unusual']
  const importance=Object.entries(obj(m.global_feature_importance)).sort(([,a],[,b])=>Number(b)-Number(a)).slice(0,12)
  return <><p><Badge value={d.pipeline}/> <Badge value={entry.status}/> {appName&&<strong>{appName} · </strong>}{str(d.dataset_name)}</p>
    <Values values={{accuracy:pct(m.accuracy??m.binary_accuracy),precision:pct(m.precision_macro??m.binary_precision),recall:pct(m.recall_macro??m.binary_recall),F1:pct(m.f1_macro??m.binary_f1),'False-positive rate':pct(m.false_positive_rate),'False-negative rate':pct(m.false_negative_rate),'Training seconds':m.training_seconds,'Inference ms per record':m.inference_ms_per_flow??m.inference_ms_per_window,'Artifact bytes':d.artifact_bytes,'RSS after (MiB)':typeof m.rss_after_bytes==='number'?m.rss_after_bytes/1048576:undefined}}/>
    <p>{str(m.evaluation_method)}</p>{m.evaluation_split!=null&&<Badge value={m.evaluation_split}/>}
    {matrix.length>0&&<><h3>Confusion matrix</h3><Table heads={['Actual / predicted',...labels]}>{matrix.map((row,i)=><tr key={i}><th scope="row">{labels[i]}</th>{(row as unknown[]).map((v,j)=><td key={j}>{num(v)}</td>)}</tr>)}</Table></>}
    <Curve title="Precision by recall" data={m.pr_curve} x="recall" y="precision"/>
    <Curve title="Detection rate by false-positive rate" data={m.roc_curve} x="fpr" y="tpr"/>
    {Array.isArray(m.threshold_analysis)&&<details><summary>Threshold sensitivity on evaluation data</summary><Table heads={['Threshold','Precision','Recall','False-positive rate']}>{m.threshold_analysis.map((point,i)=>{const v=obj(point);return <tr key={i}><td>{num(v.threshold)}</td><td>{pct(v.precision)}</td><td>{pct(v.recall)}</td><td>{pct(v.false_positive_rate)}</td></tr>})}</Table></details>}
    {importance.length>0&&<><h3>Global feature importance</h3><Values values={Object.fromEntries(importance)}/></>}
    {Array.isArray(m.false_positive_examples)&&<><h3>False-positive examples</h3>{m.false_positive_examples.length?<Json value={m.false_positive_examples}/>:<p>No false positives in the evaluated subset.</p>}</>}
    {Array.isArray(m.false_negative_examples)&&<details><summary>False-negative examples ({m.false_negative_examples.length})</summary><Json value={m.false_negative_examples}/></details>}
    {d.pipeline==='application'&&<><h3>Live model monitoring</h3>{d.monitoring?<><Values values={{'Distinct recent windows':obj(d.monitoring).sample_windows,'Measurements outside training interval':pct(obj(d.monitoring).mean_outside_training_interval),'Recent flag rate':pct(obj(d.monitoring).flag_rate),'Reference flag rate':pct(obj(d.monitoring).evaluation_flag_rate)}}/><p>{(obj(d.monitoring).warnings as string[]||[]).join(' · ')||'Drift checks require 30 distinct windows. No warning recorded.'}</p></>:<p>Awaiting inference on this version.</p>}</>}
    <h3>Evaluation and configuration</h3><Json value={{hyperparameters:m.hyperparameters,baseline:m.baseline,deterministic_rules:m.deterministic_rules,score_distribution:m.score_distribution,legitimate_spikes:m.legitimate_spikes,selection:d.validation_selection}}/>
    {me.role==='owner'&&d.pipeline==='application'&&m.deployable===true&&entry.status!=='active'&&<Action label={entry.status==='archived'?'Roll back to version':'Activate model'} submit={async()=>{if(window.confirm('Approve this version for application inference?'))await api('/models/'+entry.id+'/activate','POST')}}/>}
  </>
}
