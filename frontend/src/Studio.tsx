import {useText} from './i18n'
import {useState} from 'react'
import {BarChart,Bar,LineChart,Line,ResponsiveContainer,XAxis,YAxis,Tooltip,CartesianGrid} from 'recharts'
import {Link} from 'react-router-dom'
import {Activity, FlaskConical, ListTodo, SlidersHorizontal} from 'lucide-react'
import {api,useData} from './api'
import {Action,Badge,Empty,Head,Json,Skeleton,Table,Values,chartTooltip,num,obj,pct,pretty,str,writable,type Entry,type Me} from './ui'

export function Studio({me}:{me:Me}){
  const t=useText()

  const ds=useData<Entry[]>('/records/datasets?compact=true')
  const jobs=useData<Entry[]>('/records/jobs',2000)
  const fields=useData<{features:string[]}>('/features')
  const running=jobs.data?.find(j=>j.status==='running'||j.status==='queued'||j.status==='cancel requested')
  const [algorithm,set]=useState('isolation_forest')
  const algorithms=['isolation_forest','statistical','logistic_regression','decision_tree','random_forest','extra_trees','validated_hybrid','dbscan']
  return <><Head title="ML Studio" icon={FlaskConical} description="Train and evaluate models on versioned application event windows."><Link className="btn" to="/console/comparison">{t("Compare results")}</Link></Head><div className="grid-two studio-grid"><section className="panel experiment-panel">
    <h2 className="icon-heading"><FlaskConical size={18} aria-hidden="true"/>{t("Experiment setup")}</h2>{writable(me)?<Action label={t("Start training")} submit={async f=>{
      const params:Record<string,number>={}
      for(const k of ['n_estimators','contamination','max_depth','C','eps','false_positive_budget'])if(f.get(k))params[k]=Number(f.get(k))
      return api('/training','POST',{dataset:f.get('dataset'),algorithm,features:f.getAll('features').length?f.getAll('features'):null,params,test_fraction:Number(f.get('test_fraction')),seed:Number(f.get('seed'))})
    }}>
    <label>{t("Dataset")}<select name="dataset" required><option value="">{t("Select a dataset")}</option>{ds.data?.filter(x=>x.data.pipeline==='application'&&x.status==='ready').map(x=><option key={x.id} value={x.id}>{x.name}{x.data.version!=null?' · v'+str(x.data.version):''}</option>)}</select></label>
    <label>{t("Algorithm")}<select value={algorithm} onChange={e=>set(e.target.value)}>{algorithms.map(x=><option key={x} value={x}>{t(pretty(x))}</option>)}</select></label>
    {['isolation_forest','random_forest','extra_trees','validated_hybrid'].includes(algorithm)&&<label>{t("Estimators")}<input type="number" name="n_estimators" min={8} max={256} defaultValue={80}/></label>}
    {algorithm==='isolation_forest'&&<label>{t("Contamination")}<input name="contamination" type="number" min={.001} max={.5} step={.001} defaultValue={.03}/></label>}
    {['random_forest','extra_trees','decision_tree'].includes(algorithm)&&<label>{t("Max depth")}<input name="max_depth" type="number" min={1} max={24} defaultValue={8}/></label>}
    {algorithm==='logistic_regression'&&<label>{t("Regularization C")}<input name="C" type="number" min={.001} max={100} step="any" defaultValue={1}/></label>}
    {algorithm==='validated_hybrid'&&<label>{t("Validation false-positive budget")}<input name="false_positive_budget" type="number" min={.001} max={.25} step={.001} defaultValue={.05}/></label>}
    {algorithm==='dbscan' &&<label>{t("Neighborhood radius")}<input name="eps" type="number" min={.01} max={5} step="any" defaultValue={.8}/></label>}
    <label>{t("Test fraction")}<input name="test_fraction" type="number" min={.1} max={.45} step={.01} defaultValue={.25}/></label><label>{t("Random seed")}<input name="seed" type="number" min={0} max={2147483647} defaultValue={42}/></label>
    <label>{t("Feature subset")}<select name="features" multiple>{fields.data?.features.map(x=><option key={x} value={x}>{t(pretty(x))}</option>)}</select></label>
    </Action>:<><p>{t("View the saved experiments and actual metrics for the demonstration workspace.")}</p><div className="toolbar"><Link className="btn primary" to="/console/models">{t("Inspect trained models")}</Link><Link className="btn" to="/console/datasets">{t("Datasets")}</Link></div></>}</section>
    <section className="panel"><h2 className="icon-heading"><ListTodo size={18} aria-hidden="true"/>{t("Training jobs")}</h2>{running&&<ol className="training-stages" aria-label={t("Training stages")}>{['Queued','Fitting and evaluating','Saving signed model'].map((label,i)=>{
      const current=running.status==='queued'?0:running.data.stage==='Saving signed model'?2:1
      return <li key={label} aria-current={current===i?'step':undefined} className={i<current?'stage-done':current===i?'stage-current':''}>{t(label)}</li>
    })}</ol>}{jobs.data?.length?jobs.data.map(j=><p className="signal" key={j.id}><span>{j.name}<small>{t(str(j.data.stage))}</small></span><Badge value={j.status}/></p>):<Empty text={t("No active training jobs.")}/>}<Link to="/console/jobs">{t("View job history")}</Link></section></div><ModelHealth/></>
}
function ModelHealth(){
  const t=useText()
  const q=useData<{application:string,model_id:string,model:string,monitoring:Record<string,unknown>,predictions:number,last_inference_ms?:number}[]>('/model-health',15000)
  return <section className="panel studio-health"><h2 className="icon-heading"><Activity size={18} aria-hidden="true"/>{t('Active model health')}</h2>
    <p>{t('Drift checks compare recent windows with the model’s training reference. Warnings begin after 30 distinct windows.')}</p>
    {q.isPending?<Skeleton/>:q.data?.length?<Table heads={['Application','Active model','Observed windows','Recent flag rate','Last inference (ms)','State']}>
      {q.data.map(row=>{
        const m=row.monitoring
        const warnings=Array.isArray(m.warnings)?m.warnings:[]
        return <tr key={row.model_id}><td>{row.application}</td>
          <td><Link to={'/console/models?inspect='+row.model_id}>{row.model}</Link></td>
          <td>{num(m.sample_windows??0)}</td><td>{pct(m.flag_rate)}</td><td>{num(row.last_inference_ms)}</td>
          <td>{warnings.length?<span className="badge tone-medium">{warnings.map(w=>t(str(w))).join(' · ')}</span>:<Badge value={Number(m.sample_windows)>=30?'Stable':'Collecting observations'}/>}</td>
        </tr>
      })}</Table>:<Empty text="No models are enabled for this workspace."/>}
  </section>
}
export function Features(){
  const t=useText()

  const ds=useData<Entry[]>('/records/datasets')
  const [selected,set]=useState('')
  const list=ds.data?.filter(x=>x.data.pipeline==='application')||[]
  const [feature,setFeature]=useState('request_count')
  const current=list.find(x=>x.id===selected)||list[0]
  const histograms=obj(current?.data.histograms)
  const histogram=histograms[feature]
  return <><Head title="Feature explorer" icon={SlidersHorizontal} description="Distributions computed from application windows."/><section className="panel">
    {current?<><div className="toolbar feature-controls"><label>{t("Dataset")}<select value={current.id} onChange={e=>set(e.target.value)}>{list.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    {Array.isArray(histogram)&&<label>{t("Distribution")}<select value={feature} onChange={e=>setFeature(e.target.value)}>{Object.keys(histograms).map(k=><option key={k} value={k}>{t(pretty(k))}</option>)}</select></label>}</div>
    {Array.isArray(histogram)&&<figure className="metric-curve"><figcaption>{t(pretty(feature))}</figcaption><ResponsiveContainer width="100%" height={190} minWidth={0}>
      <BarChart data={histogram} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--cc-border)" strokeDasharray="3 4"/>
        <XAxis dataKey="low" tickFormatter={num} minTickGap={20} stroke="var(--cc-muted)"/><YAxis width={44} stroke="var(--cc-muted)"/>
        <Tooltip contentStyle={chartTooltip} itemStyle={{color:'var(--cc-fg)'}} cursor={{fill:'var(--cc-card)'}}/>
        <Bar name={t('Windows')} dataKey="count" fill="var(--cc-accent)" radius={[4,4,0,0]} isAnimationActive={false}/>
      </BarChart>
    </ResponsiveContainer></figure>}
    <h3>{t("Class distribution")}</h3><ul className="class-distribution">{Object.entries(obj(current.data.classes)).map(([label,count])=><li key={label}>
      <span>{t(pretty(label))}</span><strong>{num(count)}</strong>
      <meter min={0} max={Math.max(1,Number(current.data.windows))} value={Number(count)} aria-label={t(pretty(label))}/>
    </li>)}</ul>
    <details><summary>{t("Feature correlations")}</summary><Table heads={['Feature pair','Pearson r']}>{Object.entries(obj(current.data.correlations)).map(([pair,r])=><tr key={pair}><td>{pretty(pair.replace(' ? ',' × '))}</td><td>{num(r)}</td></tr>)}</Table></details>
    <Table heads={['Feature','Data type','Minimum','Mean','Maximum','Missing']}>{Object.entries(obj(current.data.summary)).map(([k,v])=><tr key={k}><td>{t(pretty(k))}</td><td>{t(pretty(obj(v).type||'number'))}</td>{['min','mean','max','missing'].map(f=><td key={f}>{num(obj(v)[f])}</td>)}</tr>)}</Table></>:<Empty text={t("Import an application dataset to inspect its features.")}/>}
  </section></>
}
function Curve({title,data,x,y}:{title:string,data:unknown,x:string,y:string}){
  if(!Array.isArray(data)||!data.length)return null
  return <figure className="metric-curve"><figcaption>{title}</figcaption><ResponsiveContainer width="100%" height={185} minWidth={0}><LineChart data={data} margin={{left:0,right:18,top:8}} accessibilityLayer><CartesianGrid stroke="var(--cc-border)" strokeDasharray="3 4"/><XAxis type="number" dataKey={x} domain={[0,1]} tickFormatter={pct} stroke="var(--cc-muted)" minTickGap={26}/><YAxis width={57} domain={[0,1]} tickFormatter={pct} stroke="var(--cc-muted)"/><Tooltip formatter={pct} contentStyle={chartTooltip} itemStyle={{color:'var(--cc-fg)'}}/><Line name={pretty(y)} dataKey={y} stroke="var(--cc-accent)" strokeWidth={2.5} dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></figure>
}
export function ModelDetails({entry,me,appName}:{entry:Entry,me:Me,appName?:string}){
  const t=useText()

  const d=entry.data
  const m=obj(d.evaluation)
  const matrix=Array.isArray(m.confusion_matrix)?m.confusion_matrix:Array.isArray(m.binary_confusion_matrix)?m.binary_confusion_matrix:[]
  const labels=Array.isArray(m.classes)&&m.classes.length===matrix.length?m.classes.map(str):['Normal','Unusual']
  const importance=Object.entries(obj(m.global_feature_importance)).sort(([,a],[,b])=>Number(b)-Number(a)).slice(0,12)
  return <><div className="detail-summary"><Badge value={d.pipeline}/> <Badge value={entry.status}/>{appName&&<strong>{appName} · </strong>}{str(d.dataset_name)}</div>
    <Values values={{accuracy:pct(m.accuracy??m.binary_accuracy),precision:pct(m.precision_macro??m.binary_precision),recall:pct(m.recall_macro??m.binary_recall),F1:pct(m.f1_macro??m.binary_f1),'False-positive rate':pct(m.false_positive_rate),'False-negative rate':pct(m.false_negative_rate),'Training seconds':m.training_seconds,'Inference ms per record':m.inference_ms_per_flow??m.inference_ms_per_window,'Artifact bytes':d.artifact_bytes,'RSS after (MiB)':typeof m.rss_after_bytes==='number'?m.rss_after_bytes/1048576:undefined}}/>
    <p>{str(m.evaluation_method)}</p>{m.evaluation_split!=null&&<Badge value={m.evaluation_split}/>}
    {matrix.length>0&&<><h3>{t("Confusion matrix")}</h3><Table className="confusion-matrix" heads={['Actual / predicted',...labels]}>{matrix.map((row,i)=><tr key={i}><th scope="row">{t(pretty(labels[i]))}</th>{(row as unknown[]).map((v,j)=><td key={j} className={Number(v)>0?i===j?'matrix-correct':'matrix-error':'matrix-zero'}>{num(v)}</td>)}</tr>)}</Table></>}
    <Curve title={t("Precision by recall")} data={m.pr_curve} x="recall" y="precision"/>
    <Curve title={t("Detection rate by false-positive rate")} data={m.roc_curve} x="fpr" y="tpr"/>
    {Array.isArray(m.threshold_analysis)&&<details><summary>{t("Threshold sensitivity on evaluation data")}</summary><Table heads={['Threshold','Precision','Recall','False-positive rate']}>{m.threshold_analysis.map((point,i)=>{const v=obj(point);return <tr key={i}><td>{num(v.threshold)}</td><td>{pct(v.precision)}</td><td>{pct(v.recall)}</td><td>{pct(v.false_positive_rate)}</td></tr>})}</Table></details>}
    {importance.length>0&&<><h3>{t("Global feature importance")}</h3><Values values={Object.fromEntries(importance)}/></>}
    {Array.isArray(m.false_positive_examples)&&<><h3>{t("False-positive examples")}</h3>{m.false_positive_examples.length?<Json value={m.false_positive_examples}/>:<p>{t("No false positives in the evaluated subset.")}</p>}</>}
    {Array.isArray(m.false_negative_examples)&&<details><summary>{t("False-negative examples")} ({m.false_negative_examples.length})</summary><Json value={m.false_negative_examples}/></details>}
    {d.same_window_comparison!=null&&<MatchedComparison data={obj(d.same_window_comparison)}/>}
    {d.pipeline==='application'&&<><h3>{t("Live model monitoring")}</h3>{d.monitoring?<><Values values={{'Distinct recent windows':obj(d.monitoring).sample_windows,'Measurements outside training interval':pct(obj(d.monitoring).mean_outside_training_interval),'Recent flag rate':pct(obj(d.monitoring).flag_rate),'Reference flag rate':pct(obj(d.monitoring).evaluation_flag_rate)}}/><Values values={Object.fromEntries(Object.entries(obj(obj(d.monitoring).feature_shift_rates)).map(([feature,rate])=>[pretty(feature),pct(rate)]))}/><p>{(obj(d.monitoring).warnings as string[]||[]).map(t1=>t(t1)).join(' · ')||t('Drift checks require 30 distinct windows. No warning recorded.')}</p></>:<p>{t("Awaiting inference on this version.")}</p>}</>}
    <h3>{t("Evaluation and configuration")}</h3><Json value={{hyperparameters:m.hyperparameters,baseline:m.baseline,deterministic_rules:m.deterministic_rules,score_distribution:m.score_distribution,legitimate_spikes:m.legitimate_spikes,selection:d.validation_selection}}/>
    {d.approved_at!=null&&<p>{t("Approved")+" "}{new Date(str(d.approved_at)).toLocaleString()}</p>}
    {me.role==='owner'&&d.pipeline==='application'&&m.deployable===true&&entry.status!=='active'&&
      <section className="case-action"><h3>{t('Deployment status')} <Badge value={entry.status}/></h3><Action label={entry.status==='evaluated'?'Approve model':entry.status==='archived'?'Roll back to version':'Activate model'} submit={async()=>{
        const action=entry.status==='evaluated'?'approve':'activate'
        await api('/models/'+entry.id+'/'+action,'POST')
      }}/></section>}

  </>
}


function MatchedComparison({data}:{data:Record<string,unknown>}){
  const t=useText()

  const metrics=[['Precision','binary_precision'],['Recall','binary_recall'],['F1','binary_f1'],
    ['False-positive rate','false_positive_rate'],['False-negative rate','false_negative_rate']]
  const rows=[obj(data.previous),obj(data.selected)]
  return <><h3>{t("Comparison on identical synthetic windows")}</h3><Table heads={['Metric',...rows.map(r=>pretty(r.algorithm))]}>
    {metrics.map(([label,key])=><tr key={key}><th scope="row">{label}</th>{rows.map((r,i)=><td key={i}>{pct(r[key])}</td>)}</tr>)}
    <tr><th scope="row">{t("Median inference (ms/window)")}</th>{rows.map((r,i)=><td key={i}>{num(r.inference_p50_ms)}</td>)}</tr>
    <tr><th scope="row">{t("Benign spikes flagged")}</th>{rows.map((r,i)=><td key={i}>{str(obj(r.legitimate_spikes).flagged)} / {str(obj(r.legitimate_spikes).windows)}</td>)}</tr>
  </Table></>
}


const comparisonMetrics={binary_precision:'Precision',binary_recall:'Recall',binary_f1:'F1',
  false_positive_rate:'False-positive rate',false_negative_rate:'False-negative rate',
  pr_auc_average_precision:'Average precision'}
export function ComparisonChart({models,apps}:{models:Entry[],apps:{id:string,name:string}[]}){
  const t=useText()

  const [metric,setMetric]=useState<keyof typeof comparisonMetrics>('binary_f1')
  const datasets=useData<Entry[]>('/records/datasets?compact=true')
  const data=models.map((model,index)=>({
    slot:String(index+1),
    name:model.name,
    value:obj(model.data.evaluation)[metric],
    dataset:str(obj(model.data.evaluation).evaluation_split??model.data.dataset_name),
    application:apps.find(a=>a.id===model.app_id)?.name,
  }))
  return <figure className="metric-curve comparison-chart"><figcaption>{t("Compare selected experiments")}</figcaption>
    <label>{t("Metric")}<select value={metric} onChange={e=>setMetric(e.target.value as keyof typeof comparisonMetrics)}>{Object.entries(comparisonMetrics).map(([id,label])=><option value={id} key={id}>{t(label)}</option>)}</select></label>
    <ResponsiveContainer width="100%" height={195} minWidth={0}><BarChart data={data} margin={{top:12,right:18,left:0,bottom:4}} accessibilityLayer>
      <CartesianGrid vertical={false} stroke="var(--cc-border)" strokeDasharray="3 4"/><XAxis dataKey="slot" stroke="var(--cc-muted)"/><YAxis width={56} domain={[0,1]} tickFormatter={pct} stroke="var(--cc-muted)"/>
      <Tooltip formatter={pct} labelFormatter={slot=>data.find(r=>r.slot===slot)?.name||slot} contentStyle={chartTooltip} itemStyle={{color:'var(--cc-fg)'}} cursor={{fill:'var(--cc-card)'}}/><Bar dataKey="value" name={t(comparisonMetrics[metric])} fill="var(--cc-accent)" maxBarSize={76} radius={[4,4,0,0]} isAnimationActive={false}/>
    </BarChart></ResponsiveContainer>
    <ol className="comparison-legend">{data.map(r=><li key={r.slot}><b>{r.name}</b><small>{[r.application,r.dataset,pct(r.value)].filter(Boolean).join(' · ')}</small></li>)}</ol>
    <details><summary>{t('Selected model configurations')}</summary>
      <Table heads={['Configuration',...data.map(r=>r.slot+' · '+r.name)]}>
        {Object.entries({
          Algorithm:(m:Entry)=>pretty(m.data.algorithm),
          'Dataset version':(m:Entry)=>str(datasets.data?.find(d=>d.id===m.data.dataset_id)?.data.version)||'—',
          'Features':(m:Entry)=>{const features=obj(m.data.evaluation).features;return Array.isArray(features)?features.map(pretty).join(', '):str(obj(m.data.evaluation).feature_recipe)},
          'Hyperparameters':(m:Entry)=><Json value={obj(m.data.evaluation).hyperparameters}/>,
          'Training seconds':(m:Entry)=>num(obj(m.data.evaluation).training_seconds),
          'Inference ms per record':(m:Entry)=>num(obj(m.data.evaluation).inference_ms_per_window??obj(m.data.evaluation).inference_ms_per_flow),
          'Artifact bytes':(m:Entry)=>num(m.data.artifact_bytes),
          'Training date':(m:Entry)=>new Date(m.created).toLocaleString(),
          'Evaluation method':(m:Entry)=>str(obj(m.data.evaluation).evaluation_method),
          'Deployment status':(m:Entry)=><Badge value={m.status}/>,
        }).map(([name,value])=><tr key={name}><th scope="row">{t(name)}</th>{models.map(m=><td key={m.id}>{value(m)}</td>)}</tr>)}
      </Table>
    </details>
  </figure>
}
