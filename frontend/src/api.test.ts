import {afterEach,describe,expect,it,vi} from 'vitest'
import {api} from './api'

describe('workspace API',()=>{
  afterEach(()=>vi.unstubAllGlobals())
  it('identifies the demo workspace on the wire',async()=>{
    vi.stubGlobal('sessionStorage',{getItem:()=> 'demo'})
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({role:'viewer'})))
    vi.stubGlobal('fetch',fetcher)
    expect(await api('/me')).toEqual({role:'viewer'})
    expect(fetcher).toHaveBeenCalledWith('/api/v1/me',expect.objectContaining({headers:{'X-Sentinel-Demo':'1'}}))
  })
  it('presents an explicit server error',async()=>{
    vi.stubGlobal('sessionStorage',{getItem:()=>null})
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({detail:'Sign in to continue.'}),{status:401})))
    await expect(api('/me')).rejects.toThrow('Sign in to continue.')
  })
})
