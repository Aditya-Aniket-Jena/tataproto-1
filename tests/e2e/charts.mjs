import assert from 'node:assert/strict'

// Per-cell panels added to the Results overview: physical layout heat map and current sharing.
export async function cellCharts({analysis,record,done}){
  const map=analysis.getByRole('region',{name:'Cell temperature by position',exact:true})
  await map.waitFor()
  const cells=map.locator('.vx-layout-map g[role="button"]')
  assert.equal(await cells.count(),record.result.cellIds.length)
  // Both panels follow the playback cursor; put it on the last recorded frame.
  const slider=analysis.getByRole('slider',{name:'Recorded time',exact:true})
  await slider.focus();await slider.press('End')
  assert.equal(await slider.inputValue(),String(record.result.frames.length-1))
  const temps=record.result.frames.at(-1).tempC,top=Math.max(...temps)
  const named=(await map.locator('.vx-footnote').innerText()).match(/Hottest cell (\S+) /)[1]
  assert.equal(temps[record.result.cellIds.indexOf(named)],top,'outlined cell is a hottest cell')
  await cells.nth(3).focus();await cells.nth(3).press('Enter')
  assert.equal(await cells.nth(3).getAttribute('aria-pressed'),'true')
  const sharing=analysis.getByRole('region',{name:'Current sharing',exact:true})
  const amps=record.result.frames.at(-1).cellA.map(Math.abs),spread=(Math.max(...amps)-Math.min(...amps))/(amps.reduce((a,b)=>a+b,0)/amps.length)
  if(spread<5e-4) assert.match(await sharing.innerText(),new RegExp(`in every one of ${amps.length} cells`))
  else assert.equal((await sharing.locator('.vx-bin-count').allTextContents()).reduce((s,n)=>s+Number(n),0),amps.length)
  done('Physical-layout heat map with keyboard cell selection, and current sharing that reports equal sharing honestly')
}

// Decision charts under the comparison table: radar, requirement margins and the energy-flow Sankey.
export async function decisionCharts({page,url,done}){
  const charts=page.getByTestId('decision-charts')
  await charts.waitFor()
  const radar=page.getByTestId('tradeoff-radar')
  const legend=radar.getByRole('group',{name:'Highlight a design'}).getByRole('button')
  assert.deepEqual(await legend.allInnerTexts(),['Baseline','Option A','Option B'])
  assert.match(await radar.getByRole('img',{name:/^Trade-off radar/}).getAttribute('aria-label'),/^Trade-off radar\. Baseline: Charge time \d+/)
  await legend.nth(1).click()
  assert.equal(await legend.nth(1).getAttribute('aria-pressed'),'true')
  assert.match(await radar.locator('.dc-values-title').innerText(),/^Option A/)
  assert.equal(await radar.locator('.dc-shape[data-dim="true"]').count(),2)
  await legend.nth(1).click()
  const margins=page.getByTestId('requirement-margins')
  assert.equal(await margins.locator('tbody tr').count(),5)
  // Option A (third column) is the only design inside every limit; the other two each miss at least one.
  const states=async n=>margins.locator(`tbody tr td:nth-child(${n})`).evaluateAll(tds=>tds.map(td=>td.dataset.state))
  assert.deepEqual([...new Set(await states(3))],['pass'])
  assert.ok((await states(2)).includes('fail')&&(await states(4)).includes('fail'))
  const flow=page.getByTestId('energy-flow')
  const design=flow.getByRole('group',{name:'Design'}).getByRole('button')
  assert.deepEqual(await design.allInnerTexts(),['Baseline','Option A','Option B'])
  const runs=await (await fetch(url+'/api/runs')).json(),projects=await (await fetch(url+'/api/projects')).json()
  for(const [k,name] of [[0,/baseline/i],[1,/^Option A/],[2,/^Option B/]]){
    await design.nth(k).click()
    // Comparison runs belong to the snapshot projects the API creates ("… · comparison").
    const ids=projects.filter(p=>p.design.comparisonSource&&name.test(p.design.name)).map(p=>p.id)
    const job=runs.filter(r=>ids.includes(r.projectId)&&r.status==='succeeded'&&r.engine==='network').sort((a,b)=>a.createdAt<b.createdAt?1:-1)[0]
    assert.ok(job,'comparison run recorded for '+name)
    const s=(await (await fetch(url+'/api/runs/'+job.id+'/metadata')).json()).result.summary
    const hb=s.heatBalance
    assert.ok(hb,'network runs record a heat balance')
    assert.ok(Math.abs(hb.generatedWh-hb.cellsWh-hb.enclosureWh-hb.removedWh)<1e-6,'heat balance closes')
    const sum=await flow.locator('.mr-sum').innerText()
    assert.match(sum,/Energy in[\s\S]*Stored[\s\S]*Lost as heat/)
    const stored=s.acceptedWh-s.lossWh
    assert.match(sum,new RegExp((stored/1000).toFixed(2)+' kWh'))
  }
  await flow.getByRole('group',{name:'Scale'}).getByRole('button',{name:'Heat only'}).click()
  const label=flow.locator('.mr-label[aria-label^="Released to air"]')
  await label.focus()
  assert.equal(await flow.locator('.mr-label[data-dim="false"]').count()>0,true)
  await flow.getByRole('group',{name:'Scale'}).getByRole('button',{name:'All energy'}).click()
  done('Six-axis radar with design highlight, requirement margins and a closed energy-flow Sankey per design')
}

// The original lid module restored at the end of the home page, independent from the hero module.
export async function restoredModule({page,url,done}){
  await page.goto(url+'/#home',{waitUntil:'domcontentloaded'})
  await page.getByRole('heading',{level:1}).waitFor()
  const section=page.locator('section.hm-lid')
  await section.getByRole('heading',{name:'Lift the lid on the baseline'}).waitFor()
  assert.equal(await page.locator('.lm-plate').count(),1)
  assert.equal(await page.locator('.bm-plate').count(),1)
  const sample=JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../../apps/web/src/home/studio-sample.json',import.meta.url),'utf8'))
  const base=sample.designs[0]
  // Glow draws each lit shape more than once, so count distinct cell positions.
  assert.equal(await section.locator('.lm-cell').evaluateAll(cs=>new Set(cs.map(c=>c.getAttribute('cx')+','+c.getAttribute('cy'))).size),base.cells.length)
  await section.scrollIntoViewIfNeeded()
  const svg=section.locator('.lm-plate > svg')
  if(await svg.getAttribute('data-open')!=='true') await section.getByRole('button',{name:'Open the module lid'}).click()
  await page.waitForFunction(()=>document.querySelector('.lm-plate > svg')?.getAttribute('data-open')==='true')
  assert.match(await section.innerText(),new RegExp(`peak ${base.peakC.toFixed(1)} °C · spread ${base.spreadC.toFixed(1)} °C`))
  await section.getByRole('button',{name:'Close the module lid'}).click()
  assert.equal(await svg.getAttribute('data-open'),'false')
  done('Original lid module restored above the footer with recorded baseline cells, peak and spread')
}
