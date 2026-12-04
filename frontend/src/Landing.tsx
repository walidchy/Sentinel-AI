/// <reference types="vite/client" />
import { useEffect, useState } from "react"
import { Activity, AudioLines, Boxes, Braces, ChevronDown, CircleHelp, Code2, Database, FileSearch, Layers3, Menu, Moon, Pause, Play, ScanLine, Server, ShieldCheck, Sun, X } from "lucide-react"
import {currentLanguage,persistLanguage} from "./i18n"
import "./landing.css"

type Translate = (en:string,fr:string)=>string
import screenshot from "../../docs/screenshots/security-dashboard.png?url"

function Brand() {
  return <a href="/" className="sl-brand" aria-label="Sentinel AI"><img src="/sentinel.svg" alt="" width="28" height="31"/><span>Sentinel <b>AI</b></span></a>
}

function Engine({t}:{t:Translate}) {
  return <div className="sl-machine"><svg viewBox="0 0 540 380" role="img" aria-label={t("Application events passing through three signal processing layers","Événements traversant trois couches de traitement du signal")}>
    <defs>
      <pattern id="sl-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" stroke="var(--sl-line)" fill="none" strokeWidth=".7"/></pattern>
      <pattern id="sl-dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#68d7bb" opacity=".42"/></pattern>
      <linearGradient id="sl-surface" x2="1" y2="1"><stop stopColor="#215c4e"/><stop offset=".66" stopColor="#153930"/><stop offset="1" stopColor="#0c251f"/></linearGradient>
      <linearGradient id="sl-glass" x2="1" y2="1"><stop stopColor="#327763"/><stop offset="1" stopColor="#17382f"/></linearGradient>
    </defs>
    <rect width="540" height="380" fill="url(#sl-grid)"/>
    <path className="sl-data-trace" d="M0 233h57l72-41 134 72 133-73 46-37h98" fill="none" stroke="#7bdfbc" strokeWidth="2" strokeDasharray="5 17"/>
    <g fill="none" stroke="var(--sl-trace)" strokeWidth="1"><path d="M0 233h57l72-41m-129 67h78l74-43m-152 68h83l78-46M26 316h78l75-43m196-81 66-38h99m-192-16 64-37h128m-152 52 37-21h115m-179 133 57 33h122m-197-12 69 40h128m-289-18 65 38h144"/><path d="m39 157 72 41 45-26m231 19 54 31h99M189 0v37l49 28m68-65v36l-31 18" strokeDasharray="3 5"/></g>
    <g fill="var(--sl-trace)">{[[56,233],[78,259],[83,284],[104,316],[441,154],[412,101],[425,132],[418,298],[412,326],[316,346]].map(([x,y])=><circle key={x+"-"+y} cx={x} cy={y} r="2.6"/>)}</g>
    {[228,169,110].map((y,i)=><g key={y} transform={'translate(4 '+y+')'}>
      <path d="M116 20 263 96 403 20v10l-140 76-147-76Z" fill="#09251e" stroke="#367561"/>
      <path d="M116 20 257-60 403 20 263 96Z" fill={i===2?"url(#sl-glass)":"url(#sl-surface)"} stroke={i===2?"#84e8c5":"#56ae92"} strokeWidth="1.35"/>
      <path d="M129 20 257-51 389 20 263 87Z" fill="url(#sl-dots)" stroke="#417e69" strokeWidth=".8"/>
      <path className="sl-signal" d="m125 31 26 14m3 2 6 3m216-22 12-7" stroke="#9bf3c9" strokeWidth="2"/>
      {i===2 && <g transform="matrix(1.1,.57,-1.02,.57,257,-39)"><rect x="16" y="16" width="84" height="84" rx="6" fill="#0b2c24" stroke="#5eab8f" strokeWidth="2"/><rect x="22" y="22" width="72" height="72" rx="4" fill="#12392d" stroke="#366e5b"/><image href="/sentinel.svg" x="37" y="30" width="42" height="49"/>{[34,45,56,67,78].map(n=><path key={n} d={'M'+n+' 16V8M'+n+' 100v8M16 '+n+'H8m92 0h8'} stroke="#75bd9f" strokeWidth="2"/>)}</g>}
    </g>)}
    <g fill="var(--sl-figure)" fontFamily="Consolas,monospace" fontSize="12" letterSpacing="1"><path d="M310 85l33-21h60m-82 217 33 20h62" stroke="var(--sl-trace)" fill="none"/><circle cx="310" cy="85" r="2" fill="#69dab5"/><text x="351" y="56">{t("EVENT IN","ENTRÉE")}</text><circle cx="321" cy="281" r="2" fill="#69dab5"/><text x="363" y="319">{t("EVIDENCE","INDICES")}</text></g>
  </svg></div>
}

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
  const points=history.slice().reverse().map((n,i)=>i*(336/27)+','+(82-Math.sqrt(eventAt(n).ms/425)*70)).join(' ')
  return <section id="monitor" className="sl-monitor sl-width" aria-labelledby="sl-monitor-title">
    <div className="sl-terminal-head"><div className="sl-terminal-title"><AudioLines size={21}/><h2 id="sl-monitor-title">{t("Signal monitor","Moniteur de signaux")}</h2></div><div className="sl-actions"><span className="sl-mono">{t("Synthetic demo","Données synthétiques")}</span><button aria-label={running?t("Pause stream","Suspendre le flux"):t("Resume stream","Reprendre le flux")} onClick={()=>setRunning(!running)}>{running?<Pause size={16}/>:<Play size={16}/>}</button></div></div>
    <div className="sl-terminal-body"><div className="sl-chart"><div className="sl-chart-heading"><span>{t("Request duration","Durée des requêtes")}</span><span className="sl-mono">ms</span></div><div className="sl-stats"><strong>{median}<small> ms</small></strong><span>{t("median","médiane")}</span></div>
      <svg className="sl-wave" viewBox="0 0 336 88" preserveAspectRatio="none" role="img" aria-label={t("Duration of the last 28 synthetic requests","Durée des 28 dernières requêtes synthétiques")}><defs><linearGradient id="sl-area" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#44d5a8" stopOpacity=".3"/><stop offset="1" stopColor="#44d5a8" stopOpacity="0"/></linearGradient></defs>{[20,48,76].map(y=><path key={y} d={'M0 '+y+'h336'} stroke="var(--sl-line)" strokeDasharray="3 5"/>)}<polygon points={'0,88 '+points+' 336,88'} fill="url(#sl-area)"/><polyline points={points} fill="none" stroke="var(--sl-accent)" strokeWidth="2.3" strokeLinejoin="round"/></svg><div className="sl-chart-foot"><span>{t("28 events","28 événements")}</span><span>{errors} {t("4xx/5xx responses","réponses 4xx/5xx")}</span></div></div>
      <div className="sl-stream"><div className="sl-stream-top"><span className="sl-stream-title"><i className={running?'on':''}/>{t("Event stream","Flux d’événements")}</span><div className="sl-select"><select aria-label={t("Filter sample events","Filtrer les événements")} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{t("All statuses","Tous les statuts")}</option><option value="errors">4xx / 5xx</option></select><ChevronDown size={12}/></div></div>
      {rows.map(n=>{const e=eventAt(n);return <button className="sl-event" key={n} aria-pressed={n===selected} onClick={()=>{setSelected(n);setRunning(false)}}><time>{timestamp(n)}</time><span className="sl-verb">{e.method}</span><code>{e.route}</code><span className={'sl-http '+(e.code>=500?'error':e.code>=400?'warn':'ok')}>{e.code}</span></button>})}
      {active && <div className="sl-event-detail" role="status"><span>{active.service} · {active.ms} ms · HTTP {active.code}</span><button aria-label={t("Close event details","Fermer les détails")} onClick={()=>setSelected(null)}><X size={14}/></button></div>}
    </div></div>
  </section>
}

export default function Landing() {
  const [fr,setFr]=useState(()=>currentLanguage()==="fr")
  const [light,setLight]=useState(()=>localStorage.getItem("sentinel-public-theme")==="light")
  const [menu,setMenu]=useState(false)
  const t:Translate=(en,french)=>fr?french:en
  function toggleTheme(){setLight(!light);localStorage.setItem("sentinel-public-theme",light?"dark":"light")}
  function toggleLanguage(){setFr(!fr);persistLanguage(fr?"en":"fr")}
  const sections=[
    {icon:Boxes,title:t("Connect an application","Connecter une application"),text:t("Give each integration a scoped credential and send structured HTTP, authentication, or application events.","Attribuez un identifiant à chaque intégration pour envoyer des événements HTTP, applicatifs ou d’authentification.")},
    {icon:ScanLine,title:t("Examine the signal","Examiner le signal"),text:t("Compare activity windows with historical patterns. Follow matched rules and model scores back to their supporting observations.","Comparez les fenêtres d’activité à l’historique et examinez les observations associées aux règles et aux scores des modèles.")},
    {icon:FileSearch,title:t("Build the case","Documenter le dossier"),text:t("Review related alerts, collect investigation notes, and record a conclusion that your team can revisit.","Rassemblez les alertes et les notes d’investigation, puis consignez une conclusion consultable par votre équipe.")}
  ]
  const faq=[
    [t("What does an anomaly score tell me?","Que représente un score d’anomalie ?"),t("A score describes how unusual an activity window looks to a particular model. Analysts use the surrounding events and the application’s operating context to decide whether it deserves investigation.","Le score décrit le caractère inhabituel d’une fenêtre d’activité pour un modèle donné. Le contexte applicatif et les événements associés aident à évaluer le besoin d’investigation.")],
    [t("What should my application send?","Quelles données envoyer ?"),t("Send structured fields such as a route template, status code, duration, and authentication outcome. Exclude passwords, cookies, authorization headers, query strings, and request bodies.","Envoyez le modèle de route, le statut HTTP, la durée et le résultat d’authentification. Excluez les mots de passe, cookies, en-têtes d’autorisation, paramètres et corps des requêtes.")],
    [t("Where does training run?","Où s’effectue l’entraînement ?"),t("Models run on the host CPU. Training uses bounded datasets and can run on a local workstation without a GPU or paid inference service.","Les modèles utilisent le processeur de la machine. L’entraînement traite des jeux de données bornés et peut fonctionner localement sans GPU ni service d’inférence payant.")],
  ]
  return <div className={'sl-home'+(light?' sl-light':'')} lang={fr?'fr':'en'}>
    <a className="sl-skip" href="#sl-content">{t("Skip to content","Aller au contenu")}</a>
    <header className="sl-nav"><div className="sl-width sl-nav-inner"><Brand/><nav aria-label={t("Main navigation","Navigation principale")} className={menu?"sl-links visible":"sl-links"} onClick={()=>setMenu(false)}><a href="#monitor">{t("Product","Produit")}</a><a href="#sl-integrations">{t("Integrations","Intégrations")}</a><a href="/docs">Documentation</a></nav><div className="sl-nav-actions"><button className="sl-language" aria-label={t("Afficher en français","Read in English")} onClick={toggleLanguage}>{fr?'EN':'FR'}</button><button className="sl-icon-btn" onClick={toggleTheme} aria-label={light?t("Use dark mode","Activer le thème sombre"):t("Use light mode","Activer le thème clair")}>{light?<Moon size={17}/>:<Sun size={17}/>}</button><a className="sl-signin" href="/login">{t("Sign in","Connexion")}</a><button className="sl-menu-btn" aria-label={t("Toggle navigation","Ouvrir le menu")} aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button></div></div></header>
    <main id="sl-content"><section className="sl-hero sl-width"><div className="sl-hero-copy"><div className="sl-kicker"><span/><p>{t("Application security monitoring","Supervision de sécurité applicative")}</p></div><h1>{t("Monitor application","Surveillez la sécurité")} <em>{t("security.","de vos applications.")}</em></h1><p className="sl-intro">{t("Follow application events from first signal to investigation. Explainable machine learning puts unusual activity in context.","Suivez les événements applicatifs du premier signal à l’investigation. Des modèles explicables replacent l’activité inhabituelle dans son contexte.")}</p><div className="sl-cta"><a className="sl-btn primary" href="/register">{t("Create workspace","Créer un espace")}</a><a className="sl-btn secondary" href="/demo"><Play size={15}/>{t("Explore demo","Explorer la démo")}</a></div></div><div><Engine t={t}/><ol className="sl-pipeline" aria-label={t('Event processing stages','Étapes de traitement des événements')}>
      <li><Activity size={16}/>{t('Receive events','Recevoir les événements')}</li>
      <li><ScanLine size={16}/>{t('Evaluate activity','Évaluer l’activité')}</li>
      <li><FileSearch size={16}/>{t('Inspect evidence','Examiner les preuves')}</li>
    </ol></div></section>
      <Monitor t={t}/>
      <section className="sl-section sl-width" id="sl-workflow"><p className="sl-section-label"><Layers3 size={16}/>{t("Detection workflow","Processus de détection")}</p><h2>{t("From event to evidence.","De l’événement à la preuve.")}</h2><div className="sl-workflow">{sections.map(s=><article key={s.title}><s.icon size={25} strokeWidth={1.5}/><h3>{s.title}</h3><p>{s.text}</p></article>)}</div></section>
      <section className="sl-integrations" id="sl-integrations"><div className="sl-width sl-integration-inner"><div><p className="sl-section-label"><Code2 size={16}/>{t("Application integrations","Intégrations applicatives")}</p><h2>{t("Bring your own stack.","Connectez vos outils.")}</h2><p>{t("Use the structured ingestion API with application-level credentials.","Utilisez l’API d’ingestion structurée avec des identifiants propres à chaque application.")}</p><a href="/docs">{t("Read integration docs","Lire la documentation")}</a></div><div className="sl-frameworks">{[{Icon:Braces,name:"Laravel",tag:"PHP"},{Icon:Server,name:"Express",tag:"Node.js"},{Icon:Activity,name:"FastAPI",tag:"Python"},{Icon:Database,name:"HTTP API",tag:"JSON"}].map(({Icon,name,tag})=><div key={name}><Icon size={20}/><strong>{name}</strong><span>{tag}</span></div>)}</div></div></section>
      {screenshot && <section className="sl-section sl-width"><p className="sl-section-label"><ShieldCheck size={16}/>{t("Demo workspace","Espace de démonstration")}</p><h2>{t("Inside the security console.","La console de sécurité.")}</h2><figure className="sl-screenshot"><img loading="lazy" src={screenshot} alt={t("Security dashboard showing stored synthetic application data","Tableau de bord affichant les données applicatives synthétiques stockées")}/><figcaption>{t("Actual dashboard with synthetic events.","Tableau de bord réel avec événements synthétiques.")}</figcaption></figure></section>}
      <section className="sl-faq sl-width"><div><p className="sl-section-label"><CircleHelp size={16}/>Questions</p><h2>{t("Before you connect.","Avant de connecter.")}</h2></div><div>{faq.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={18}/></summary><p>{a}</p></details>)}</div></section>
    </main><footer><div className="sl-width sl-footer"><Brand/><a href="/docs">Documentation</a><a href="/login">{t("Sign in","Connexion")}</a></div></footer>
  </div>
}
