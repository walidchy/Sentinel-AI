import {ArrowRight} from 'lucide-react'
import CodeTabs from './CodeTabs'
import {Brand} from './Landing'
import {useText} from './i18n'
import './landing.css'
import './docs.css'

const fields:[string,string,string][]=[
  ['event_id','1–100 characters','Stable across retries, so a repeated delivery counts once.'],
  ['timestamp','ISO 8601 with a time zone','When the application decided the response.'],
  ['event_type','http, authentication, authorization, error, input_warning','What kind of operation the event describes.'],
  ['route','up to 512 characters','A route template such as /orders/{id}, without the query string.'],
  ['method','GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS','Defaults to GET.'],
  ['status','100–599','The response status. Defaults to 200.'],
  ['duration_ms','0–600,000','Response time in milliseconds.'],
  ['auth_result','success, failure, none','The outcome of a sign-in. Defaults to none.'],
  ['source_id','up to 128 characters','A pseudonym for the origin. Sentinel stores a keyed hash of it.'],
]
const answers:[string,string][]=[
  ['200','The batch was read. The response counts accepted events and duplicates.'],
  ['401','The key is missing, revoked or belongs to an archived application.'],
  ['413','The body is larger than the ingestion limit.'],
  ['422','A field is missing or out of range. The response names it.'],
  ['429','More than 120 requests a minute for this application. Retry later.'],
]

export default function Docs(){
  const t=useText()
  const light=localStorage.getItem('sentinel-public-theme')==='light'
  return <div className={'sl-home docs'+(light?' sl-light':'')}>
    <header className="sl-nav"><div className="sl-width sl-nav-inner"><Brand/><nav className="docs-nav"><a href="/demo">{t('Explore demo')}</a><a href="/api/v1/docs">{t('Open API reference')}</a></nav></div></header>
    <main className="sl-width">
      <h1>{t('Integration documentation')}</h1>
      <p className="sl-lead">{t('Send structured events to Sentinel AI from any application that can make an HTTP request.')}</p>
      <ol className="docs-steps">
        <li><h2>{t('Get a key')}</h2><p>{t('Create a workspace and register your application. Its key is shown once, so save it in the private configuration of that application.')}</p><a className="sl-more" href="/register">{t('Create workspace')}<ArrowRight size={15} aria-hidden="true"/></a></li>
        <li><h2>{t('Send an event')}</h2><p>{t('Post one event, or up to 200 in an events array. Send it from a queue, after your application has answered the visitor.')}</p><CodeTabs/></li>
        <li><h2>{t('Check that it arrived')}</h2><p>{t('The event explorer shows it within seconds. The registration dialog can also send a harmless test event for you.')}</p></li>
      </ol>
      <section><h2>{t('Event fields')}</h2><div className="docs-table" tabIndex={0} role="region" aria-label={t('Event fields')}><table><thead><tr><th scope="col">{t('Field')}</th><th scope="col">{t('Accepted values')}</th><th scope="col">{t('Meaning')}</th></tr></thead>
        <tbody>{fields.map(([name,values,meaning])=><tr key={name}><th scope="row"><code>{name}</code></th><td>{t(values)}</td><td>{t(meaning)}</td></tr>)}</tbody></table></div></section>
      <section><h2>{t('Leave these out')}</h2><p className="sl-lead">{t('Passwords, cookies, authorization headers, query strings, request bodies and customer identifiers never belong in telemetry.')}</p></section>
      <section><h2>{t('Responses')}</h2><dl className="docs-answers">{answers.map(([status,meaning])=><div key={status}><dt className={'sl-http '+(status==='200'?'ok':'warn')}>{status}</dt><dd>{t(meaning)}</dd></div>)}</dl></section>
    </main>
    <footer><div className="sl-width sl-footer"><Brand/><a href="https://github.com/walidchy/Sentinel-AI/blob/main/docs/INTEGRATION.md">{t('Full examples on GitHub')}</a></div></footer>
  </div>
}
