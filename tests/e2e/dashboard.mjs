import assert from 'node:assert/strict'

export async function dashboard({page,url,analysis,done,scratch}){
  const overview=analysis.getByRole('region',{name:'Study overview',exact:true})
  await overview.waitFor()
  assert.equal(await analysis.locator('[data-stat]').count(),6)
  const projectId=await page.locator('[data-project-id][aria-current=true]').getAttribute('data-project-id')
  const jobs=await (await fetch(url+'/api/runs?projectId='+encodeURIComponent(projectId))).json()
  const record=await (await fetch(url+'/api/runs/'+jobs[0].id+'/result')).json()
  const frame=record.result.frames.at(-1)
  assert.equal(await overview.locator('.vx-panel').count(),10)
  assert.match(await analysis.locator('[data-stat="Peak temperature"] .vx-stat-value').innerText(),new RegExp(record.result.summary.peakC.toFixed(1)))
  assert.equal(await overview.locator('.vx-cell-map g[role="button"]').count(),record.result.cellIds.length)
  const counts=await overview.getByRole('region',{name:'Temperature distribution',exact:true}).locator('.vx-bin-count').allTextContents()
  assert.equal(counts.reduce((sum,n)=>sum+Number(n),0),frame.tempC.length)
  const trace=overview.getByRole('slider',{name:'Power chart time',exact:true})
  await trace.focus();await trace.press('ArrowLeft')
  const index=record.result.frames.length-2
  assert.equal(await analysis.getByRole('slider',{name:'Recorded time',exact:true}).inputValue(),String(index))
  assert.equal(await overview.getByRole('slider',{name:'SOC chart time'}).getAttribute('aria-valuenow'),String(index))
  const first=overview.locator('.vx-cell-map g[role="button"]').first()
  const label=await first.getAttribute('aria-label')
  await first.focus();await first.press('Enter')
  assert.equal(await first.getAttribute('aria-pressed'),'true')
  const id=label.match(/^Inspect (\S+)/)[1]
  await page.getByRole('heading',{name:'Cell transform',exact:true}).waitFor()
  assert.ok((await page.locator('.wb-inspector-scroll').innerText()).includes(id))
  await overview.locator('.vx-control-track button').first().click()
  assert.equal(await analysis.getByRole('slider',{name:'Recorded time',exact:true}).inputValue(),'0')
  assert.match(await analysis.locator('[data-stat="State of charge"] .vx-stat-value').innerText(),/10\.0/)
  const before=(await page.locator('[data-project-id][aria-current=true]').getAttribute('data-project-id'))
  await page.setViewportSize({width:390,height:844})
  await overview.scrollIntoViewIfNeeded()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2),false,'Overview must not overflow the mobile page')
  assert.equal(await page.locator('[data-project-id][aria-current=true]').getAttribute('data-project-id'),before)
  await page.setViewportSize({width:1440,height:900})
  if(process.env.VOLTTWIN_DASHBOARD_SCREENSHOT){
    try {await analysis.screenshot({path:process.env.VOLTTWIN_DASHBOARD_SCREENSHOT,timeout:8000});console.log('Dashboard screenshot saved')}
    catch(e){console.log('Screenshot unavailable: '+e.message.split('\n')[0])}
  }
  done('Ten recorded-data visualizations, six statistics, synchronized charts, ID-based cell selection and mobile layout')
}
