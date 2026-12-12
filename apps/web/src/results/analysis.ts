import type {Check, Design, Frame, Point, RecordRun, ResultsProps} from '@contracts'

export const primaryIds = ['baseline', 'option-a', 'option-b']
export const variantLabel: Record<string, string> = {'baseline':'Baseline', 'option-a':'Option A', 'option-b':'Option B'}
export const checkLabel: Record<Check['status'], string> = {pass:'Pass', fail:'Fail', warn:'Warning', unknown:'Unknown', na:'N/A'}
export const profileLabel = (p:Design['profile']) => p === 'solar' ? 'Stationary solar' : 'Two-wheeler'
export const isNumber = (v:unknown):v is number => typeof v === 'number' && Number.isFinite(v)
export const fmt = (x:unknown, digits=1) => isNumber(x) ? x.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}) : '—'
export function clock(t:number) {
  const s = Math.max(0, Math.round(t))
  return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`
}
export function below(value:number|null, limit:number|null, id:string, label:string, unit:string):Check {
  if(limit === null) return {id,label,status:'na',detail:'This application has no limit for this metric.'}
  if(!isNumber(value)) return {id,label,status:'unknown',detail:`Required ≤ ${fmt(limit)} ${unit}. The run did not establish this metric.`}
  return {id,label,status:value <= limit + 1e-7 ? 'pass':'fail',detail:`${fmt(value,2)} ${unit} observed · limit ≤ ${fmt(limit,2)} ${unit}.`}
}

function modeFor(frame:Frame, design:Design) {
  if (frame.currentA < -1e-8) return 'charge'
  if (frame.currentA > 1e-8) return 'discharge'
  const kind = design.scenario.steps[frame.step % design.scenario.steps.length]?.kind
  if (kind === 'charge' || kind === 'cv') return 'charge'
  if (kind === 'discharge' || kind === 'power' || kind === 'pulse') return 'discharge'
  return null
}

export function runChecks(r:RecordRun):Check[] {
  const {design:d,result:v,preflight:p} = r
  const frames=v.frames || []
  const completed:Check={id:'protocol',label:'Protocol completion',status:v.status === 'succeeded' && frames.length ? 'pass':v.status === 'terminated-by-limit' ? 'fail':'unknown',detail:v.reason || v.status}
  if(r.job.engine === 'pybamm') return [completed,{id:'pack-application',label:'Module requirements',status:'na',detail:'The LG M50 reference study resolves a single cell. Module limits are evaluated by the pack network.'}]
  const constraints:Check[]=[completed]
  const m=p.metrics
  constraints.push({id:'usable-energy',label:'Usable energy window',status:!isNumber(m.usableWh)?'unknown':m.usableWh >= d.limits.minUsableWh?'pass':'fail',detail:`${fmt(m.usableWh)} Wh nominal-window energy · minimum ${fmt(d.limits.minUsableWh)} Wh. Terminal energy is integrated separately.`})
  constraints.push({id:'nominal-voltage',label:'Nominal voltage band',status:!isNumber(m.nominalV)?'unknown':m.nominalV>=d.limits.nominalV[0] && m.nominalV<=d.limits.nominalV[1]?'pass':'fail',detail:`${fmt(m.nominalV,2)} V nominal · compatible range ${d.limits.nominalV.join('–')} V.`})
  constraints.push(below(m.massKg,d.limits.massKg,'mass','Module mass','kg'))
  constraints.push(below(frames.length ? v.summary.peakC:null,d.limits.peakC,'temperature','Project peak temperature','°C'))
  constraints.push(below(v.summary.chargeMin,d.limits.maxChargeMin,'charge-time','Time to charge termination','min'))
  let thermal:string|undefined, voltage:string|undefined, current:string|undefined, minMargin=Infinity
  let hasVoltage=false,hasTemperature=false,hasCurrent=false
  for (const f of frames) {
    const mode=modeFor(f,d)
    if(mode && isNumber(f.minC) && isNumber(f.maxC)){
      const band=mode==='charge'?d.cell.chargeTempC:d.cell.dischargeTempC
      hasTemperature=true
      minMargin=Math.min(minMargin,f.minC-band[0],band[1]-f.maxC)
      if(!thermal && (f.minC<band[0]-1e-6 || f.maxC>band[1]+1e-6)) thermal=`${fmt(f.minC)}–${fmt(f.maxC)} °C at ${clock(f.t)} · ${mode} range ${band.join('–')} °C.`
    }
    for(let i=0;i<f.cellV.length;i++){
      const cellV=f.cellV[i]
      if(!isNumber(cellV)) continue
      hasVoltage=true
      if(!voltage && (cellV < d.cell.minV-1e-4 || cellV > d.cell.maxV+1e-4)) voltage=`${v.cellIds[i]} recorded ${fmt(cellV,3)} V at ${clock(f.t)}.`
    }
    for(let i=0;i<f.cellA.length;i++){
      const cellA=f.cellA[i]
      if(!isNumber(cellA)) continue
      hasCurrent=true
      if(!current && (cellA > d.cell.maxDischargeA+1e-5 || -cellA > d.cell.maxChargeA+1e-5)) current=`${v.cellIds[i]} recorded ${fmt(cellA,3)} A at ${clock(f.t)}.`
    }
  }
  constraints.push({id:'mode-temperature',label:'Mode-specific cell temperature',status:thermal?'fail':hasTemperature?'pass':'unknown', detail:thermal || (hasTemperature?`Closest sampled margin ${fmt(minMargin,2)} °C · charge ${d.cell.chargeTempC.join('–')} °C · discharge ${d.cell.dischargeTempC.join('–')} °C. Cell-node temperature is a protective proxy.`:'No loaded or charging interval was recorded.')})
  constraints.push({id:'cell-voltage',label:'Cell terminal voltage',status:voltage?'fail':hasVoltage?'pass':'unknown',detail:voltage||`Allowed ${fmt(d.cell.minV,2)}–${fmt(d.cell.maxV,2)} V per cell. Checked at recorded samples.`})
  constraints.push({id:'branch-current',label:'Cell charge / discharge current',status:current?'fail':hasCurrent?'pass':'unknown',detail:current||`Charge ≤ ${fmt(d.cell.maxChargeA,2)} A · discharge ≤ ${fmt(d.cell.maxDischargeA,2)} A per branch.`})
  if (!p.valid) constraints.push({id:'preflight',label:'Model compilation',status:'fail',detail:p.errors.join(' · ') || 'The captured design did not pass preflight.'})
  for(const c of p.checks) {
    if(!constraints.some(k=>k.id===c.id)) constraints.push(c)
  }
  return constraints
}

export type Candidate = {id:string;label:string;run:RecordRun|null;checks:Check[];status:'eligible'|'infeasible'|'missing'|'stale'|'different'|'unknown';detail:string}
export type Weights = {mass:number;cost:number;temperature:number}
export const defaultWeights:Weights = {mass:35,cost:30,temperature:35}
function sameRequirements(a:Design,b:Design) {
  const x=a.limits,y=b.limits
  return a.profile===b.profile && x.massKg===y.massKg && x.peakC===y.peakC && x.minUsableWh===y.minUsableWh && x.maxChargeMin===y.maxChargeMin && x.nominalV.every((v,i)=>v===y.nominalV[i])
}
function sortedJSON(value:unknown):string {
  if (Array.isArray(value)) return '[' + value.map(sortedJSON).join(',') + ']'
  if (value && typeof value==='object') return '{' + Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+sortedJSON(v)).join(',') + '}'
  return JSON.stringify(value)
}
export const slotOf=(r:RecordRun)=>r.design.comparisonSource?.projectId || r.comparisonSlot || r.job.projectId
export function compareCandidates(ids:string[],runs:RecordRun[],currentHashes:ResultsProps['currentHashes'],design:Design,currentDesigns?:Record<string,Design>):Candidate[] {
  const scenarioValue=(d:Design)=>{const {name,...settings}=d.scenario;return sortedJSON(settings)}
  const scenarioKey=scenarioValue(design)
  const physicalKey=(d:Design)=>{
    const {name,profile,limits,scenario,comparisonSource,...physical}=d
    return sortedJSON(physical)
  }
  const followsParent=(r:RecordRun,id:string)=>{
    const origin=r.design.comparisonSource
    if(origin&&currentHashes[id]!==origin.designHash)return false
    return !currentDesigns?.[id] || r.job.projectId===id || physicalKey(r.design)===physicalKey(currentDesigns[id])
  }
  const chosen=ids.map(id=>{
    const records=runs.filter(r=>slotOf(r)===id && r.job.engine==='network')
    return records.find(r=>r.job.designHash===currentHashes[r.job.projectId] && followsParent(r,id) && sameRequirements(r.design,design) && scenarioValue(r.design)===scenarioKey) || records.find(r=>r.job.designHash===currentHashes[r.job.projectId] && sameRequirements(r.design,design)) || records.find(r=>r.job.designHash===currentHashes[r.job.projectId]) || records[0] || null
  })
  const anchor=chosen.find((r,i)=>r && r.job.designHash===currentHashes[r.job.projectId] && followsParent(r,ids[i]) && sameRequirements(r.design,design) && scenarioValue(r.design)===scenarioKey)
  return ids.map((id,i)=>{
    const run=chosen[i], label=variantLabel[id] || currentDesigns?.[id]?.name || run?.design.name || id
    if(!run) return {id,label,run,checks:[],status:'missing',detail:'A completed or protection-terminated network run is required.'}
    const checks=runChecks(run)
    const base={id,label,run,checks}
    if(!followsParent(run,id)) return {...base,status:'stale',detail:'The source design changed after the comparison study was created. Run the comparison again.'}
    if(run.job.designHash!==currentHashes[run.job.projectId]) return {...base,status:'stale',detail:`Revision ${run.job.revision} is an earlier design. Run the current revision.`}
    if(!sameRequirements(run.design,design)) return {...base,status:'different',detail:'Application or mandatory requirements differ from the active comparison.'}
    if(!anchor || scenarioValue(run.design)!==scenarioKey || run.job.scenarioHash!==anchor.job.scenarioHash) return {...base,status:'different',detail:'Scenario differs from the comparison reference. Rerun all candidates together.'}
    if(checks.some(c=>c.status==='fail')) return {...base,status:'infeasible',detail:checks.filter(c=>c.status==='fail').map(c=>c.label).join(' · ')}
    if(checks.some(c=>c.status==='unknown')) return {...base,status:'unknown',detail:checks.filter(c=>c.status==='unknown').map(c=>c.label).join(' · ')}
    return {...base,status:'eligible',detail:'All applicable mandatory checks passed.'}
  })
}
export function recommendation(rows:Candidate[],weights:Weights) {
  const pending=rows.filter(c=>['missing','stale','different','unknown'].includes(c.status))
  const feasible=rows.filter(c=>c.status==='eligible' && c.run)
  const scores:Record<string,number>={}
  const costUnits = new Set(feasible.map(c=>c.run!.preflight.metrics.currency))
  if(pending.length) return {winners:[] as Candidate[],scores,title:'Comparison incomplete',detail:pending.map(c=>`${c.label} — ${c.detail}`).join(' ')}
  if(!feasible.length) return {winners:[] as Candidate[],scores,title:'No feasible design',detail:'Each configuration failed at least one mandatory check. Inspect its guardrails before changing a design or its requirements.'}
  if(feasible.length===1) return {winners:feasible,scores,title:feasible[0].label,detail:'The only design that passed every applicable requirement under the common scenario.'}
  const sum=weights.mass+weights.cost+weights.temperature
  if(sum<=0) return {winners:feasible,scores,title:'Multiple feasible designs',detail:'All preferences are zero. Choose a preference to rank the feasible designs.'}
  if(weights.cost>0 && costUnits.size>1) return {winners:[] as Candidate[],scores,title:'Cost units differ',detail:'Use a common BOM currency or set cost weight to zero.'}
  const values=feasible.map(c=>({mass:c.run!.preflight.metrics.massKg,cost:c.run!.preflight.metrics.cost,temperature:c.run!.result.summary.peakC}))
  for(const key of ['mass','cost','temperature'] as const){
    if(weights[key] === 0) continue
    if(values.some(v=>!isNumber(v[key]))) return {winners:[] as Candidate[],scores:{},title:'Preference data missing',detail:`A feasible design is missing its ${key} metric.`}
    const col=values.map(v=>v[key]), lo=Math.min(...col), hi=Math.max(...col)
    feasible.forEach((c,i)=>{
      const utility=hi===lo?1:(hi-col[i])/(hi-lo)
      scores[c.id]=(scores[c.id] || 0)+utility*100*weights[key]/sum
    })
  }
  const best=Math.max(...Object.values(scores)),winners=feasible.filter(c=>Math.abs(scores[c.id]-best)<1e-6)
  return {winners,scores,title:winners.map(c=>c.label).join(' & '),detail:winners.length>1?'These feasible designs tie at the selected weights.':'Highest weighted preference among the designs that passed every applicable requirement.'}
}
export function nearestFrame(frames:Frame[],t:number) {
  let lo=0,hi=Math.max(0,frames.length-1)
  while(lo<hi){const mid=(lo+hi)>>1;if(frames[mid].t<t) lo=mid+1;else hi=mid}
  return lo>0 && t-frames[lo-1].t < frames[lo].t-t ? lo-1:lo
}
export function getTemperatureRange(runs:RecordRun[]):Point|undefined{
  let min=Infinity,max=-Infinity
  for(const r of runs) for(const f of r.result.frames) if(isNumber(f.minC) && isNumber(f.maxC)) {min=Math.min(min,f.minC);max=Math.max(max,f.maxC)}
  return Number.isFinite(min)?[Math.floor(min),Math.max(Math.ceil(max),Math.floor(min)+1)]:undefined
}
export function proposalReference() {
  const heat=117 * 4.9**2 * 0.025
  return {heat,passive:35+heat*0.35,air:35+heat*0.12}
}
export function protocolLabel(d:Design) {
  return d.scenario.steps.map(s=>s.kind==='charge' || s.kind==='discharge' ? `${fmt(s.rateC ?? 1,2)}C ${s.kind}`:s.kind==='cv'?`CV to ${fmt(s.cutoffC ?? 0.05,2)}C`:s.kind==='power'?`${fmt(s.powerW,0)} W`:s.kind.toUpperCase()).join(' → ')
}
