import {expect,test,type Page} from '@playwright/test'
import {mkdir,copyFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const folder=fileURLToPath(new URL('../../docs/screenshots/',import.meta.url))
async function screenshot(page:Page,name:string){
  if(process.env.SENTINEL_SCREENSHOTS!=='1')return
  await mkdir(folder,{recursive:true})
  await page.screenshot({path:folder+name+'.png',animations:'disabled'})
  if(name==='security-dashboard')await copyFile(folder+name+'.png',fileURLToPath(new URL('../../sentinel-ai.png',import.meta.url)))
}

test('demo renders stored telemetry and model evaluation, including on mobile',async({page})=>{
  await page.goto('/demo')
  await expect(page.getByRole('heading',{name:'Security overview'})).toBeVisible()
  const sample=process.env.SENTINEL_SCREENSHOTS==='1'?'51,000':'3,600'
  await expect(page.getByRole('link',{name:'Events '+sample})).toBeVisible()
  await screenshot(page,'security-dashboard')
  for(const [slug,title,name] of [
    ['applications','Applications','applications'],['events','Event explorer','live-event-explorer'],
    ['alerts','Alerts','alerts'],['incidents','Incidents','incidents'],['rules','Detection rules','detection-rules'],
    ['datasets','Datasets','datasets'],['features','Feature explorer','feature-explorer'],
    ['studio','ML Studio','ml-studio'],['comparison','Model comparison','model-comparison'],
    ['models','Model registry','model-registry'],['reports','Reports','reports'],
  ]){
    await page.goto('/console/'+slug)
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible()
    if(['applications','events','alerts','incidents','rules','datasets','features','comparison','models','reports'].includes(slug)){
      await expect(page.locator('tbody tr:visible').first()).toBeVisible()
    }
    await screenshot(page,name)
    if(['alerts','incidents','rules','models','datasets'].includes(slug)){
      await page.getByRole('button',{name:/^Inspect /}).first().click()
      const dialog=page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      if(slug==='models')await expect(dialog.getByRole('heading',{name:'Confusion matrix'})).toBeVisible()
      await screenshot(page,{alerts:'alert-investigation',incidents:'incident-timeline',rules:'rule-detail',models:'confusion-matrix',datasets:'dataset-inspection'}[slug]!)
      await page.keyboard.press('Escape')
    }
  }
  await page.goto('/console/overview')
  await page.getByRole('button',{name:'Use light theme'}).click()
  await expect(page.locator('.console-root')).toHaveClass(/console-light/)
  await screenshot(page,'light-theme')
  await page.setViewportSize({width:375,height:850})
  await page.getByRole('button',{name:'Open navigation'}).click()
  await expect(page.getByRole('navigation',{name:'Console navigation'})).toBeVisible()
  await screenshot(page,'mobile-console')
  await page.keyboard.press('Escape')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(376)
})

test('owner registers an application and receives one-time scoped credentials',async({page})=>{
  await page.goto('/register')
  await page.getByLabel('Name',{exact:true}).fill('Browser analyst')
  await page.getByLabel('Workspace name').fill('Browser sandbox')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Password').fill('a local test password')
  await page.getByRole('button',{name:'Create workspace'}).click()
  await expect(page.getByRole('heading',{name:'Save your recovery code'})).toBeVisible()
  await page.getByRole('link',{name:'Continue'}).click()
  await expect(page.getByRole('heading',{name:'Security overview'})).toBeVisible()
  await page.getByRole('navigation',{name:'Console navigation'}).getByRole('link',{name:'Applications'}).click()
  await page.getByRole('button',{name:'Register application'}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Application name').fill('Inventory test')
  await dialog.getByRole('button',{name:'Register application'}).click()
  const credential=await dialog.getByText(/^sntl_/).textContent()
  expect(credential).toMatch(/^sntl_/)
  await dialog.getByRole('button',{name:'Close'}).click()
  await expect(page.getByText('Inventory test')).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox',{name:'Search console pages'}).fill('event')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading',{name:'Event explorer'})).toBeVisible()
  await expect(page.getByRole('status').filter({hasText:'Live stream connected'})).toBeVisible()
  const delivered=await page.request.post('/api/v1/ingest/events',{headers:{Authorization:'Bearer '+credential},data:{
    event_id:'browser-live-event',timestamp:new Date().toISOString(),event_type:'http',route:'/vehicles',
  }})
  expect(delivered.ok()).toBeTruthy()
  await expect(page.getByRole('button',{name:'GET /vehicles'})).toBeVisible({timeout:4000})
  await page.getByText('Time range and saved view').click()
  await page.getByRole('textbox',{name:'Route search'}).fill('vehicles')
  await page.getByRole('button',{name:'Save current filters'}).click()
  await page.getByRole('textbox',{name:'Route search'}).clear()
  await page.getByRole('button',{name:'Restore saved filters'}).click()
  await expect(page.getByRole('textbox',{name:'Route search'})).toHaveValue('vehicles')
})
