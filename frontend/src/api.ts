import {useQuery} from '@tanstack/react-query'

export const demoMode=()=>sessionStorage.getItem('sentinel-mode')==='demo'

export async function api<T>(path:string,method='GET',body?:unknown):Promise<T>{
  const headers:Record<string,string>={}
  if(demoMode()) headers['X-Sentinel-Demo']='1'
  else if(sessionStorage.getItem('sentinel-workspace')) headers['X-Workspace-ID']=sessionStorage.getItem('sentinel-workspace')!
  if(body!==undefined) headers['Content-Type']='application/json'
  const response=await fetch('/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)})
  if(!response.ok){
    const data=await response.json().catch(()=>({}))
    throw new Error(data.detail || 'Service unavailable ('+response.status+').')
  }
  return response.json() as Promise<T>
}
export function useData<T>(path:string,refetchInterval:number|false=false){
  return useQuery({queryKey:[demoMode(),path],queryFn:()=>api<T>(path),refetchInterval,retry:false})
}
