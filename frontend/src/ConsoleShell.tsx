import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import * as Dialog from "@radix-ui/react-dialog"
import { Activity, Bell, BookOpenCheck, Boxes, ChevronRight, Command, Cpu, Database, FileText, Fingerprint, FlaskConical, FolderOpen, GitCompareArrows, LayoutDashboard, ListFilter, ListTodo, LogOut, Menu, Moon, Network, PanelLeftClose, Search, Settings2, ShieldAlert, SlidersHorizontal, Sun, X, type LucideIcon } from "lucide-react"
import {currentLanguage,persistLanguage} from "./i18n"
import {useData} from "./api"
import "./console.css"

type Session = {name:string,workspace:string,role:string,demo:boolean}
type Item = [slug:string,en:string,fr:string,icon:LucideIcon]
const groups: {en:string, fr:string,items:Item[]}[] = [
  {en:"Workspace",fr:"Espace",items:[["overview","Overview","Vue d’ensemble",LayoutDashboard],["applications","Applications","Applications",Boxes],["events","Event explorer","Événements",Activity]]},
  {en:"Security",fr:"Sécurité",items:[["alerts","Alerts","Alertes",ShieldAlert],["incidents","Incidents","Incidents",FolderOpen],["rules","Detection rules","Règles de détection",ListFilter],["sources","Source activity","Activité des sources",Fingerprint]]},
  {en:"Machine learning",fr:"Apprentissage",items:[["datasets","Datasets","Jeux de données",Database],["features","Feature explorer","Variables",SlidersHorizontal],["studio","ML Studio","Studio ML",FlaskConical],["comparison","Model comparison","Comparaison",GitCompareArrows],["models","Model registry","Registre des modèles",Cpu]]},
  {en:"Operations",fr:"Opérations",items:[["reports","Reports","Rapports",FileText],["notifications","Notifications","Notifications",Bell],["jobs","Background jobs","Traitements",ListTodo],["audit","Audit log","Journal d’audit",BookOpenCheck],["settings","Settings","Paramètres",Settings2]]}
]

export default function ConsoleShell({me,children,onLogout}:{me:Session,children:ReactNode,onLogout:()=>void}) {
  const [fr,setFrench]=useState(()=>currentLanguage()==="fr")
  const [light,setLight]=useState(()=>localStorage.getItem("sentinel-public-theme")==="light")
  const [mobile,setMobile]=useState(false)
  const [collapsed,setCollapsed]=useState(false)
  const [search,setSearch]=useState(false)
  const [term,setTerm]=useState("")
  const [query,setQuery]=useState("")
  const [choice,setChoice]=useState(0)
  const mobileButton=useRef<HTMLButtonElement>(null)
  const menuClose=useRef<HTMLButtonElement>(null)
  const searchButton=useRef<HTMLButtonElement>(null)
  const main=useRef<HTMLElement>(null)
  const menuReturn=useRef<"trigger"|"main"|null>(null)
  const results=useRef<HTMLDivElement>(null)
  const path=useLocation().pathname
  const navigate=useNavigate()
  const t=(en:string,french:string)=>fr?french:en
  const allowed=(slug:string)=>slug!=="audit"||me.demo||["owner","admin"].includes(me.role)
  const pages=groups.flatMap(group=>group.items).filter(([slug])=>allowed(slug))
  const current=pages.find(([slug])=>path.split("/")[2]===slug)??pages[0]
  const recordMatches=useData<{id:string,title:string,page:string}[]>('/search?q='+encodeURIComponent(query),false,search&&query.length>=2)
  const options=pages.filter(([slug,en,french])=>[slug,en,french].some(s=>s.toLowerCase().includes(term.trim().toLowerCase())))
    .map(([slug,en,french,Icon])=>({id:slug,path:slug,title:fr?french:en,Icon,section:''}))
  if(query===term.trim()&&query.length>=2) for(const result of recordMatches.data||[]){
    const page=pages.find(([slug])=>slug===result.page)
    if(page)options.push({id:result.id,path:result.page+'?inspect='+encodeURIComponent(result.id),title:result.title,Icon:page[3],section:fr?page[2]:page[1]})
  }
  useEffect(()=>{
    const timer=window.setTimeout(()=>setQuery(term.trim()),240)
    return ()=>window.clearTimeout(timer)
  },[term])
  const quickActions=[
    !me.demo&&['owner','analyst'].includes(me.role)?{id:'create-incident',path:'incidents?create=1',title:t('Create incident','Créer un incident'),Icon:FolderOpen,section:''}:null,
    !me.demo&&['owner','developer'].includes(me.role)?{id:'register-application',path:'applications?create=1',title:t('Register application','Enregistrer une application'),Icon:Boxes,section:''}:null,
    {id:'appearance',path:'@appearance',title:light?t('Use dark theme','Thème sombre'):t('Use light theme','Thème clair'),Icon:light?Moon:Sun,section:''},
  ].filter(action=>action!==null)
  for(const action of quickActions)if(!term.trim()||action.title.toLowerCase().includes(term.trim().toLowerCase()))options.push(action)
  const index=Math.min(choice,Math.max(0,options.length-1))
  const initials=me.name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase()
  function openSearch(){setTerm("");setChoice(0);setSearch(true);setMobile(false)}
  function choose(slug:string){
    setSearch(false)
    if(slug==='@appearance')switchTheme()
    else navigate("/console/"+slug)
  }
  const closeMenu=useCallback((target:"trigger"|"main"="trigger")=>{
    menuReturn.current=target
    setMobile(false)
  },[])
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setTerm("");setChoice(0);setSearch(s=>!s);setMobile(false)}
      if(e.key==="Escape"&&mobile)closeMenu()
    }
    window.addEventListener("keydown",handler)
    return ()=>window.removeEventListener("keydown",handler)
  },[mobile,closeMenu])
  useEffect(()=>{document.title=(fr?current[2]:current[1])+" · Sentinel AI"},[current,fr])
  useLayoutEffect(()=>{
    if(mobile)menuClose.current?.focus()
    else if(menuReturn.current){
      const target=menuReturn.current==="main"?main:mobileButton
      menuReturn.current=null
      target.current?.focus()
    }
  },[mobile])
  useEffect(()=>{
    if(!mobile)return
    const narrow=window.matchMedia("(max-width:740px)")
    const dismissOnDesktop=()=>{if(!narrow.matches)closeMenu("main")}
    dismissOnDesktop()
    narrow.addEventListener("change",dismissOnDesktop)
    return ()=>narrow.removeEventListener("change",dismissOnDesktop)
  },[mobile,closeMenu])
  useEffect(()=>{results.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:"nearest"})},[index])
  function switchTheme(){setLight(!light);localStorage.setItem("sentinel-public-theme",light?"dark":"light");document.documentElement.dataset.theme=light?"dark":"light"}
  function switchLanguage(){setFrench(!fr);persistLanguage(fr?"en":"fr")}
  return <div className={'console-root'+(light?' console-light':'')+(collapsed?' cc-collapsed':'')+(mobile?' cc-menu-open':'')} data-page={current[0]} lang={fr?'fr':'en'}>
    <a className="cc-skip" inert={mobile} href="#console-main">{t("Skip to content","Aller au contenu")}</a>
    {mobile&&<div className="cc-backdrop" aria-hidden="true" onClick={()=>closeMenu()}/>}
    <aside id="cc-sidebar" className="cc-sidebar" role={mobile?"dialog":undefined} aria-modal={mobile||undefined} aria-label={mobile?t("Console menu","Menu de la console"):undefined} onKeyDown={e=>{
      if(!mobile||e.key!=='Tab')return
      const controls=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a[href],button')).filter(control=>control.getClientRects().length)
      if(e.shiftKey&&e.target===controls[0]){e.preventDefault();controls.at(-1)?.focus()}
      else if(!e.shiftKey&&e.target===controls.at(-1)){e.preventDefault();controls[0]?.focus()}
    }}><div className="cc-brand-row"><Link to="/" className="cc-brand" aria-label="Sentinel AI"><img alt="" src="/sentinel.svg"/><span>Sentinel <b>AI</b></span></Link><button className="cc-icon cc-hide-menu" ref={menuClose} onClick={()=>closeMenu()} aria-label={t("Close navigation","Fermer le menu")}><X size={18}/></button></div>
      <div className="cc-ws"><div className="cc-ws-logo"><Network size={18}/></div><div><span>{t("Workspace","Espace de travail")}</span><strong title={me.workspace}>{me.workspace}</strong></div></div>
      <nav className="cc-nav" aria-label={t("Console navigation","Navigation de la console")}>{groups.map(group=><div className="cc-nav-group" key={group.en}><p>{fr?group.fr:group.en}</p>{group.items.filter(([slug])=>allowed(slug)).map(([slug,en,french,Icon])=><NavLink onClick={event=>{if(mobile&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)closeMenu("main")}} key={slug} title={fr?french:en} to={'/console/'+slug} className={({isActive})=>'cc-navlink'+(isActive||slug==='overview'&&path==='/console'?' active':'')}><Icon size={17} strokeWidth={1.7}/><span>{fr?french:en}</span></NavLink>)}</div>)}</nav>
      <div className="cc-profile"><span className="cc-avatar">{initials||"S"}</span><div><strong>{me.name}</strong><small>{me.demo?t("Demo viewer","Démo en lecture"):me.role}</small></div><button className="cc-icon" onClick={onLogout} aria-label={t("Sign out","Déconnexion")} title={t("Sign out","Déconnexion")}><LogOut size={15}/></button></div>
    </aside>
    <div className="cc-body" inert={mobile}><header className="cc-topbar"><button className="cc-icon cc-mobile-trigger" ref={mobileButton} aria-controls="cc-sidebar" aria-expanded={mobile} onClick={()=>setMobile(!mobile)} aria-label={t("Open navigation","Ouvrir la navigation")}><Menu size={20}/></button><button className="cc-icon cc-collapse" onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?t("Expand sidebar","Développer la barre latérale"):t("Collapse sidebar","Réduire la barre latérale")}><PanelLeftClose size={17}/></button><div className="cc-crumb"><span>{t("Console","Console")}</span><ChevronRight size={13}/><strong>{fr?current[2]:current[1]}</strong></div>{me.demo&&<p className="cc-demo" title={t("Synthetic demo workspace","Espace de démonstration synthétique")}><FlaskConical size={14} aria-hidden="true"/><span className="cc-demo-long">{t("Synthetic demo workspace","Espace de démonstration synthétique")}</span><span className="cc-demo-short" aria-hidden="true">{t("Demo","Démo")}</span></p>}
      <div className="cc-top-actions"><button className="cc-search" ref={searchButton} onClick={openSearch} aria-label={t("Search console","Rechercher dans la console")}><Search size={15}/><span>{t("Search console","Rechercher")}</span><kbd>Ctrl K</kbd></button><button className="cc-icon cc-lang" aria-label={t("Afficher la console en français","Read console in English")} onClick={switchLanguage}>{fr?"EN":"FR"}</button><button className="cc-icon" aria-label={light?t("Use dark theme","Thème sombre"):t("Use light theme","Thème clair")} onClick={switchTheme}>{light?<Moon size={17}/>:<Sun size={17}/>}</button><Link to="/console/notifications" className="cc-icon" aria-label={t("Notifications","Notifications")}><Bell size={17}/></Link></div>
    </header><main ref={main} id="console-main" className="console-main" tabIndex={-1}>{children}</main></div>
    <Dialog.Root open={search} onOpenChange={setSearch}><Dialog.Overlay className="cc-dialog-overlay"/><Dialog.Content className="cc-command" aria-describedby={undefined} onCloseAutoFocus={event=>{event.preventDefault();searchButton.current?.focus()}}><Dialog.Title className="cc-sr-only">{t("Search console pages","Rechercher dans la console")}</Dialog.Title><div className="cc-command-input"><Search size={19}/><input aria-label={t("Search console pages","Rechercher dans la console")} value={term} placeholder={t("Search pages and workspace records…","Rechercher dans les pages et les dossiers…")} aria-controls="cc-results" role="combobox" aria-autocomplete="list" aria-expanded={true} aria-activedescendant={options[index]?'cmd-'+options[index].id:undefined} onChange={e=>{setTerm(e.target.value);setChoice(0)}} onKeyDown={e=>{
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();setChoice(i=>Math.max(0,Math.min(options.length-1,i+(e.key==="ArrowDown"?1:-1))))}
      if(e.key==="Enter"&&options[index]){e.preventDefault();choose(options[index].path)}
    }}/><Dialog.Close className="cc-icon" aria-label={t("Close search","Fermer la recherche")}><X size={17}/></Dialog.Close></div><div className="cc-results" role="listbox" id="cc-results" ref={results} aria-label={t("Matching pages","Pages correspondantes")}>{options.length===0?<p>{t("No matching pages.","Aucune page correspondante.")}</p>:options.map(({id,path,title,section,Icon},i)=><button key={id} id={'cmd-'+id} role="option" aria-selected={i===index} onClick={()=>choose(path)}><Icon size={16}/><span>{title}</span>{section&&<small>{section}</small>}</button>)}</div><div className="cc-command-foot"><Command size={13}/>{t("Use the arrow keys to choose a page. Press Enter to open.","Utilisez les flèches puis Entrée pour ouvrir la page.")}</div></Dialog.Content></Dialog.Root>
  </div>
}
