import {lazy, Suspense, useEffect, useState} from 'react'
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
type LoginForm={email:string,password:string,name?:string,workspace?:string,recovery_code?:string}
const creds=z.object({email:z.email(),password:z.string().min(12),name:z.string().optional(),workspace:z.string().optional(),recovery_code:z.string().optional()})

function Identity({mode}:{mode:'login'|'register'|'recover'}){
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
  return <main className="identity"><Link className="identity-logo" to="/"><img src="/sentinel.svg" alt=""/>Sentinel <b>AI</b></Link><section className="identity-card">
    <LockKeyhole size={25}/><h1>{code?'Save your recovery code':title}</h1>
    {code?<><p>Store this code somewhere private. Use it to recover your account.</p><output className="recovery-code">{code}</output><Link className="entry-button" to={mode==='recover'?'/login':'/console/overview'}>Continue</Link></>:
      <form onSubmit={submit}>
        {mode==='register'&&<><label>Name<input required {...register('name')} autoComplete="name"/></label><label>Workspace name<input required {...register('workspace')}/></label></>}
        <label>Email<input required type="email" {...register('email')} autoComplete="username"/></label>
        {mode==='recover'&&<label>Recovery code<input required {...register('recovery_code')} autoComplete="off"/></label>}
        <label>{mode==='recover'?'New password':'Password'}<input required type="password" minLength={12} maxLength={128} {...register('password')} autoComplete={mode==='login'?'current-password':'new-password'}/></label>
        {error&&<p role="alert" className="entry-error">{error}</p>}
        <button className="entry-button" disabled={formState.isSubmitting}>{mode==='register'?'Create workspace':mode==='recover'?'Reset password':'Sign in'}</button>
      </form>}
    <footer><Link to={mode==='login'?'/register':'/login'}>{mode==='login'?'Create workspace':'Sign in'}</Link>{mode==='login'&&<Link to="/recover">Recover password</Link>}<Link to="/demo">Explore demo</Link></footer>
  </section></main>
}

function Demo(){
  const nav=useNavigate()
  const cache=useQueryClient()
  useEffect(()=>{sessionStorage.setItem('sentinel-mode','demo');cache.clear();nav('/console/overview',{replace:true})},[cache,nav])
  return <Loading/>
}

function Loading(){return <div className="loading" role="status"><img src="/sentinel.svg" alt=""/> Loading Sentinel AI</div>}
function Problem({status,retry,message}:{status?:number,retry?:()=>void,message?:string}){
  const title=({401:'Sign in to continue',403:'Access restricted',404:'Page not found',500:'Something went wrong',503:'Service temporarily unavailable'} as Record<number,string>)[status||0] || (navigator.onLine?'Connection interrupted':'You’re offline')
  return <main className="identity"><section className="identity-card problem-card"><img src="/sentinel.svg" alt=""/>{status&&<small>HTTP {status}</small>}<h1>{title}</h1>{message&&<p role="alert">{message}</p>}<div className="problem-actions">{retry&&status!==401&&<button className="entry-button" onClick={retry}>Try again</button>}{status===401&&<Link className="entry-button" to="/login">Sign in</Link>}<Link to="/">Back to Sentinel AI</Link></div></section></main>
}
function Console(){
  const {page='overview'}=useParams()
  const me=useData<Me>('/me')
  const nav=useNavigate()
  const cache=useQueryClient()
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
  return <main className="identity"><Link to="/" className="identity-logo"><img src="/sentinel.svg" alt=""/>Sentinel AI</Link><article className="identity-card"><h1>Integration documentation</h1><p>Register an application to issue a scoped key. Send structured application telemetry using HTTPS in production. Use the API schema for accepted event fields and limits.</p><a className="entry-button" href="/api/v1/docs">Open API reference</a><p>Use the demo workspace to inspect synthetic examples and measured model results.</p><Link to="/demo">Explore demo</Link></article></main>
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><BrowserRouter><Suspense fallback={<Loading/>}><Routes>
  <Route path="/" element={<Landing/>}/>
  <Route path="/demo" element={<Demo/>}/>
  <Route path="/login" element={<Identity key="login" mode="login"/>}/>
  <Route path="/register" element={<Identity key="register" mode="register"/>}/>
  <Route path="/recover" element={<Identity key="recover" mode="recover"/>}/>
  <Route path="/docs" element={<Docs/>}/>
  <Route path="/console" element={<Navigate to="/console/overview" replace/>}/>
  <Route path="/console/:page" element={<Console/>}/>
  <Route path="*" element={<Problem status={404}/>}/>
</Routes></Suspense></BrowserRouter></QueryClientProvider>)
