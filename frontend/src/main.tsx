import {currentLanguage,persistLanguage,useText} from './i18n'
import {Component,lazy, Suspense, useEffect, useState,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams} from 'react-router-dom'
import {QueryClient, QueryClientProvider, useQueryClient} from '@tanstack/react-query'
import {useForm} from 'react-hook-form'
import {z} from 'zod'
import {LockKeyhole} from 'lucide-react'
import {api,ApiError,useData} from './api'
import type {Me} from './ui'
import Landing from './Landing'
import './base.css'

const Shell=lazy(()=>import('./ConsoleShell'))
const Pages=lazy(()=>import('./Pages'))
const client=new QueryClient()
const consolePages=new Set(['overview','applications','events','alerts','incidents','rules','sources','datasets','features','studio','comparison','models','reports','notifications','jobs','audit','settings'])
type LoginForm={email:string,password:string,name?:string,workspace?:string,recovery_code?:string}
const identityClass=()=>localStorage.getItem('sentinel-public-theme')==='light'?'identity identity-light':'identity'
const creds=z.object({email:z.email(),password:z.string().min(12),name:z.string().optional(),workspace:z.string().optional(),recovery_code:z.string().optional()})

function Identity({mode}:{mode:'login'|'register'|'recover'}){
  const t=useText()

  const {register,handleSubmit,formState}=useForm<LoginForm>()
  const nav=useNavigate()
  const cache=useQueryClient()
  const [error,setError]=useState('')
  const [code,setCode]=useState('')
  const title={register:'Create your workspace',login:'Sign in to Sentinel AI',recover:'Recover your account'}[mode]
  const submit=handleSubmit(async form=>{
    setError('')
    const parsed=creds.safeParse(form)
    if(!parsed.success){setError('Enter a valid email and a password of at least 12 characters.');return}
    sessionStorage.removeItem('sentinel-mode')
    sessionStorage.removeItem('sentinel-workspace')
    try{
      const data=await api<{recovery_code?:string}>('/auth/'+mode,'POST',parsed.data)
      cache.clear()
      if(data.recovery_code) setCode(data.recovery_code)
      else nav('/console/overview')
    }catch(e){setError((e as Error).message)}
  })
  return <main className={identityClass()} lang={currentLanguage()}><Link className="identity-logo" to="/"><img src="/sentinel.svg" alt=""/>Sentinel <b>AI</b></Link><section className="identity-card">
    <div className="identity-header"><LockKeyhole size={25}/><button type="button" className="locale-switch" onClick={()=>persistLanguage(currentLanguage()==='fr'?'en':'fr')}>{currentLanguage()==='fr'?'EN':'FR'}</button></div><h1>{t(code?'Save your recovery code':title)}</h1>
    {code?<><p>{t("Store this code somewhere private. Use it to recover your account.")}</p><output className="recovery-code">{code}</output><Link className="entry-button" to={mode==='recover'?'/login':'/console/overview'}>{t("Continue")}</Link></>:
      <form onSubmit={submit}>
        {mode==='register'&&<><label>{t("Name")}<input required {...register('name')} autoComplete="name"/></label><label>{t("Workspace name")}<input required {...register('workspace')}/></label></>}
        <label>{t("Email")}<input required type="email" {...register('email')} autoComplete="username"/></label>
        {mode==='recover'&&<label>{t("Recovery code")}<input required {...register('recovery_code')} autoComplete="off"/></label>}
        <label>{t(mode==='recover'?'New password':'Password')}<input required type="password" minLength={12} maxLength={128} {...register('password')} autoComplete={mode==='login'?'current-password':'new-password'}/></label>
        {error&&<p role="alert" className="entry-error">{t(error)}</p>}
        <button className="entry-button" disabled={formState.isSubmitting}>{t(mode==='register'?'Create workspace':mode==='recover'?'Reset password':'Sign in')}</button>
      </form>}
    <footer><Link to={mode==='login'?'/register':'/login'}>{t(mode==='login'?'Create workspace':'Sign in')}</Link>{mode==='login'&&<Link to="/recover">{t("Recover password")}</Link>}<Link to="/demo">{t("Explore demo")}</Link></footer>
  </section></main>
}

function Demo(){
  const nav=useNavigate()
  const cache=useQueryClient()
  useEffect(()=>{sessionStorage.setItem('sentinel-mode','demo');cache.clear();nav('/console/overview',{replace:true})},[cache,nav])
  return <Loading/>
}

function Loading(){
  const t=useText()
return <div className="loading" role="status"><img src="/sentinel.svg" alt=""/> {" "+t("Loading Sentinel AI")}</div>}
function Problem({status,retry,message}:{status?:number,retry?:()=>void,message?:string}){
  const t=useText()

  const title=({401:'Sign in to continue',403:'Access restricted',404:'Page not found',500:'Something went wrong',503:'Maintenance mode'} as Record<number,string>)[status||0] || (navigator.onLine?'Connection interrupted':'You’re offline')
  return <main className={identityClass()} lang={currentLanguage()}><section className="identity-card problem-card"><img src="/sentinel.svg" alt=""/>{status&&<small>HTTP {status}</small>}<h1>{t(title)}</h1>{message&&<p role="alert">{t(message)}</p>}<div className="problem-actions">{retry&&status!==401&&<button className="entry-button" onClick={retry}>{t("Try again")}</button>}{status===401&&<Link className="entry-button" to="/login">{t("Sign in")}</Link>}<Link to="/">{t("Back to Sentinel AI")}</Link></div></section></main>
}
class ConsoleFailure extends Component<{children:ReactNode},{failed:boolean}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<Problem status={500} retry={()=>window.location.reload()}/>:this.props.children}
}
function Console(){
  const {page='overview'}=useParams()
  const me=useData<Me>('/me')
  const nav=useNavigate()
  const cache=useQueryClient()
  if(!consolePages.has(page))return <Problem status={404}/>
  if(me.isPending)return <Loading/>
  if(!me.data)return <Problem status={me.error instanceof ApiError?me.error.status:undefined} message={me.error?.message} retry={()=>void me.refetch()}/>
  const member=me.data
  async function logout(){
    if(!member.demo) await api('/auth/logout','POST').catch(()=>{})
    sessionStorage.removeItem('sentinel-mode')
    sessionStorage.removeItem('sentinel-workspace')
    cache.clear()
    nav('/')
  }
  return <Shell me={member} onLogout={()=>void logout()}><Suspense fallback={<Loading/>}><Pages key={page} page={page} me={member}/></Suspense></Shell>
}

function Docs(){
  const t=useText()

  return <main className={identityClass()} lang={currentLanguage()}><Link to="/" className="identity-logo"><img src="/sentinel.svg" alt=""/>Sentinel AI</Link><article className="identity-card"><h1>{t("Integration documentation")}</h1><p>{t("Register an application to issue a scoped key. Send structured application telemetry using HTTPS in production. Use the API schema for accepted event fields and limits.")}</p><a className="entry-button" href="/api/v1/docs">{t("Open API reference")}</a><p>{t("Use the demo workspace to inspect synthetic examples and measured model results.")}</p><Link to="/demo">{t("Explore demo")}</Link></article></main>
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><BrowserRouter><Suspense fallback={<Loading/>}><Routes>
  <Route path="/" element={<Landing/>}/>
  <Route path="/demo" element={<Demo/>}/>
  <Route path="/login" element={<Identity key="login" mode="login"/>}/>
  <Route path="/register" element={<Identity key="register" mode="register"/>}/>
  <Route path="/recover" element={<Identity key="recover" mode="recover"/>}/>
  <Route path="/docs" element={<Docs/>}/>
  <Route path="/console" element={<Navigate to="/console/overview" replace/>}/>
  <Route path="/console/:page" element={<ConsoleFailure><Console/></ConsoleFailure>}/>
  <Route path="*" element={<Problem status={404}/>}/>
</Routes></Suspense></BrowserRouter></QueryClientProvider>)
