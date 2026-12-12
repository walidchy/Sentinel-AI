import {translate} from './i18n'
import {useEffect,useState} from 'react'
import {useQuery,useQueryClient} from '@tanstack/react-query'

export const demoMode=()=>sessionStorage.getItem('sentinel-mode')==='demo'
function scope(){return demoMode()?'demo':sessionStorage.getItem('sentinel-workspace')||'current'}
function headers():Record<string,string>{
  if(demoMode())return {'X-Sentinel-Demo':'1'}
  const workspace=sessionStorage.getItem('sentinel-workspace')
  return workspace?{'X-Workspace-ID':workspace}:{}
}
export class ApiError extends Error {
  readonly status:number
  constructor(message:string,status:number){super(message);this.status=status}
}
async function request(path:string,method='GET',body?:unknown,signal?:AbortSignal){
  const h=headers()
  if(body!==undefined)h['Content-Type']='application/json'
  const response=await fetch('/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),signal})
  if(!response.ok){
    const data=await response.json().catch(()=>({}))
    throw new ApiError(typeof data.detail==='string'?data.detail:translate('request_error',{status:response.status}),response.status)
  }
  return response
}
export async function api<T>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
  return (await request(path,method,body,signal)).json() as Promise<T>
}
export async function download(path:string,name:string){
  const response=await request(path)
  const url=URL.createObjectURL(await response.blob())
  const link=document.createElement('a')
  link.href=url;link.download=name;link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function useData<T>(path:string,refetchInterval:number|false=false,enabled=true){
  return useQuery({queryKey:[scope(),path],queryFn:({signal})=>api<T>(path,'GET',undefined,signal),refetchInterval,enabled,retry:false})
}
export function useEventStream(enabled:boolean){
  const [connected,setConnected]=useState(false)
  const cache=useQueryClient()
  const workspace=scope()
  useEffect(()=>{
    if(!enabled)return
    const cancel=new AbortController()
    let timer:ReturnType<typeof setTimeout>
    async function connect(){
      try{
        const resp=await fetch('/api/v1/live/events',{headers:headers(),signal:cancel.signal})
        if(!resp.ok||!resp.body)throw new Error('Stream unavailable')
        const reader=resp.body.pipeThrough(new TextDecoderStream()).getReader()
        let pending=''
        while(!cancel.signal.aborted){
          const {value,done}=await reader.read()
          if(done)break
          pending+=value
          const frames=pending.split('\n\n')
          pending=frames.pop()||''
          if(frames.some(f=>f.startsWith('event:'))){
            setConnected(true)
            void cache.invalidateQueries({predicate:q=>q.queryKey[0]===workspace && String(q.queryKey[1]).startsWith('/events?')})
          }
        }
      }catch{/* The explorer polls while the connection is unavailable. */}
      if(!cancel.signal.aborted){setConnected(false);timer=setTimeout(connect,5000)}
    }
    void connect()
    return ()=>{cancel.abort();clearTimeout(timer);setConnected(false)}
  },[enabled,cache,workspace])
  return enabled&&connected
}

