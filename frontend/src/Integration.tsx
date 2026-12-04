import {useState} from 'react'
import {Link} from 'react-router-dom'
import {Copy,Radio} from 'lucide-react'
import {useQueryClient} from '@tanstack/react-query'
import {useText} from './i18n'
import {Alert,Badge,Values,time,type App} from './ui'

export function IntegrationSummary({app}:{app:App}){
  const t=useText()
  return <section className="integration-summary">
    <div><h3>{t('Integration status')}</h3><Badge value={app.health}/></div>
    <Values values={{'Last received':time(app.last_seen),Events:app.count,'Key status':t(app.credential_active?'Active':'Disconnected')}}/>
    <div className="toolbar">
      <Link className="btn" to={'/console/events?app='+encodeURIComponent(app.id)}>{t('Open application events')}</Link>
      <Link className="btn" to="/docs">{t('Integration documentation')}</Link>
    </div>
  </section>
}

export function CredentialSetup({credential,appId}:{credential:string,appId:string}){
  const t=useText()
  const cache=useQueryClient()
  const [copied,setCopied]=useState(false)
  const [sending,setSending]=useState(false)
  const [eventId,setEventId]=useState('')
  const [sent,setSent]=useState(false)
  const [error,setError]=useState('')
  const endpoint=window.location.origin+'/api/v1/ingest/events'
  async function sendTestEvent(){
    setSending(true);setError('')
    const id=eventId||crypto.randomUUID()
    setEventId(id)
    try{
      const result=await fetch(endpoint,{
        method:'POST',credentials:'omit',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+credential},
        body:JSON.stringify({event_id:id,timestamp:new Date().toISOString(),event_type:'http',route:'/health',method:'GET',status:200,duration_ms:0}),
        signal:AbortSignal.timeout(5000),
      })
      if(!result.ok)throw new Error('The test event could not be delivered.')
      setSent(true)
      void cache.invalidateQueries()
    }catch(e){setError((e as Error).message)}finally{setSending(false)}
  }
  return <div className="integration-setup">
    <p>{t("Save this credential to your application's private configuration.")}</p>
    <output className="recovery-code">{credential}</output>
    <button type="button" className="btn" onClick={async()=>{
      try{await navigator.clipboard.writeText(credential);setCopied(true)}catch{setError('Copy the key from the credential field.')}
    }}><Copy size={15}/> {t(copied?'Copied':'Copy credential')}</button>
    <h3>{t('Ingestion endpoint')}</h3>
    <code className="integration-endpoint">{endpoint}</code>
    <p>{t('Send one benign health event to confirm that this key reaches the application workspace.')}</p>
    <button disabled={sending||sent} type="button" className="btn primary" onClick={()=>void sendTestEvent()}>
      <Radio size={16}/> {t(sending?'Sending test event…':'Send test event')}
    </button>
    {sent&&<p className="notice success" role="status">{t('Test event received')}</p>}
    <Alert text={error}/>
    <div className="toolbar"><Link to="/docs">{t('Integration documentation')}</Link> <Link to={'/console/events?app='+appId}>{t('Open application events')}</Link></div>
  </div>
}

