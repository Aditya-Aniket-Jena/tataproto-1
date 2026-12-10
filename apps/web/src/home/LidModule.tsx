import {type CSSProperties, useEffect, useRef, useState} from 'react'
import {Box, Cursor, curve, Glow, Plate, Press, path, playSound, project, Ripple, Signal, useDemoTap, type Vec3} from 'react-isokit'
import 'react-isokit/styles.css'
import sample from './studio-sample.json'

/* The original home figure (commit de7eaa2), restored as its own section: an isometric
 * battery module whose lid lifts to show a per-cell temperature map. Hovering peeks the
 * lid; pressing it opens the module. The first time it scrolls into view, a guided cursor
 * presses it once. Classes use the lm- prefix and timers live in this component, so it
 * runs independently of the exploding hero module (bm-).
 *
 * Changed from the original: the stylised 9 × 5 field and its formula temperatures are
 * replaced by the bundled baseline run in studio-sample.json: all 117 cells (13S9P) at
 * their physical grid positions, coloured from the recorded frame with the largest
 * spread, and the readout and controller screen show the run's peak and spread. */

type Phase = 'sealed' | 'open' | 'closed'

const BASE = {x:0, y:0, z:0, w:224, d:150, h:8}
const TRAY = {x:18, y:28, z:BASE.h, w:132, d:88, h:30}
const LID = {x:TRAY.x, y:TRAY.y, z:TRAY.z + TRAY.h, w:TRAY.w, d:TRAY.d, h:8}
const LIFT = 52
const POST = {x:184, y:18, z:BASE.h, w:32, d:24, h:62}
const CAP = {x:181, y:15, z:POST.z + POST.h, w:38, d:30, h:5}
const GROUND = BASE.h + 0.6

const stops = ['#2c6fb3', '#3fa7a0', '#e8c547', '#e07b39', '#b8333a']
function heat(x:number) {
  const v = Math.max(0, Math.min(1, x)) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(v)), f = v - k
  const a = stops[k].match(/\w\w/g)!.map(h => parseInt(h, 16)), b = stops[k + 1].match(/\w\w/g)!.map(h => parseInt(h, 16))
  return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * f)).join(',')})`
}

// Recorded baseline: cells[i] is [column, row] in the module's physical grid.
// scripts/home_sample.py records frames and the cell grid for the baseline only.
const RUN = sample.designs[0], FRAMES = RUN.frames!, GRID = RUN.cells!
const SHOWN = FRAMES.reduce((a, f) => f.maxC - f.minC > a.maxC - a.minC ? f : a)
const COLS = Math.max(...GRID.map(([c]) => c)) + 1, ROWS = Math.max(...GRID.map(([, r]) => r)) + 1
const PITCH = Math.min((TRAY.w - 14) / (COLS - 1 + .9), (TRAY.d - 14) / (ROWS - 1 + .9)), CELL_R = PITCH * .41
const OX = (TRAY.w - (COLS - 1) * PITCH) / 2, OY = (TRAY.d - (ROWS - 1) * PITCH) / 2
const MID_C = (COLS - 1) / 2, MID_R = (ROWS - 1) / 2
const CELLS = GRID.map(([c, r], i) => ({c, r, t:SHOWN.tempC[i], k:Math.round(Math.abs(c - MID_C) + Math.abs(r - MID_R))}))
const T_MIN = Math.min(...CELLS.map(c => c.t)), T_MAX = Math.max(...CELLS.map(c => c.t))
export const LID_FACTS = {peakC:RUN.peakC, spreadC:RUN.spreadC, chargeMin:RUN.chargeMin, shownMin:SHOWN.t, lowC:T_MIN, highC:T_MAX, cells:CELLS.length, topology:RUN.topology}

// Cable from the controller post to the module's side terminal.
const TERMINAL:Vec3 = [TRAY.x + TRAY.w, TRAY.y + TRAY.d - 22, TRAY.z + 18]
const GLAND:Vec3 = [POST.x + 12, POST.y + POST.d, POST.z + 4]
const LEAD_POINTS:readonly Vec3[] = [
  TERMINAL,
  [TERMINAL[0] + 7, TERMINAL[1], TERMINAL[2]],
  ...curve([TERMINAL[0] + 7, TERMINAL[1], TERMINAL[2]], [TERMINAL[0] + 14, TERMINAL[1] + 4, GROUND + 6], [TERMINAL[0] + 14, TERMINAL[1] + 12, GROUND], [TERMINAL[0] + 22, TERMINAL[1] + 14, GROUND], 14),
  ...curve([TERMINAL[0] + 22, TERMINAL[1] + 14, GROUND], [GLAND[0] - 2, TERMINAL[1] + 16, GROUND], [GLAND[0], GLAND[1] + 8, GROUND], [GLAND[0], GLAND[1] + 3, GROUND + 1], 12),
  [GLAND[0], GLAND[1] + 1, GLAND[2] - 1],
  GLAND,
]
const LEAD = path(LEAD_POINTS)
const SIGNAL_PATH = [...LEAD_POINTS].reverse()

const [LIFT_X, LIFT_Y] = project(0, 0, LIFT)
const LIFT_STYLE = {'--lift-x':`${LIFT_X}px`, '--lift-y':`${LIFT_Y}px`} as CSSProperties
const OPEN_MS = 520, SIGNAL_MS = 620, SETTLE_MS = OPEN_MS + SIGNAL_MS
const SEGMENTS = [0, 1, 2, 3, 4] as const
const READOUTS:Record<Phase, string> = {
  sealed:'module sealed · press the lid',
  open:`baseline charge · peak ${RUN.peakC.toFixed(1)} °C · spread ${RUN.spreadC.toFixed(1)} °C`,
  closed:'lid closed · press to inspect again',
}

export default function LidModule() {
  const [run, setRun] = useState<{phase:Phase; step:number}>({phase:'sealed', step:0})
  const stop = useRef(() => {}), timer = useRef(0)
  useEffect(() => () => {window.clearTimeout(timer.current); stop.current()}, [])
  const {phase, step} = run, open = phase === 'open'
  const toggle = (audible:boolean) => {
    window.clearTimeout(timer.current); stop.current()
    const next:Phase = open ? 'closed' : 'open'
    if (audible && next === 'open') {
      stop.current = playSound('whoosh')
      timer.current = window.setTimeout(() => {stop.current = playSound('charge', {duration:SIGNAL_MS / 1000})}, OPEN_MS)
    }
    if (audible && next === 'closed') stop.current = playSound('latch')
    setRun({phase:next, step:step + 1})
  }
  const demo = useDemoTap(() => {if (phase === 'sealed') toggle(false)}, {delay:900})
  const press = () => {demo.dismiss(); toggle(true)}

  return <Plate {...demo.plate}
    fig="VoltTwin" name="Battery module" hint={open ? 'Press the lid to close' : 'Hover, then press the lid'}
    readout={READOUTS[phase]} className="lm-plate" data-open={open} credit={false}
    style={{'--lm-open':`${OPEN_MS}ms`, '--lm-settle':`${SETTLE_MS}ms`} as CSSProperties}
    fit={[BASE, {...LID, h:LID.h + LIFT}, {...CAP, z:0, h:CAP.z + CAP.h}]} aspect={1.45}
    label={`An isometric battery module on a test plate, cabled to a controller post. Press the lid to lift it: the ${CELLS.length} cells underneath light up as a temperature map from the recorded baseline charge, a signal runs from the controller to the module and the controller screen shows the peak cell temperature, ${RUN.peakC.toFixed(1)} °C. Press again to close the lid.`}>
    <g ref={demo.ref}>
      <Box {...BASE} r={12} top={<>
        <path className="ik-detail" d={`M8 ${TRAY.y - 6}H${TRAY.x + TRAY.w + 8}V${TRAY.y + TRAY.d + 6}H8`}/>
        {[[BASE.w - 10, 10], [BASE.w - 10, BASE.d - 10], [10, BASE.d - 10]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} className="ik-fill" cx={cx} cy={cy} r={1.6}/>)}
      </>}/>

      {/* Tray with the recorded cell grid on its top face. */}
      <Box {...TRAY} r={7}
        top={<>
          <rect className="ik-well" x={3} y={3} width={TRAY.w - 6} height={TRAY.d - 6} rx={5}/>
          {CELLS.map(({c, r, t, k}) => <g key={`${c}-${r}`} style={{'--k':k} as CSSProperties}>
            <Glow on={open} className="lm-lit">
              <circle className="lm-cell" cx={OX + c * PITCH} cy={OY + r * PITCH} r={CELL_R} style={{'--heat':heat((t - T_MIN) / (T_MAX - T_MIN))} as CSSProperties}/>
            </Glow>
            <circle className="ik-detail" cx={OX + c * PITCH} cy={OY + r * PITCH} r={1.1}/>
          </g>)}
        </>}
        front={<>
          {Array.from({length:6}, (_, k) => <path key={k} className="ik-detail" d={`M${8 + k * 4} 7V${TRAY.h - 7}`}/>)}
          <text className="ik-label" x={40} y={11}>{RUN.topology} · NMC</text>
          {SEGMENTS.map(k => <g key={k} style={{'--k':k} as CSSProperties}>
            <Glow on={open} className="lm-lit"><rect className="lm-seg" x={40 + k * 7.4} y={16} width={6} height={3.4} rx={0.9}/></Glow>
          </g>)}
          <rect className="ik-detail" x={TRAY.w - 30} y={8} width={20} height={12} rx={2.5}/>
          <path className="ik-detail" d={`M${TRAY.w - 25} 14h10M${TRAY.w - 20} 11v6`}/>
        </>}
        side={<>
          <circle className="ik-well" cx={22} cy={TRAY.z + TRAY.h - TERMINAL[2]} r={3.4}/>
          <circle className="ik-fill" cx={22} cy={TRAY.z + TRAY.h - TERMINAL[2]} r={1.1}/>
          <circle className="ik-well" cx={TRAY.d - 22} cy={TRAY.z + TRAY.h - TERMINAL[2]} r={3.4}/>
          <path className="ik-detail" d={`M${TRAY.d - 24} ${TRAY.z + TRAY.h - TERMINAL[2]}h4`}/>
          <path className="ik-detail" d={`M8 ${TRAY.h - 5}H${TRAY.d - 8}`}/>
        </>}/>

      {/* Lid: the part you press. It peeks on hover and lifts when open. */}
      <g className="lm-lid" style={LIFT_STYLE}>
        <Press label={open ? 'Close the module lid' : 'Open the module lid'} material="metal" onPress={press} data-hot={!open}>
          <g><Box {...LID} r={7}
            top={<>
              <rect className="ik-detail" x={10} y={10} width={LID.w - 20} height={LID.d - 20} rx={6}/>
              <path className="ik-detail" d="M6 0L1 9h4.4L3 16l7-10H5.6L8 0z" transform={`translate(${LID.w / 2 - 5} ${LID.d / 2 - 8})`}/>
              {[[6, 6], [LID.w - 6, 6], [6, LID.d - 6], [LID.w - 6, LID.d - 6]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} className="ik-fill" cx={cx} cy={cy} r={1.2}/>)}
            </>}
            front={<path className="ik-detail" d={`M10 ${LID.h / 2}H${LID.w - 10}`}/>}/></g>
        </Press>
        {phase === 'sealed' && demo.phase !== 'aim' && demo.phase !== 'press' ? <Ripple x={LID.x + 20} y={LID.y + 14} z={LID.z + LID.h} w={LID.w - 40} d={LID.d - 28} r={8}/> : null}
      </g>

      {/* Controller post with a screen. */}
      <Box {...POST} r={5}
        front={<>
          <rect className="ik-screen" x={4} y={6} width={POST.w - 8} height={22} rx={3}/>
          <g key={`s-${step}`} className="ik-enter" style={{animationDelay:`${open ? SETTLE_MS : 0}ms`}}>
            <text className="ik-screen-text ik-dim" x={7} y={13} fontSize={4.6}>{open ? 'peak cell' : 'standby'}</text>
          </g>
          <Glow><g key={`b-${step}`}>{open ? <>
            <text className="ik-screen-text lm-solving" x={7} y={23} fontSize={5.4}>solving</text>
            <g className="ik-enter" style={{animationDelay:`${SETTLE_MS}ms`}}><text className="ik-screen-text" x={7} y={23} fontSize={6.4}>{RUN.peakC.toFixed(1)}°C</text></g>
          </> : <g className="ik-enter"><text className="ik-screen-text" x={7} y={23} fontSize={6.4}>--.-°C</text></g>}</g></Glow>
          <Glow on={open} className="lm-lit"><rect className="lm-strip" x={6} y={33} width={POST.w - 12} height={2.6} rx={1.3}/></Glow>
          <text className="ik-label" x={5} y={45}>BMS</text>
          {Array.from({length:3}, (_, k) => <path key={k} className="ik-detail" d={`M5 ${50 + k * 3}h${POST.w - 10}`}/>)}
          <circle className="ik-well" cx={GLAND[0] - POST.x} cy={POST.h - 4} r={2}/>
        </>}
        side={<>
          <rect className="ik-well" x={5} y={18} width={POST.d - 10} height={14} rx={3}/>
          {Array.from({length:4}, (_, k) => <path key={k} className="ik-detail" d={`M5 ${40 + k * 3}h${POST.d - 10}`}/>)}
        </>}/>
      <Box {...CAP} r={5} top={<circle className="ik-detail" cx={CAP.w / 2} cy={CAP.d / 2} r={4.5}/>}/>

      <path className="ik-line" d={LEAD}/>
      {open ? <Signal key={step} points={SIGNAL_PATH} delay={OPEN_MS} duration={SIGNAL_MS}/> : null}
      <Cursor at={[LID.x + LID.w / 2, LID.y + LID.d / 2, LID.z + LID.h]} phase={demo.phase}/>
    </g>
  </Plate>
}
