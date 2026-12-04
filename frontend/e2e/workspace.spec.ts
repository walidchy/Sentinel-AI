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
    if(slug==='comparison'){
      await page.getByRole('checkbox',{name:/^Compare /}).nth(0).check()
      await page.getByRole('checkbox',{name:/^Compare /}).nth(1).check()
      await expect(page.getByText('Compare selected experiments')).toBeVisible()
      await page.getByRole('combobox',{name:'Metric',exact:true}).selectOption('binary_recall')
      await page.getByText('Selected model configurations').click()
      await expect(page.getByRole('rowheader',{name:'Dataset version'})).toBeVisible()
      await page.getByText('Selected model configurations').click()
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
  await page.getByRole('button',{name:'Search console',exact:true}).click()
  await page.getByRole('combobox',{name:'Search console pages'}).fill('Use light theme')
  await page.getByRole('option',{name:'Use light theme'}).click()
  await expect(page.locator('.console-root')).toHaveClass(/console-light/)
  await screenshot(page,'light-theme')
  await page.setViewportSize({width:375,height:850})
  await page.getByRole('button',{name:'Open navigation'}).click()
  await expect(page.getByRole('navigation',{name:'Console navigation'})).toBeVisible()
  await screenshot(page,'mobile-console')
  await page.keyboard.press('Escape')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(376)
  await page.getByRole('button',{name:'Afficher la console en français'}).click()
  await expect(page.getByRole('heading',{name:'Vue d’ensemble de la sécurité'})).toBeVisible()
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
  const liveRow=page.getByRole('button',{name:'GET /vehicles'})
  await expect(liveRow).toBeVisible({timeout:4000})
  await liveRow.click()
  const eventDialog=page.getByRole('dialog')
  await expect(eventDialog.getByRole('heading',{name:'Related event timeline'})).toBeVisible()
  await eventDialog.getByRole('button',{name:'Close'}).click()
  await page.getByText('Time range and saved view').click()
  await page.getByRole('textbox',{name:'Route search'}).fill('vehicles')
  await page.getByRole('button',{name:'Save current filters'}).click()
  await page.getByRole('textbox',{name:'Route search'}).clear()
  await page.getByRole('button',{name:'Restore saved filters'}).click()
  await expect(page.getByRole('textbox',{name:'Route search'})).toHaveValue('vehicles')
  await page.getByLabel('View name',{exact:true}).fill('Vehicle traffic')
  await page.getByRole('button',{name:'Save named view'}).click()
  await expect(page.getByText('View saved',{exact:true})).toBeVisible()
  await page.getByRole('textbox',{name:'Route search'}).clear()
  await page.getByLabel('Workspace views').selectOption({label:'Choose a view'})
  await page.getByLabel('Workspace views').selectOption({label:'Vehicle traffic'})
  await expect(page.getByRole('textbox',{name:'Route search'})).toHaveValue('vehicles')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox',{name:'Search console pages'}).fill('Inventory test')
  await page.getByRole('option',{name:/Inventory test/}).click()
  await expect(page.getByRole('dialog').getByRole('heading',{name:'Inventory test'})).toBeVisible()
  await page.getByRole('dialog').getByRole('button',{name:'Close'}).click()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox',{name:'Search console pages'}).fill('Create incident')
  await page.getByRole('option',{name:'Create incident',exact:true}).click()
  await expect(page.getByRole('dialog').getByRole('heading',{name:'Create incident'})).toBeVisible()

  const history=Array.from({length:30},(_,index)=>({
    event_id:'browser-history-'+index,event_type:'http',route:'/vehicles',
    timestamp:new Date(Date.now()-90*60_000+index*6*60_000/2).toISOString(),duration_ms:40+index%8,
  }))
  const populated=await page.request.post('/api/v1/ingest/events',{
    headers:{Authorization:'Bearer '+credential},data:{events:history},
  })
  expect(populated.ok()).toBeTruthy()
  await page.goto('/console/datasets')
  await page.getByRole('button',{name:'Add dataset'}).click()
  const datasetDialog=page.getByRole('dialog')
  await datasetDialog.getByRole('textbox',{name:'Name',exact:true}).fill('Browser telemetry windows')
  await datasetDialog.getByRole('combobox',{name:'Application',exact:true}).selectOption({label:'Inventory test'})
  await datasetDialog.getByRole('button',{name:'Save dataset'}).click()
  await expect(page.getByText('Browser telemetry windows',{exact:true})).toBeVisible()

  await page.goto('/console/studio')
  await page.getByRole('combobox',{name:'Dataset',exact:true}).selectOption({label:'Browser telemetry windows'})
  await page.getByRole('combobox',{name:'Algorithm',exact:true}).selectOption('statistical')
  await page.getByRole('button',{name:'Start training'}).click()
  await expect(page.getByText('Completed',{exact:true})).toBeVisible()
  await page.goto('/console/models')
  await page.getByRole('button',{name:'Inspect Statistical',exact:true}).click()
  const modelDialog=page.getByRole('dialog')
  await modelDialog.getByRole('button',{name:'Approve model'}).click()
  await modelDialog.getByRole('button',{name:'Activate model'}).click()
  await expect(modelDialog.getByText('Active',{exact:true})).toBeVisible()

})
