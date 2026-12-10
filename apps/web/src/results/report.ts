import type {Design, RecordRun} from '@contracts'
import {recordedAudits,parameterEvidence} from './validation'
import {enclosureFootprint,rackLayout} from '@domain/layouts'
import {checkLabel,clock,fmt,profileLabel,protocolLabel,runChecks,proposalReference,recommendation,type Candidate,type Weights} from './analysis'

const esc=(v:unknown)=>String(v ?? '—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const td=(v:unknown)=>`<td>${esc(v)}</td>`
const table=(heads:string[],rows:unknown[][])=>`<table><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(td).join('')}</tr>`).join('')}</tbody></table>`
const list=(lines:string[])=>lines.length?`<ul>${lines.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p>None recorded.</p>'
export function planSVG(d:Design){
  const [w,,z]=d.enclosure.sizeM
  const margin=Math.max(w,z)*0.035
  const [cw,,cz]=d.cell.sizeM
  const cells=d.cells.map(c=>{
    const [x,,y]=c.positionM
    return d.cell.shape==='cylindrical'?`<circle cx="${x}" cy="${-y}" r="${cw/2}" />`:`<rect x="${x-cw/2}" y="${-y-cz/2}" width="${cw}" height="${cz}" transform="rotate(${c.rotationDeg[1]} ${x} ${-y})"/>`
  })
  const outline=`<polygon points="${enclosureFootprint(d.enclosure).map(([x,y])=>`${x},${-y}`).join(' ')}"/>`
  return `<svg aria-label="Stored module footprint and cell centres" xmlns="http://www.w3.org/2000/svg" viewBox="${-w/2-margin} ${-z/2-margin} ${w+2*margin} ${z+2*margin}" width="380" height="190"><g fill="#e4ebed" stroke="#4c6068" stroke-width="${Math.max(w,z)*.004}">${outline}</g><g fill="#476c73" stroke="#ffffff" stroke-width="${Math.max(w,z)*.002}">${cells.join('')}</g></svg>`
}
export function rackSVG(d:Design){
  const {modules,sizeM:[w,h]}=rackLayout(d),[mw,mh]=d.enclosure.sizeM,pad=Math.max(w,h)*.04
  return `<svg aria-label="Saved solar rack front elevation" xmlns="http://www.w3.org/2000/svg" viewBox="${-w/2-pad} ${-h-pad} ${w+2*pad} ${h+2*pad}" width="600" height="240">${modules.map(o=>`<rect x="${o.positionM[0]-mw/2}" y="${-o.positionM[1]-mh/2}" width="${mw}" height="${mh}" fill="#547e78" stroke="#ffffff" stroke-width="${Math.min(mw,mh)*.04}"/>`).join('')}</svg>`
}
const sourceEntries=(d:Design)=>Object.entries(d.cell.provenance).map(([k,v])=>[k,v])
export function captureViewport():string|undefined{
  const canvas=document.querySelector<HTMLCanvasElement>('canvas[data-testid="viewport-canvas"]')
  if(!canvas || canvas.clientWidth===0 || canvas.clientHeight===0) return
  try{return canvas.toDataURL('image/png')}catch{return}
}
function section(r:RecordRun,viewport?:string){
  const d=r.design,p=r.preflight,m=p.metrics,res=r.result,s=res.summary,ref=r.job.engine==='pybamm'
  const frame=res.frames.at(-1)
  const image=viewport?.startsWith('data:image/png;base64,') ? `<figure><img alt="Captured engineering viewport" src="${viewport}" style="display:block;max-width:100%;height:auto"><figcaption>Viewport captured from this design revision at export.</figcaption></figure>` : ''
  const conditions=[
    ['Study',ref?'LG M50 · Chen2020 reference cell':d.name],['Engine / model',`${res.engine} · ${res.model} · ${res.version}`],
    ['Job / revision',`${r.job.id} / ${r.job.revision}`],['Design hash',r.job.designHash],['Scenario hash',r.job.scenarioHash],
    ['Outcome',`${r.job.status} · ${res.reason}`],['Recorded frames',res.frames.length],['Actual duration',clock(s.durationS)]
  ]
  if(!ref) conditions.push(['Application',profileLabel(d.profile)],['Requested experiment',protocolLabel(d)],['Ambient / initial',`${fmt(d.scenario.ambientC)} / ${fmt(d.scenario.initialC)} °C`],['SOC / target',`${fmt(100*d.scenario.initialSoc)} / ${fmt(100*d.scenario.targetSoc)} %`],['Seed / variation',`${d.scenario.seed} / ${d.scenario.variationPct}%`],['Step / sampling',`${d.scenario.maxStepS} s max / ${d.scenario.sampleS} s requested`],['Physical / thermal resolution',`${res.cellIds.length} mapped cells / ${p.thermalNodes} thermal nodes / ${p.interfaces} interfaces`])
  if(d.comparisonSource)conditions.push(['Source project / revision',`${d.comparisonSource.projectId} / ${d.comparisonSource.revision}`],['Source design hash',d.comparisonSource.designHash])
  const metrics=[['Peak temperature',`${fmt(s.peakC,2)} °C`],['Maximum spatial spread',`${fmt(s.spreadC,2)} °C`],['Charge time to termination',s.chargeMin==null?'Not established':`${fmt(s.chargeMin,2)} min`],['Terminal energy accepted / delivered',`${fmt(s.acceptedWh,2)} / ${fmt(s.deliveredWh,2)} Wh`],['Electrical / auxiliary energy',`${fmt(s.lossWh,2)} / ${fmt(s.auxWh,2)} Wh`],['Last recorded SOC',`${fmt((frame?.soc ?? NaN)*100)} %`]]
  const rack=m.rack
  const rackSection=!ref&&rack?`<h3>Solar system layout</h3><figure>${rackSVG(d)}<figcaption>Saved arrangement of identical modules; front elevation.</figcaption></figure>${table(['System planning indicator','Value'],[['Modules / wiring',`${rack.moduleCount} / ${rack.seriesModules}S × ${rack.parallelStrings}P`],['Nominal system voltage / capacity',`${fmt(rack.nominalV,2)} V / ${fmt(rack.capacityAh,2)} Ah`],['Nominal / 90% usable energy',`${fmt(rack.nominalWh/1000,2)} / ${fmt(rack.usableWh/1000,2)} kWh`],['Module mass subtotal',`${fmt(rack.moduleMassKg,2)} kg`],['Module BOM subtotal',`${fmt(rack.moduleCost,2)} CU`],['Layout X/Y/Z',rack.sizeM.map(x=>fmt(x*1000,0)).join(' / ')+' mm']])}<p>System totals assume identical modules. All recorded currents, temperatures and energy traces below belong to one representative module. Inter-module thermal coupling, rack airflow, inverter, cabling and rack frame mass/cost are excluded.</p>`:''
  if (!ref) metrics.push(['Nominal-window energy',`${fmt(m.usableWh,1)} Wh`],['Mass / dimensions',`${fmt(m.massKg,3)} kg / ${m.sizeM.map(x=>fmt(x*1000,0)).join(' × ')} mm (X/Y/Z)`],['Estimated BOM',`${fmt(m.cost,2)} ${m.currency}`],['Illustrative ageing index',`${fmt(s.ageingIndex,2)} × 25 °C reference`])
  const validation=`<h3>Numerical validation of recorded data</h3>${table(['Check','Status','Evidence'],recordedAudits(r).map(c=>[c.label,c.status,c.detail]))}<p>Physical calibration is pending. These checks assess numerical consistency, not measured predictive accuracy.</p><h3>Parameter evidence categories</h3>${table(['Parameter','Recorded value','Category','Source / limitation'],parameterEvidence(r).map(p=>[p.label,p.value,p.classification,p.source]))}`
  const metadata=Object.fromEntries(Object.entries(res).filter(([k])=>!['frames','events','cellIds','summary','assumptions','warnings','model','status','reason'].includes(k)))
  return `<section class="study"><h2>${esc(ref?'LG M50 reference study':d.name)}</h2>${!ref?`<figure>${planSVG(d)}<figcaption>Plan symbols mark stored cell centres. Symbols simplify cell tilt and overlap when layers align.</figcaption></figure>`:''}${image}${rackSection}${table(['Recorded input','Value'],conditions)}<h3>Calculated indicators</h3>${table(['Indicator','Observed value'],metrics)}${validation}<h3>Guardrails and evidence</h3>${table(['Requirement','Check','Evidence from this revision'],runChecks(r).map(c=>[c.label,checkLabel[c.status],c.detail]))}<h3>Controller and solver events</h3>${res.events.length?table(['Elapsed','Event','Message'],res.events.map(e=>[clock(e.t),e.kind,e.message])):'<p>No events recorded.</p>'}<h3>Assumptions and warnings</h3>${list([...new Set([...res.assumptions,...res.warnings,...(!ref?p.warnings:[])])])}${!ref?`<h3>Component sources</h3><p>${esc(d.cell.name)} · ${esc(d.cell.status)} · ${esc(d.cell.source)}</p>${table(['Parameter','Source or assumption'],sourceEntries(d))}<h3>Bill of materials</h3>${table(['Item','Mass (kg)',`Estimate (${m.currency})`],m.bom.map(x=>[x.name,fmt(x.massKg,3),fmt(x.cost,2)]))}`:''}<details><summary>Solver metadata and settings</summary><pre>${esc(JSON.stringify(metadata,null,2))}</pre></details>${!ref?`<details><summary>Reproducible design snapshot (schema ${d.schemaVersion})</summary><pre>${esc(JSON.stringify(d,null,2))}</pre></details>`:''}</section>`
}
export function downloadReport(title:string,runs:RecordRun[],rows:Candidate[],weights:Weights,comparison:boolean,viewport?:string) {
  if(!runs.length) return
  const steady=proposalReference()
  const ranked=recommendation(rows,weights)
  const comp=comparison?`<h2>Design decision</h2><h3>${esc(ranked.title)}</h3><p>${esc(ranked.detail)}</p>${table(['Candidate','Eligibility','Evidence','Preference / 100'],rows.map(c=>[c.label,c.status,c.detail,ranked.scores[c.id]!==undefined?fmt(ranked.scores[c.id],1):'—']))}<p>Ranked only eligible designs. Lower mass, BOM and peak temperature are preferred. Each metric is min–max normalized across eligible designs. Equal values receive full utility. Weights (mass, BOM, temperature): ${esc([weights.mass,weights.cost,weights.temperature].join(', '))}.</p>`:''
  const text=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} | VoltTwin</title><style>*{box-sizing:border-box}body{margin:40px auto;padding:0 22px;max-width:960px;font:14px/1.48 system-ui,sans-serif;color:#20323d}h1{font-size:30px}h2{margin:30px 0 10px;font-size:22px;color:#0d6865}h3{margin:24px 0 9px;font-size:16px}th,td{padding:8px;text-align:left;vertical-align:top;border-bottom:1px solid #d6dfdf;overflow-wrap:anywhere}th{background:#eef4f3}table{width:100%;border-collapse:collapse}figcaption,small{color:#465963}figure{margin:12px 0;padding:12px;background:#eef2f4;border-radius:7px}figure svg{max-width:100%;display:block}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px}summary{cursor:pointer}a{color:#075f5a}button{font:inherit;padding:8px 12px}footer{margin:32px 0}@media print{body{margin:0;max-width:none}.study{break-before:page}thead{display:table-header-group}tr,figure,h2,h3{break-inside:avoid}button,details{display:none}}</style></head><body><header><small>VoltTwin Studio · Engineering evidence</small><h1>${esc(title)}</h1><p>Generated ${esc(new Date().toISOString())}</p><button onclick="window.print()">Print / save PDF</button></header>${comp}${runs.map(run=>section(run,runs.length===1?viewport:undefined)).join('')}<h2>Proposal reference calculation</h2><p>At 35 °C ambient, 117 cells carrying 4.9 A per cell with 0.025 Ω resistance generate ${fmt(steady.heat,2)} W. Applying 0.35 / 0.12 K/W yields ${fmt(steady.passive,2)} / ${fmt(steady.air,2)} °C at steady state. These hand calculations use the poster assumptions. The comparison above uses time-dependent solver outputs and actual controlled current.</p><h2>Validation and next step</h2><p>The design review uses numerical checks and declared engineering assumptions. Experimental validation is pending. Compare a small instrumented module at controlled current and ambient temperature with the reported cell and probe traces, then update contact, resistance and cooling parameters.</p><footer>Sources: official TELIPORT case study 2, pp. 2–3; VoltTwin submission, pp. 2–3; recorded component and model sources above.</footer></body></html>`
  const url=URL.createObjectURL(new Blob([text],{type:'text/html;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download=`VoltTwin-${title.replace(/[^a-z0-9]+/gi,'-')}.html`;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000)
}
