/// <reference types="vite/client" />
import { useEffect, useState } from "react"
import { ArrowRight, AudioLines, ChevronDown, Menu, Moon, Pause, Play, Sun, X } from "lucide-react"
import {currentLanguage,persistLanguage} from "./i18n"
import CodeTabs from "./CodeTabs"
import {Measurements} from "./Ranges"
import Watch from "./Watch"
import week from "./sample-week.json"
import "./landing.css"
import consoleImage from "../../docs/screenshots/security-dashboard.png?url"
import alertImage from "../../docs/screenshots/explainable-ai.png?url"
import comparisonImage from "../../docs/screenshots/model-comparison.png?url"

type Translate = (en:string,fr:string)=>string

export function Brand() {
  return <a href="/" className="sl-brand" aria-label="Sentinel AI"><img src="/sentinel.svg" alt="" width="28" height="31"/><span>Sentinel <b>AI</b></span></a>
}

// One stored week of the demo workspace, folded onto a single clock.
const hours=week.events.map((count,hour)=>({time:"2026-01-01T"+String(hour).padStart(2,"0"),count,failed:week.failed[hour]}))
const flagged=week.alerts.map((alert,i)=>({id:String(i),name:alert.name,severity:alert.severity,observed:"2026-01-01T"+alert.time+":00Z"}))

const fixture = [
  {route:"/v1/projects", method:"GET", code:200, service:"LifeOS", ms:44},
  {route:"/v1/session", method:"POST", code:401, service:"LifeOS", ms:17},
  {route:"/v1/inventory", method:"GET", code:200, service:"AutoSphere", ms:68},
  {route:"/v1/articles", method:"GET", code:200, service:"Portfolio", ms:32},
  {route:"/v1/session", method:"POST", code:200, service:"LifeOS", ms:51},
  {route:"/v1/vehicles", method:"GET", code:503, service:"AutoSphere", ms:425},
  {route:"/v1/notes", method:"POST", code:201, service:"LifeOS", ms:88},
  {route:"/v1/projects", method:"GET", code:200, service:"Portfolio", ms:36},
]
function eventAt(n:number) {return fixture[(n*13+Math.floor(n/5))%fixture.length]}
function timestamp(n:number) {return new Date(Date.UTC(2026,0,1,14,22,n*2)).toISOString().slice(11,19)}

function Monitor({t}:{t:Translate}) {
  const [cursor,setCursor]=useState(27)
  const [running,setRunning]=useState(()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  const [filter,setFilter]=useState("all")
  const [selected,setSelected]=useState<number|null>(null)
  useEffect(()=>{
    if(!running) return
    const timer=window.setInterval(()=>setCursor(n=>n+1),2400)
    return ()=>window.clearInterval(timer)
  },[running])
  const history=Array.from({length:28},(_,i)=>cursor-i)
  const rows=history.filter(n=>filter==="all"||eventAt(n).code>=400).slice(0,4)
  const errors=history.filter(n=>eventAt(n).code>=400).length
  const sorted=history.map(n=>eventAt(n).ms).sort((a,b)=>a-b)
  const median=(sorted[13]+sorted[14])/2
  const active=selected===null?null:eventAt(selected)
  return <section id="monitor" className="sl-monitor sl-width" aria-labelledby="sl-monitor-title">
    <div className="sl-terminal-head"><div className="sl-terminal-title"><AudioLines size={21} aria-hidden="true"/><h2 id="sl-monitor-title">{t("Signal monitor","Moniteur de signaux")}</h2></div><div className="sl-actions"><span className="sl-mono">{t("Synthetic demo","Données synthétiques")}</span><button aria-label={running?t("Pause stream","Suspendre le flux"):t("Resume stream","Reprendre le flux")} onClick={()=>setRunning(!running)}>{running?<Pause size={16}/>:<Play size={16}/>}</button></div></div>
    <div className="sl-terminal-body"><div className="sl-chart"><div className="sl-chart-heading"><span>{t("Request duration","Durée des requêtes")}</span><span className="sl-mono">ms</span></div><div className="sl-stats"><strong>{median}<small> ms</small></strong><span>{t("median","médiane")}</span></div>
      <div className="sl-bars" role="img" aria-label={t("Duration of the last 28 synthetic requests","Durée des 28 dernières requêtes synthétiques")}>{history.slice().reverse().map(n=>{const e=eventAt(n);return <i key={n} className={e.code>=500?"error":e.code>=400?"warn":undefined} style={{height:12+88*Math.sqrt(e.ms/425)+"%"}}/>})}</div>
      <div className="sl-chart-foot"><span>{t("28 events","28 événements")}</span><span>{errors} {t("4xx/5xx responses","réponses 4xx/5xx")}</span></div></div>
      <div className="sl-stream"><div className="sl-stream-top"><span className="sl-stream-title"><i className={running?'on':''}/>{t("Event stream","Flux d’événements")}</span><div className="sl-select"><select aria-label={t("Filter sample events","Filtrer les événements")} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{t("All statuses","Tous les statuts")}</option><option value="errors">4xx / 5xx</option></select><ChevronDown size={12}/></div></div>
      {rows.map(n=>{const e=eventAt(n);return <button className="sl-event" key={n} aria-pressed={n===selected} onClick={()=>{setSelected(n);setRunning(false)}}><time>{timestamp(n)}</time><span className="sl-verb">{e.method}</span><code>{e.route}</code><span className={'sl-http '+(e.code>=500?'error':e.code>=400?'warn':'ok')}>{e.code}</span></button>})}
      {active && <div className="sl-event-detail" role="status"><span>{active.service} · {active.ms} ms · HTTP {active.code}</span><button aria-label={t("Close event details","Fermer les détails")} onClick={()=>setSelected(null)}><X size={14}/></button></div>}
    </div></div>
  </section>
}

// The measurements of one stored alert in the demo workspace.
const evidence=[
  {feature:"failed_auth_count",observed:12,expected_median:0,p05:0,p95:2},
  {feature:"failed_request_ratio",observed:.3636,expected_median:0,p05:0,p95:.1},
  {feature:"max_route_share",observed:.7879,expected_median:.2778,p05:.1935,p95:.4444},
]
function Trail({t}:{t:Translate}) {
  const steps=[t("Open","Ouvert"),t("Triaged","Trié"),t("Investigating","En cours"),t("Contained","Contenu"),t("Resolved","Résolu")]
  return <section className="sl-section sl-width" id="sl-workflow">
    <h2>{t("From event to evidence.","De l’événement à la preuve.")}</h2>
    <p className="sl-lead">{t("One alert of the demo workspace, followed from the request that started it to the case that closes it.","Une alerte de l’espace de démonstration, de la requête qui la déclenche au dossier qui la clôt.")}</p>
    <ol className="sl-trail">
      <li><time>17:27:04</time><h3>{t("A sign-in fails","Une connexion échoue")}</h3><p>{t("The application sends a structured event. No password, cookie or request body leaves it.","L’application envoie un événement structuré. Aucun mot de passe, cookie ni corps de requête n’en sort.")}</p>
        <pre className="sl-payload"><code>{'POST /auth/login\nstatus       '}<b>401</b>{'\nauth_result  '}<b>failure</b></code></pre></li>
      <li><time>17:25 – 17:30</time><h3>{t("Its five minutes are measured","Ses cinq minutes sont mesurées")}</h3><p>{t("The window is compared with the usual range of the same application.","La fenêtre est comparée à la plage habituelle de la même application.")}</p>
        <Measurements evidence={evidence}/></li>
      <li><time>{t("Risk 75","Risque 75")}</time><h3>{t("The alert explains itself","L’alerte s’explique")}</h3><p>{t("Analysts see which rule or model raised it, how far each value lies outside the usual range and the events behind it.","L’analyste voit la règle ou le modèle en cause, l’écart de chaque valeur et les événements associés.")}</p>
        <p className="sl-alert"><b>{t("Unusual application behavior","Comportement applicatif inhabituel")}</b><span>{t("High","Élevée")}</span></p></li>
      <li><time>{t("Case file","Dossier")}</time><h3>{t("The conclusion stays on record","La conclusion reste consignée")}</h3><p>{t("Notes, assignments and preserved events stay with the incident, also after old telemetry is deleted.","Notes, affectations et événements préservés restent avec l’incident, même après la suppression de l’ancienne télémétrie.")}</p>
        <ol className="sl-steps">{steps.map((step,i)=><li key={step} className={i<3?"done":undefined}>{step}</li>)}</ol></li>
    </ol>
  </section>
}

const results=[
  {name:"LifeOS Sandbox",kind:"app",recall:73.9,alarms:4.34},
  {name:"AutoSphere Sandbox",kind:"app",recall:75,alarms:4.24},
  {name:"Portfolio Sandbox",kind:"app",recall:70.6,alarms:5.75},
  {name:"UNSW-NB15",kind:"network",recall:96.6,alarms:18.25},
]
function Results({t,fr}:{t:Translate,fr:boolean}) {
  const percent=(value:number)=>value.toLocaleString(fr?"fr":"en",{maximumFractionDigits:1})+(fr?" %":"%")
  return <section className="sl-results"><div className="sl-width">
    <h2>{t("Measured, mistakes included.","Mesuré, erreurs comprises.")}</h2>
    <p className="sl-lead">{t("Finding attacks is half of a result. Every model also shows how often it raises an alarm for normal activity.","Trouver les attaques n’est que la moitié du résultat. Chaque modèle montre aussi ses alarmes sur une activité normale.")}</p>
    <div className="sl-table" tabIndex={0} role="region" aria-label={t("Evaluation results","Résultats d’évaluation")}><table><thead><tr><th scope="col">{t("Held-out data","Données d’évaluation")}</th><th scope="col">{t("Suspicious activity found","Activité suspecte trouvée")}</th><th scope="col">{t("False alarms","Fausses alarmes")}</th></tr></thead>
      <tbody>{results.map(row=><tr key={row.name}><th scope="row">{row.name}<small>{row.kind==="app"?t("Synthetic application windows","Fenêtres applicatives synthétiques"):t("Public network research data","Données publiques de recherche réseau")}</small></th>
        <td><span className="sl-meter"><b>{percent(row.recall)}</b><i style={{width:row.recall+"%"}}/></span></td><td><span className="sl-meter alarms"><b>{percent(row.alarms)}</b><i style={{width:row.alarms+"%"}}/></span></td></tr>)}</tbody></table></div>
    <p className="sl-limits">{t("How Sentinel AI performs on real production traffic has not been measured. The report lists every confusion matrix, including a transfer study with a 99.8% F1 score that still flagged 454 of 468 normal flows.","Les performances sur un trafic de production réel n’ont pas été mesurées. Le rapport détaille chaque matrice de confusion, y compris une étude de transfert au F1 de 99,8 % qui signalait tout de même 454 flux normaux sur 468.")} <a href="https://github.com/walidchy/Sentinel-AI/blob/main/docs/FINAL_REPORT.md">{t("Read the evaluation report","Lire le rapport d’évaluation")}</a></p>
  </div></section>
}

function Screens({t}:{t:Translate}) {
  const views=[
    {image:consoleImage,name:t("Overview","Vue d’ensemble"),text:t("When events arrive, when they fail and which alerts they raise.","Quand les événements arrivent, quand ils échouent et quelles alertes ils déclenchent.")},
    {image:alertImage,name:t("Alert evidence","Preuves d’une alerte"),text:t("Each measurement against the usual range of the application.","Chaque mesure face à la plage habituelle de l’application.")},
    {image:comparisonImage,name:t("Model comparison","Comparaison de modèles"),text:t("Every experiment by its F1 score and its false alarms.","Chaque expérience selon son F1 et ses fausses alarmes.")},
  ]
  const [active,setActive]=useState(0)
  return <section className="sl-section sl-width"><h2>{t("Inside the console.","Dans la console.")}</h2>
    <div className="sl-screens"><div className="sl-screen-list">{views.map((view,i)=><button key={view.name} type="button" aria-pressed={i===active} onClick={()=>setActive(i)}><b>{view.name}</b><span>{view.text}</span></button>)}</div>
      <figure><img key={active} loading="lazy" decoding="async" width="1440" height="960" src={views[active].image} alt={views[active].name+". "+views[active].text}/><figcaption>{t("Actual console with the synthetic demo workspace.","Console réelle avec l’espace de démonstration synthétique.")}</figcaption></figure></div>
  </section>
}

export default function Landing() {
  const [fr,setFr]=useState(()=>currentLanguage()==="fr")
  const [light,setLight]=useState(()=>localStorage.getItem("sentinel-public-theme")==="light")
  const [menu,setMenu]=useState(false)
  const t:Translate=(en,french)=>fr?french:en
  function toggleTheme(){setLight(!light);localStorage.setItem("sentinel-public-theme",light?"dark":"light");document.documentElement.dataset.theme=light?"dark":"light"}
  function toggleLanguage(){setFr(!fr);persistLanguage(fr?"en":"fr")}
  const faq=[
    [t("What does an anomaly score tell me?","Que représente un score d’anomalie ?"),t("A score describes how unusual an activity window looks to a particular model. Analysts use the surrounding events and the application’s operating context to decide whether it deserves investigation.","Le score décrit le caractère inhabituel d’une fenêtre d’activité pour un modèle donné. Le contexte applicatif et les événements associés aident à évaluer le besoin d’investigation.")],
    [t("What should my application send?","Quelles données envoyer ?"),t("Send structured fields such as a route template, status code, duration, and authentication outcome. Exclude passwords, cookies, authorization headers, query strings, and request bodies.","Envoyez le modèle de route, le statut HTTP, la durée et le résultat d’authentification. Excluez les mots de passe, cookies, en-têtes d’autorisation, paramètres et corps des requêtes.")],
    [t("Where does training run?","Où s’effectue l’entraînement ?"),t("Models run on the host CPU. Training uses bounded datasets and can run on a local workstation without a GPU or paid inference service.","Les modèles utilisent le processeur de la machine. L’entraînement traite des jeux de données bornés et peut fonctionner localement sans GPU ni service d’inférence payant.")],
  ]
  return <div className={'sl-home'+(light?' sl-light':'')} lang={fr?'fr':'en'}>
    <a className="sl-skip" href="#sl-content">{t("Skip to content","Aller au contenu")}</a>
    <header className="sl-nav"><div className="sl-width sl-nav-inner"><Brand/><nav aria-label={t("Main navigation","Navigation principale")} className={menu?"sl-links visible":"sl-links"} onClick={()=>setMenu(false)}><a href="#monitor">{t("Product","Produit")}</a><a href="#sl-integrations">{t("Integrations","Intégrations")}</a><a href="/docs">Documentation</a></nav><div className="sl-nav-actions"><button className="sl-language" aria-label={t("Afficher en français","Read in English")} onClick={toggleLanguage}>{fr?'EN':'FR'}</button><button className="sl-icon-btn" onClick={toggleTheme} aria-label={light?t("Use dark mode","Activer le thème sombre"):t("Use light mode","Activer le thème clair")}>{light?<Moon size={17}/>:<Sun size={17}/>}</button><a className="sl-signin" href="/login">{t("Sign in","Connexion")}</a><button className="sl-menu-btn" aria-label={t("Toggle navigation","Ouvrir le menu")} aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X size={22}/>:<Menu size={22}/>}</button></div></div></header>
    <main id="sl-content">
      <section className="sl-hero"><div className="sl-width sl-hero-inner"><div className="sl-hero-copy">
        <h1>{t("Application security,","La sécurité de vos applications,")} <em>{t("hour by hour.","heure par heure.")}</em></h1>
        <p className="sl-intro">{t("Sentinel AI reads the events of your applications, shows when they fail and explains every alert with the measurements behind it.","Sentinel AI lit les événements de vos applications, montre quand elles échouent et explique chaque alerte par les mesures qui la fondent.")}</p>
        <div className="sl-cta"><a className="sl-btn primary" href="/demo">{t("Explore demo","Explorer la démo")}<ArrowRight size={16} aria-hidden="true"/></a><a className="sl-btn secondary" href="/register">{t("Create workspace","Créer un espace")}</a></div>
      </div><div className="sl-watch"><Watch hours={hours} flagged={flagged} caption={t("7 days","7 jours")}/><p>{t("A stored week of the synthetic demo. Move over an hour to read it.","Une semaine enregistrée de la démo synthétique. Survolez une heure pour la lire.")}</p></div></div></section>
      <Monitor t={t}/>
      <Trail t={t}/>
      <Results t={t} fr={fr}/>
      <section className="sl-section sl-width sl-integration-inner" id="sl-integrations"><div><h2>{t("Send an event from any stack.","Envoyez un événement depuis toute application.")}</h2><p className="sl-lead">{t("Each application gets its own key, which you can rotate or revoke. Repeated deliveries of the same event count once.","Chaque application reçoit sa propre clé, remplaçable ou révocable. Un même événement livré plusieurs fois compte une seule fois.")}</p><a className="sl-more" href="/docs">{t("Read integration docs","Lire la documentation")}<ArrowRight size={15} aria-hidden="true"/></a></div><CodeTabs/></section>
      <Screens t={t}/>
      <section className="sl-faq sl-width"><h2>{t("Before you connect.","Avant de connecter.")}</h2><div>{faq.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={18}/></summary><p>{a}</p></details>)}</div></section>
      <section className="sl-close"><div className="sl-width"><h2>{t("See the demo workspace.","Découvrez l’espace de démonstration.")}</h2><p>{t("51,000 synthetic events, three applications and 22 evaluated models. No account needed.","51 000 événements synthétiques, trois applications et 22 modèles évalués. Sans compte.")}</p><a className="sl-btn primary" href="/demo">{t("Open the console","Ouvrir la console")}<ArrowRight size={16} aria-hidden="true"/></a></div></section>
    </main><footer><div className="sl-width sl-footer"><Brand/><a href="/docs">Documentation</a><a href="https://github.com/walidchy/Sentinel-AI">GitHub</a><a href="/login">{t("Sign in","Connexion")}</a></div></footer>
  </div>
}
