// Additional checks after the basic walkthrough. Only the disposable 3S2P QA design is edited.
import assert from 'node:assert/strict'
export async function extended({page,url,nav,analysis,small,done}){
  const editor=async name=>{
    await nav('Workbench')
    await page.getByRole('navigation',{name:'Editor workspaces'}).getByRole('button',{name,exact:true}).click()
  }
  const study=async()=>{
    const finished=page.waitForResponse(r=>(r.url().startsWith(url+'/api/runs/') && r.url().endsWith('/result')) || (r.url().includes('/api/') && r.request().method()!=='GET' && r.status()>=400),{timeout:65000})
    await page.locator('.wb-page-actions').getByRole('button',{name:'Run simulation',exact:true}).click()
    const response=await finished
    const result=await response.json()
    assert.equal(response.status(),200,JSON.stringify(result))
    await analysis.getByRole('slider',{name:'Recorded time'}).waitFor()
    return result
  }
  await editor('Environment')
  await page.getByRole('combobox',{name:'Cooling boundary'}).selectOption('air')
  await page.getByRole('combobox',{name:'Scenario preset'}).selectOption('Fan failure')
  const fault=await study()
  assert.equal(fault.job.projectId,small.id)
  assert.ok(fault.result.events.some(e=>e.kind==='cooling-failure' && Math.abs(e.t-600)<.002))
  assert.ok(fault.result.summary.auxWh>0)
  await analysis.getByRole('tab',{name:/Events/}).click()
  await analysis.getByText('cooling-failure',{exact:true}).waitFor()
  done('Scheduled cooling failure reaches the solver at exactly 600 s and appears in the UI')
  await editor('Environment')
  await page.getByRole('combobox',{name:'Scenario preset'}).selectOption('Seeded cell variation')
  await page.getByRole('button',{name:'Temperature probes',exact:true}).click()
  const firstProbe=small.design.sensors[0]
  const cellId=small.design.cells.find(c=>c.id!==firstProbe.cellId).id
  await page.getByRole('combobox',{name:'Probe '+firstProbe.id,exact:true}).selectOption(cellId)
  const varied=await study()
  assert.ok(varied.design.scenario.variationPct>0)
  assert.equal(varied.design.sensors.find(s=>s.id===firstProbe.id).cellId,cellId)
  const idx=varied.result.cellIds.indexOf(cellId)
  assert.ok(idx>=0)
  assert.ok(varied.result.frames.some(f=>Math.max(...f.cellA)-Math.min(...f.cellA)>.01))
  for(const f of varied.result.frames)assert.ok(Math.abs(f.probesC[firstProbe.id]-f.tempC[idx])<1e-6)
  await analysis.getByText('Energy and ageing sensitivity',{exact:true}).click()
  assert.match(await analysis.innerText(),/Illustrative ageing index/)
  done('Seeded variation, unequal branch currents, moved probe ID mapping and illustrative ageing display')
  await editor('Environment')
  await page.getByRole('combobox',{name:'Scenario preset'}).selectOption('Proposal · hot charge')
  await editor('Assembly')
  await page.getByRole('combobox',{name:'Application',exact:true}).selectOption('solar')
  await nav('Compare')
  const compare=page.getByRole('region',{name:'Design comparison'})
  await compare.getByRole('button',{name:'Run comparison',exact:true}).click()
  await page.getByText('Comparison results ready',{exact:true}).waitFor({timeout:150000})
  const row=compare.getByRole('row',{name:/Eligibility/})
  assert.equal(((await row.innerText()).match(/Feasible/g)||[]).length,3)
  assert.ok(!(await page.getByTestId('recommendation').innerText()).includes('Comparison incomplete'))
  await compare.getByRole('button',{name:'Inspect rev.',exact:false}).last().click()
  await analysis.getByRole('tab',{name:/Guardrails/}).click()
  const mass=analysis.locator('.vr-check').filter({hasText:'Module mass'})
  assert.match(await mass.innerText(),/N\/A/)
  done('Fresh solar comparison and its explicit removal of the vehicle mass constraint')
}
