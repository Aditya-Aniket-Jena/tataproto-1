import {type CSSProperties, useEffect, useRef, useState} from 'react'
import sample from './studio-sample.json'

/* Scroll-scrubbed walkthrough of one VoltTwin study. The section is several screens tall;
 * its inner panel sticks while the scroll position drives every animation, so scrolling
 * back plays it in reverse. The numbers come from studio-sample.json: the network solver
 * run on the three bundled presets. Regenerate it with scripts/home_sample.py
 * whenever the presets or the solver change. */

type Design = (typeof sample.designs)[number]
const [base, optA, optB] = sample.designs as [Design, Design, Design]
const frames = base.frames!, cells = base.cells!, limits = sample.limits
const END_MIN = frames[frames.length - 1].t

const STAGES = [
  {key:'configure', title:'Configure the module', to:.2,
    text:'Pick a cell from the library, set the series and parallel count, the enclosure, cooling and probes. The layout is checked for fit and electrical topology as you edit.'},
  {key:'simulate', title:'Charge it in simulation', to:.5,
    text:'A coupled electrical and thermal network charges every cell. The BMS watches each one and derates the current when the hottest cell approaches its limit.'},
  {key:'compare', title:'Compare the alternatives', to:.7,
    text:'The same charge runs on every candidate. Designs that break a requirement are flagged, and only feasible ones are ranked.'},
  {key:'trace', title:'Trace every requirement', to:.88,
    text:'Each pass or fail links back to the inputs, model assumptions and recorded evidence that produced it.'},
  {key:'report', title:'Export the evidence', to:1,
    text:'Download per-cell CSV and a standalone report with the run ID, scenario and design hashes.'},
] as const

const clamp = (v:number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const stageOf = (p:number) => STAGES.findIndex(s => p < s.to) === -1 ? STAGES.length - 1 : STAGES.findIndex(s => p < s.to)
const local = (p:number, k:number) => clamp((p - (k ? STAGES[k - 1].to : 0)) / (STAGES[k].to - (k ? STAGES[k - 1].to : 0)))

const STOPS = ['#2c6fb3', '#3fa7a0', '#e8c547', '#e07b39', '#b8333a']
function heat(c:number) {
  const v = clamp((c - 35) / 10) * (STOPS.length - 1), k = Math.min(STOPS.length - 2, Math.floor(v)), f = v - k
  const a = STOPS[k].match(/\w\w/g)!.map(h => parseInt(h, 16)), b = STOPS[k + 1].match(/\w\w/g)!.map(h => parseInt(h, 16))
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * f)).join(',')})`
}
// Linear interpolation between recorded frames at fractional index f.
function frameAt(f:number) {
  const i = Math.min(frames.length - 2, Math.floor(f)), a = clamp(f - i), A = frames[i], B = frames[i + 1]
  const mix = (x:number, y:number) => x + (y - x) * a
  return {t:mix(A.t, B.t), soc:mix(A.soc, B.soc), maxC:mix(A.maxC, B.maxC), currentA:mix(A.currentA, B.currentA),
    tempC:A.tempC.map((v, k) => mix(v, B.tempC[k])), upto:i}
}

// Scene geometry (SVG user units).
const GRID = {x:34, y:96, pitch:21, r:8.6}
const CHART = {x:368, y:110, w:236, h:150}
const cx = (t:number) => CHART.x + (t / 130) * CHART.w
const cyT = (c:number) => CHART.y + CHART.h - ((c - 34) / 12) * CHART.h
const cyS = (s:number) => CHART.y + CHART.h - s * CHART.h
const order = cells.map(([c, r], i) => ({c, r, i})).sort((a, b) => a.c - b.c || a.r - b.r)

// Scroll the page so the walkthrough sits near the end of one stage (used by links elsewhere).
export function scrollToStage(key:typeof STAGES[number]['key']) {
  const el = document.getElementById('studio-walkthrough'), k = STAGES.findIndex(s => s.key === key)
  if (!el || k < 0) return
  const from = k ? STAGES[k - 1].to : 0, p = from + (STAGES[k].to - from) * .85
  const top = el.getBoundingClientRect().top + window.scrollY, span = el.offsetHeight - window.innerHeight
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({top:top + p * span, behavior:smooth ? 'smooth' : 'auto'})
}

function useScrollProgress() {
  const ref = useRef<HTMLElement>(null), [p, setP] = useState(0)
  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const el = ref.current; if (!el) return
      const r = el.getBoundingClientRect(), span = r.height - window.innerHeight
      setP(Math.round(clamp(span > 0 ? -r.top / span : 0) * 500) / 500)
    }
    const queue = () => {if (!raf) raf = requestAnimationFrame(update)}
    update()
    window.addEventListener('scroll', queue, {passive:true}); window.addEventListener('resize', queue)
    return () => {cancelAnimationFrame(raf); window.removeEventListener('scroll', queue); window.removeEventListener('resize', queue)}
  }, [])
  return [ref, p] as const
}

const show = (on:boolean):CSSProperties => ({opacity:on ? 1 : 0, transform:on ? 'none' : 'translateY(8px)'})
const fmt = (v:number, d = 1) => v.toFixed(d)
const cooling = (mode:string) => mode === 'air' ? 'forced air' : mode

export default function StudioScroll() {
  const [ref, p] = useScrollProgress()
  const stage = stageOf(p), lp = (k:number) => local(p, k)

  // Configure: outline draws, cells fill in by series group, then the spec lines.
  const c0 = lp(0), built = clamp((c0 - .12) / .6) * cells.length
  // Simulate: scrub through the recorded frames.
  const sim = stage >= 1 ? frameAt(lp(1) * (frames.length - 1)) : null
  const derating = !!sim && sim.maxC > 43.5 && sim.t < END_MIN - .5
  const overLimit = !!sim && sim.t > limits.maxChargeMin
  const chartPts = sim ? [...frames.slice(0, sim.upto + 1).map(f => [f.t, f.maxC, f.soc] as const), [sim.t, sim.maxC, sim.soc] as const] : []
  // Compare / trace / report.
  const c2 = lp(2), c3 = lp(3), c4 = lp(4)
  const rows = [base, optA, optB].map(d => {
    const fails = [d.chargeMin > limits.maxChargeMin && `charge ${fmt(d.chargeMin)} min > ${limits.maxChargeMin}`, d.massKg > limits.massKg && `mass ${fmt(d.massKg, 2)} kg > ${limits.massKg}`].filter(Boolean) as string[]
    return {d, fails}
  })
  const reqs = [
    {label:`Charge ≤ ${limits.maxChargeMin} min`, value:`${fmt(optA.chargeMin, 2)} min`},
    {label:`Module mass ≤ ${limits.massKg} kg`, value:`${fmt(optA.massKg, 2)} kg`},
    {label:`Peak cell ≤ ${limits.peakC} °C`, value:`${fmt(optA.peakC, 2)} °C`},
  ]
  const inputs = ['Cell datasheet · INR21700-50E', 'Layout · 13S9P', 'Cooling · forced air', 'Charge · 35 °C, 1C CC–CV']

  return <section className="ss" id="studio-walkthrough" ref={ref} aria-labelledby="ss-title" style={{'--p':p} as CSSProperties}>
    <div className="ss-sticky">
      <div className="ss-copy">
        <div className="hm-kicker">WHAT THE STUDIO DOES</div>
        <h2 id="ss-title">One study, start to finish</h2>
        <p className="ss-hint">Scroll to play the recorded run. Scroll back to rewind.</p>
        <ol className="ss-steps">{STAGES.map((s, k) => <li key={s.key} data-state={k < stage ? 'done' : k === stage ? 'active' : 'next'}>
          <span className="ss-rail"><i style={{transform:`scaleY(${k < stage ? 1 : k === stage ? lp(k) : 0})`}}/></span>
          <b>{s.title}</b><p>{s.text}</p>
        </li>)}</ol>
      </div>

      <div className="ss-stage">
        <div className="ss-window-bar"><span/><span/><span/><em>VoltTwin Studio · {STAGES[stage].title}</em></div>
        <svg viewBox="0 0 640 400" role="img" aria-label={`Studio walkthrough, step ${stage + 1} of ${STAGES.length}: ${STAGES[stage].title}`}>
          {/* Module grid, shared by configure and simulate. */}
          <g className="ss-scene" style={show(stage <= 1)}>
            <text className="ss-cap" x={GRID.x} y={64}>{stage === 0 ? 'MODULE LAYOUT · TOP VIEW' : 'CELL TEMPERATURE'}</text>
            <rect className="ss-encl" x={GRID.x - 14} y={GRID.y - 16} width={12 * GRID.pitch + 28} height={8 * GRID.pitch + 32} rx={10}
              pathLength={1} style={{strokeDashoffset:1 - clamp(c0 * 4)}}/>
            {order.map(({c, r, i}, k) => {
              const on = stage >= 1 || k < built
              return <circle key={i} className="ss-cell" cx={GRID.x + c * GRID.pitch} cy={GRID.y + r * GRID.pitch} r={GRID.r}
                style={{fill:sim ? heat(sim.tempC[i]) : undefined, transform:on ? 'scale(1)' : 'scale(0)', transformOrigin:`${GRID.x + c * GRID.pitch}px ${GRID.y + r * GRID.pitch}px`}}/>
            })}
            {Array.from({length:13}, (_, c) => <text key={c} className="ss-tick" x={GRID.x + c * GRID.pitch} y={GRID.y + 8 * GRID.pitch + 30} textAnchor="middle"
              style={{opacity:stage === 0 ? clamp((c0 - .7) * 6) : 0}}>S{c + 1}</text>)}
            <text className="ss-tick" x={GRID.x - 24} y={GRID.y + 4 * GRID.pitch + 3} textAnchor="middle" style={{opacity:stage === 0 ? clamp((c0 - .75) * 6) : 0}}>9P</text>
            {stage >= 1 ? <g className="ss-legend" transform={`translate(${GRID.x} ${GRID.y + 8 * GRID.pitch + 26})`}>
              {Array.from({length:40}, (_, k) => <rect key={k} x={k * 4} width={4.4} height={6} fill={heat(35 + k / 4)}/>)}
              <text className="ss-tick" x={0} y={18}>35 °C</text><text className="ss-tick" x={160} y={18} textAnchor="end">45 °C</text>
              {sim ? <text className="ss-tick" x={176} y={6}>{fmt(Math.max(...sim.tempC))} °C hottest</text> : null}
            </g> : null}
          </g>

          {/* Configure: spec card. */}
          <g className="ss-scene" style={show(stage === 0)}>
            {[['Cell', base.cell], ['Topology', `${base.topology} · ${cells.length} cells`], ['Cooling', cooling(base.cooling)],
              ['Charge', '35 °C · 1C CC–CV from 10% SOC'], ['Limits', `≤ ${limits.maxChargeMin} min · ≤ ${limits.massKg} kg · ≤ ${limits.peakC} °C`]].map(([k, v], n) =>
              <g key={k} transform={`translate(372 ${108 + n * 40})`} style={{opacity:clamp((c0 - .25 - n * .1) * 6)}}>
                <text className="ss-k">{k}</text><text className="ss-v" y={17}>{v}</text>
              </g>)}
          </g>

          {/* Simulate: recorded max temperature and SOC. */}
          <g className="ss-scene" style={show(stage === 1)}>
            {sim ? <>
              <text className="ss-cap" x={CHART.x} y={64}>RECORDED CHARGE · BASELINE</text>
              <g className="ss-readout" transform={`translate(${CHART.x} 88)`}>
                <text>t {fmt(sim.t)} min</text><text x={86}>SOC {fmt(sim.soc * 100, 0)}%</text><text x={162}>{fmt(Math.abs(sim.currentA))} A in</text>
              </g>
              <rect className="ss-chart-bg" x={CHART.x} y={CHART.y} width={CHART.w} height={CHART.h} rx={6}/>
              <line className="ss-limit" x1={cx(limits.maxChargeMin)} x2={cx(limits.maxChargeMin)} y1={CHART.y} y2={CHART.y + CHART.h}/>
              <text className="ss-tick" x={cx(limits.maxChargeMin) - 4} y={CHART.y + 12} textAnchor="end">90 min limit</text>
              <polyline className="ss-soc" points={chartPts.map(([t, , s]) => `${cx(t)},${cyS(s)}`).join(' ')}/>
              <polyline className="ss-temp" points={chartPts.map(([t, c]) => `${cx(t)},${cyT(c)}`).join(' ')}/>
              <circle className="ss-dot" cx={cx(sim.t)} cy={cyT(sim.maxC)} r={3.5}/>
              <text className="ss-tick" x={CHART.x} y={CHART.y + CHART.h + 14}>0</text>
              <text className="ss-tick" x={CHART.x + CHART.w} y={CHART.y + CHART.h + 14} textAnchor="end">130 min</text>
              <g className="ss-key" transform={`translate(${CHART.x} ${CHART.y + CHART.h + 32})`}>
                <rect className="ss-temp-k" width={10} height={3} y={-4}/><text x={14}>hottest cell {fmt(sim.maxC)} °C</text>
                <rect className="ss-soc-k" x={130} width={10} height={3} y={-4}/><text x={144}>state of charge</text>
              </g>
              <g transform={`translate(${CHART.x} ${CHART.y + CHART.h + 56})`}>
                <g style={{opacity:derating ? 1 : 0}} className="ss-badge warn"><rect width={112} height={20} rx={10}/><text x={56} y={13.5} textAnchor="middle">BMS derating current</text></g>
                <g style={{opacity:overLimit ? 1 : 0}} className="ss-badge fail" transform="translate(120 0)"><rect width={116} height={20} rx={10}/><text x={58} y={13.5} textAnchor="middle">past the 90 min limit</text></g>
              </g>
            </> : null}
          </g>

          {/* Compare: charge time against the limit for each candidate. */}
          <g className="ss-scene" style={show(stage === 2)}>
            <text className="ss-cap" x={40} y={64}>SAME CHARGE · THREE CANDIDATES</text>
            {rows.map(({d, fails}, n) => {
              const y = 104 + n * 86, w = (d.chargeMin / 130) * 360 * clamp(c2 * 1.6 - n * .15)
              const verdict = clamp((c2 - .62) * 5), chosen = d === optA
              return <g key={d.key} transform={`translate(40 ${y})`}>
                <rect className="ss-row" data-chosen={chosen && verdict > .5} x={-12} y={-24} width={584} height={72} rx={12}/>
                <text className="ss-v">{d.name}</text>
                <text className="ss-k" y={16}>{d.topology} · {cooling(d.cooling)} · peak {fmt(d.peakC, 2)} °C · {fmt(d.massKg, 2)} kg</text>
                <rect className="ss-track" y={26} width={360} height={10} rx={5}/>
                <rect className={fails.length ? 'ss-fill fail' : 'ss-fill'} y={26} width={w} height={10} rx={5}/>
                <text className="ss-tick" x={Math.max(w, 30) + 6} y={35}>{fmt(d.chargeMin * clamp(c2 * 1.6 - n * .15), 1)} min</text>
                <g style={{opacity:verdict}} className={`ss-badge ${fails.length ? 'fail' : 'pass'}`} transform="translate(410 -2)">
                  <rect width={150} height={22} rx={11}/><text x={75} y={15} textAnchor="middle">{fails.length ? fails[0] : 'feasible · selected'}</text>
                </g>
              </g>
            })}
            <line className="ss-limit" x1={40 + (limits.maxChargeMin / 130) * 360} x2={40 + (limits.maxChargeMin / 130) * 360} y1={86} y2={360}/>
            <text className="ss-tick" x={40 + (limits.maxChargeMin / 130) * 360} y={378} textAnchor="middle">{limits.maxChargeMin} min limit</text>
          </g>

          {/* Trace: inputs → solver → requirement checks for the selected design. */}
          <g className="ss-scene" style={show(stage === 3)}>
            <text className="ss-cap" x={40} y={64}>OPTION A · WHY IT PASSES</text>
            {inputs.map((t, n) => <g key={t} transform={`translate(40 ${110 + n * 56})`} style={{opacity:clamp(c3 * 5 - n * .5)}}>
              <rect className="ss-chip" width={196} height={34} rx={9}/><text className="ss-k" x={12} y={21}>{t}</text>
              <path className="ss-link" d={`M196 17C236 17 226 ${17 + (1.5 - n) * 56} 262 ${17 + (1.5 - n) * 56}`} pathLength={1} style={{strokeDashoffset:1 - clamp(c3 * 3 - .3 - n * .1)}}/>
            </g>)}
            <g transform="translate(302 170)" style={{opacity:clamp(c3 * 3 - .5)}}>
              <rect className="ss-solver" width={92} height={78} rx={14}/><text className="ss-solver-t" x={46} y={36} textAnchor="middle">Network</text><text className="ss-solver-t" x={46} y={52} textAnchor="middle">solver</text>
            </g>
            {reqs.map((r, n) => <g key={r.label} transform={`translate(436 ${132 + n * 66})`}>
              <path className="ss-link" d={`M-42 ${77 - n * 66 + 4}C-10 ${77 - n * 66 + 4} -20 17 0 17`} pathLength={1} style={{strokeDashoffset:1 - clamp(c3 * 3.2 - 1 - n * .15)}}/>
              <g style={{opacity:clamp(c3 * 4.5 - 1.9 - n * .35)}}>
                <rect className="ss-req" width={170} height={34} rx={9}/>
                <text className="ss-k" x={12} y={15}>{r.label}</text><text className="ss-v sm" x={12} y={28}>{r.value}</text>
                <circle className="ss-ok" cx={152} cy={17} r={8}/><path className="ss-ok-t" d="M148 17l3 3 5-6"/>
              </g>
            </g>)}
          </g>

          {/* Report. */}
          <g className="ss-scene" style={show(stage === 4)}>
            <g transform={`translate(150 ${70 + (1 - clamp(c4 * 2.2)) * 60})`} style={{opacity:clamp(c4 * 3)}}>
              <rect className="ss-doc" width={340} height={268} rx={12}/>
              <text className="ss-cap" x={22} y={30}>STUDY REPORT</text>
              <text className="ss-v" x={22} y={54}>Option A · Forced air selected</text>
              {rows.map(({d, fails}, n) => <g key={d.key} transform={`translate(22 ${84 + n * 30})`} style={{opacity:clamp(c4 * 5 - .6 - n * .3)}}>
                <text className="ss-k">{d.name}</text>
                <text className="ss-k" x={210}>{fmt(d.chargeMin, 1)} min</text>
                <text className={fails.length ? 'ss-k bad' : 'ss-k good'} x={296} textAnchor="end">{fails.length ? 'fail' : 'pass'}</text>
              </g>)}
              {['Per-cell CSV', 'Standalone printable report', 'Run ID, scenario and design hashes'].map((t, n) =>
                <g key={t} transform={`translate(22 ${190 + n * 26})`} style={{opacity:clamp(c4 * 5 - 1.4 - n * .4)}}>
                  <circle className="ss-ok" cx={7} cy={-4} r={7}/><path className="ss-ok-t" d="M3.5 -4l2.5 2.5 4.5-5"/>
                  <text className="ss-k" x={22}>{t}</text>
                </g>)}
            </g>
          </g>
        </svg>
        <div className="ss-progress"><i style={{transform:`scaleX(${p})`}}/></div>
      </div>
    </div>
  </section>
}
