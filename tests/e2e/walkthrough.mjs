// Runs the real UI against a private production FastAPI process unless VOLTTWIN_URL is supplied.
// Start with npm run build. Set VOLTTWIN_BROWSER to a Chromium executable or VOLTTWIN_CDP to a running endpoint.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {existsSync,promises as fs} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'volttwin-browser-'))
const tmpData=path.join(scratch,'data')
const pngDirectory=process.env.VOLTTWIN_SCREENSHOTS
let server,browser,context,logs='',url=process.env.VOLTTWIN_URL
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const chromeCandidates=[
  process.env.VOLTTWIN_BROWSER,chromium.executablePath(),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser',
  process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),
].filter(Boolean)
async function freePort(){
  return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port))})})
}
async function startLocal(){
  assert.ok(existsSync(path.join(root,'dist','index.html')),'Build the application with npm run build first.')
  const port=await freePort(),value='http://127.0.0.1:'+port
  const python=process.env.VOLTTWIN_PYTHON || (existsSync(path.join(root,'.venv/bin/python'))?path.join(root,'.venv/bin/python'):'python3')
  server=spawn(python,['-m','uvicorn','services.api.main:app','--host','127.0.0.1','--port',String(port)],{
    cwd:root,env:{...process.env,VOLTTWIN_DATA_DIR:tmpData,PYBAMM_DISABLE_TELEMETRY:'true'},stdio:['ignore','pipe','pipe'],
  })
  server.stdout.on('data',v=>{logs=(logs+v).slice(-3000)});server.stderr.on('data',v=>{logs=(logs+v).slice(-3000)})
  for(let i=0;i<120;i++){
    try{if((await fetch(value+'/api/health')).ok)return value}catch{}
    if(server.exitCode!=null) break
    await wait(150)
  }
  throw Error('Local API failed to start. '+logs)
}
const checks=[]
function done(s){checks.push(s);console.log('PASS '+s)}
try{
  if(!url) url=await startLocal()
  if(pngDirectory)await fs.mkdir(pngDirectory,{recursive:true})
  const exe=chromeCandidates.find(existsSync)
  if(process.env.VOLTTWIN_CDP) browser=await chromium.connectOverCDP(process.env.VOLTTWIN_CDP)
  else {
    assert.ok(exe,'Set VOLTTWIN_BROWSER to a Chromium executable, or VOLTTWIN_CDP to an existing browser endpoint.')
    const args=process.env.VOLTTWIN_SINGLE_PROCESS==='1'?['--single-process','--disable-crashpad','--disable-crash-reporter','--disable-gpu']:[]
    browser=await chromium.launch({executablePath:exe,headless:process.env.VOLTTWIN_HEADED!=='1',args,timeout:20000})
  }
  context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true})
  const page=await context.newPage(),pageErrors=[]
  page.on('pageerror',e=>{pageErrors.push(e.message);console.error('PAGE ERROR '+e.stack)})
  page.setDefaultTimeout(18000)
  const nav=name=>page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name,exact:true}).click()
  const clickFrame=async()=>page.getByRole('button',{name:'First sample',exact:true}).click()
  const snap=async name=>{if(pngDirectory)await page.screenshot({path:path.join(pngDirectory,name+'.png'),timeout:12000})}
  const request=async(route)=>{const res=await fetch(url+'/api/'+route);assert.ok(res.ok,`HTTP ${res.status}: ${route}`);return res.json()}
  const currentProject=async()=>{const id=await page.locator('[data-project-id][aria-current=true]').getAttribute('data-project-id');return request('projects/'+encodeURIComponent(id))}
  await page.goto(url+'/#workbench',{waitUntil:'domcontentloaded'})
  await page.getByRole('button',{name:'Run simulation',exact:true}).first().waitFor()
  await page.getByText('Solver online',{exact:true}).waitFor()
  await page.locator('[data-project-id="baseline"]').click()
  await page.getByRole('heading',{name:'Module workbench',exact:true}).waitFor()
  const box=await page.getByTestId('viewport-canvas').boundingBox()
  assert.ok(box && box.width>300 && box.height>120,'Editor must display a substantial viewport.')
  if(process.env.VOLTTWIN_LAYOUTS_ONLY!=='1'&&process.env.VOLTTWIN_CUSTOM_ONLY!=='1'){
  const project=await currentProject()
  assert.deepEqual([project.design.series,project.design.parallel,project.design.cells.length],[13,9,117])
  await snap('workbench');done('Editable baseline, geometry canvas and solver connection')
  const rev=project.revision
  await page.getByRole('button',{name:'Explode assembly',exact:true}).click()
  assert.equal((await currentProject()).revision,rev)
  await page.getByRole('button',{name:'Explode assembly',exact:true}).click()
  done('Presentation-only exploded view preserves the revision')
  await page.getByRole('button',{name:'Run simulation',exact:true}).first().click()
  const analysis=page.getByRole('region',{name:'Simulation analysis'})
  await analysis.getByRole('slider',{name:'Recorded time'}).waitFor({timeout:120000})
  const {dashboard}=await import('./dashboard.mjs');await dashboard({page,url,analysis,done,scratch})
  {const projectId=await page.locator('[data-project-id][aria-current=true]').getAttribute('data-project-id')
   const jobs=await (await fetch(url+'/api/runs?projectId='+encodeURIComponent(projectId))).json()
   const record=await (await fetch(url+'/api/runs/'+jobs[0].id+'/result')).json()
   const {cellCharts}=await import('./charts.mjs');await cellCharts({analysis,record,done})}
  await clickFrame()
  const slider=analysis.getByRole('slider',{name:'Recorded time',exact:true})
  assert.equal(await slider.inputValue(),'0')
  await slider.focus();await slider.press('ArrowRight');assert.equal(await slider.inputValue(),'1')
  await analysis.getByRole('button',{name:'Play results'}).click()
  await page.waitForFunction(()=>Number(document.querySelector('input[aria-label="Recorded time"]').value)>1,null,{timeout:12000})
  await analysis.getByRole('button',{name:'Pause playback'}).click()
  await analysis.getByRole('tab',{name:'Signals',exact:true}).click()
  await analysis.getByRole('combobox',{name:'Signal',exact:true}).selectOption('Current')
  await analysis.getByRole('slider',{name:'Current chart time'}).focus()
  const before=Number(await slider.inputValue());await page.keyboard.press('ArrowRight');assert.equal(Number(await slider.inputValue()),before+1)
  await analysis.getByRole('tab',{name:/Guardrails/}).click()
  await analysis.getByText('Time to charge termination',{exact:true}).waitFor()
  await analysis.getByRole('tab',{name:/Events/}).click()
  await analysis.locator('.vr-events .vr-link').first().click()
  await analysis.getByRole('slider',{name:'Recorded time'}).waitFor()
  done('Pack calculation, playback, linked chart cursor, mode-specific guardrails and event navigation')
  await nav('Compare');const compare=page.getByRole('region',{name:'Design comparison'})
  await compare.getByRole('button',{name:'Run comparison'}).click()
  await page.getByTestId('recommendation').getByRole('heading',{name:'Option A',exact:true}).waitFor({timeout:150000})
  const table=compare.getByRole('table').first()
  assert.match(await table.getByRole('row',{name:/Complete module mass/}).innerText(),/kg/)
  const statusRow=await table.getByRole('row',{name:/Eligibility/}).innerText()
  assert.equal((statusRow.match(/Infeasible/g)||[]).length,2)
  await snap('comparison')
  const capture=page.waitForEvent('download');await compare.getByRole('button',{name:'Export report',exact:true}).click()
  const file=await capture, saved=path.join(scratch,'comparison.html');await file.saveAs(saved)
  const html=await fs.readFile(saved,'utf8');assert.match(html,/Option A/);assert.equal((html.match(/Stored module footprint/g)||[]).length,3)
  assert.ok(html.includes(project.designHash));assert.match(html,/Proposal reference calculation/)
  done('Three actual variants, hard constraints, recommended option and standalone comparison evidence')
  {const {decisionCharts}=await import('./charts.mjs');await decisionCharts({page,url,done})}
  await compare.getByRole('button',{name:'Open traceability'}).click()
  const trace=page.getByRole('region',{name:'Traceability log'})
  await trace.getByRole('heading',{name:'Requirement evidence'}).waitFor()
  await trace.getByRole('link',{name:'Download run CSV'}).waitFor()
  const dlPromise=page.waitForEvent('download')
  await trace.getByRole('link',{name:'Download run CSV'}).click()
  const csv=await dlPromise,csvPath=path.join(scratch,'study.csv');await csv.saveAs(csvPath)
  assert.ok((await fs.readFile(csvPath,'utf8')).split('\n').length>5)
  done('Requirement ledger and recorded CSV export')
  await nav('Workbench')
  await page.getByRole('button',{name:'New project',exact:true}).first().click()
  const dlg=page.getByRole('dialog',{name:'New project'})
  const clonedName='QA module '+Date.now()
  await dlg.getByLabel('Project name').fill(clonedName)
  await dlg.getByRole('button',{name:'Create project'}).click()
  await page.getByRole('button',{name:new RegExp(clonedName)}).waitFor()
  await page.waitForFunction(n=>document.querySelector('[data-project-id][aria-current=true]')?.textContent?.includes(n),clonedName)
  const small=await currentProject()
  assert.deepEqual([small.design.series,small.design.parallel,small.design.cells.length],[3,2,6])
  await page.getByRole('button',{name:'Search scene',exact:true}).click();await page.getByLabel('Find cell or probe').fill('C001')
  await page.locator('.wb-tree').getByRole('button',{name:'C001',exact:true}).click()
  await page.getByRole('button',{name:'Move selection (G)',exact:true}).click()
  await page.getByRole('spinbutton',{name:'X transform'}).fill('0.2')
  await page.locator('.vt3-transform').getByRole('button',{name:'Apply',exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('button[aria-label="Undo edit"]')?.disabled===false)
  const originalX=small.design.cells.find(c=>c.id==='C001').positionM[0]
  async function awaitSavedX(expected){
    let last=NaN
    for(let tries=0;tries<50;tries++){
      last=(await currentProject()).design.cells.find(c=>c.id==='C001').positionM[0]
      if(Math.abs(last-expected)<1e-9) return
      await wait(150)
    }
    assert.fail('Saved C001 x coordinate '+last+'; expected '+expected)
  }
  await awaitSavedX(originalX+.0002)
  await page.getByRole('button',{name:'Undo edit',exact:true}).click()
  await awaitSavedX(originalX)
  assert.deepEqual((await currentProject()).design.cells,small.design.cells)
  await page.reload();await page.getByText('Solver online',{exact:true}).waitFor()
  assert.equal((await currentProject()).id,small.id)
  done('Small cylindrical module, stable cell selection, physical movement, undo and reload')
  await page.getByRole('navigation',{name:'Editor workspaces'}).getByRole('button',{name:'Experiments'}).click()
  await page.getByRole('button',{name:'Reference study and sweep'}).click()
  const reference=page.getByRole('button',{name:'Run PyBaMM cell study'})
  assert.ok(await reference.isEnabled(),'PyBaMM reference capability required for this walkthrough.')
  await reference.click()
  await analysis.getByRole('heading',{name:'LG M50 reference cell'}).waitFor({timeout:150000})
  assert.match(await analysis.innerText(),/Chen2020/)
  done('Real LG M50 PyBaMM study and recorded model identity via the UI')
  if(process.env.VOLTTWIN_CUSTOM_COMPARISON==='1'){const {customComparison}=await import('./custom-comparison.mjs');await customComparison({page,url,nav,done})}
  if(process.env.VOLTTWIN_EXTENDED==='1'){const {extended}=await import('./extended.mjs');await extended({page,url,nav,analysis,small,done})}
  }
  if(process.env.VOLTTWIN_CUSTOM_ONLY==='1'){const {customComparison}=await import('./custom-comparison.mjs');await customComparison({page,url,nav,done})}
  if(process.env.VOLTTWIN_LAYOUTS==='1'||process.env.VOLTTWIN_LAYOUTS_ONLY==='1'){const {layouts}=await import('./layouts.mjs');await layouts({page,url,nav,done})}
  if(process.env.VOLTTWIN_LAYOUTS_ONLY!=='1'&&process.env.VOLTTWIN_CUSTOM_ONLY!=='1'){const {restoredModule}=await import('./charts.mjs');await restoredModule({page,url,done})}
  assert.deepEqual(pageErrors,[])
  console.log(JSON.stringify({passed:checks.length,display:'1440x900',pageErrors,baseURL:url},null,2))
}finally{
  await context?.close().catch(()=>{})
  if(browser&&!process.env.VOLTTWIN_CDP)await browser.close().catch(()=>{})
  if(server){server.kill('SIGTERM');await Promise.race([new Promise(r=>server.once('exit',r)),wait(2500)])}
  if(process.env.VOLTTWIN_KEEP_QA==='1')console.log('Retained isolated QA files',scratch)
  else await fs.rm(scratch,{recursive:true,force:true})
}
