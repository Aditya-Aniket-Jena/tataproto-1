import {type CSSProperties, type ReactNode, useEffect, useRef, useState} from 'react'
import {Box, Cursor, Plate, Press, playSound, project, Ripple, useDemoTap, type Vec3} from 'react-isokit'
import 'react-isokit/styles.css'

/* Exploded view of the baseline 13S9P module (117 cylindrical cells), drawn in the
 * react-isokit line style. Hovering the figure lifts every layer out of the enclosure
 * and labels it; pressing the cover pins the exploded view open or closes it again.
 * The first time the figure scrolls into view, a guided cursor opens it once. */

type Phase = 'sealed' | 'open' | 'closed'

// Footprint follows the baseline enclosure (316 × 221 mm), x along the long side.
const W = 143, D = 100, WALL = 3, TUB_H = 52, FLOOR = 3, GAP = 13
const IN = {x:WALL, y:WALL, w:W - 2 * WALL, d:D - 2 * WALL}
const COLS = 13, ROWS = 9, PITCH = 10.4, CELL_R = 4.5
const OX = (IN.w - (COLS - 1) * PITCH) / 2, OY = (IN.d - (ROWS - 1) * PITCH) / 2
const GRID = Array.from({length:COLS * ROWS}, (_, i) => ({c:i % COLS, r:Math.floor(i / COLS)}))
// Busbar strips join neighbouring series groups: column 0 alone, then pairs (1,2) … (11,12).
// The BMS board sits towards the front edge so it stays visible below the raised cover.
const BMS = {x:30, y:58, w:58, d:30}
const BUS_STRIPS = Array.from({length:7}, (_, k) => {
  const a = k === 0 ? 0 : 2 * k - 1, b = 2 * k, x = IN.x + OX + a * PITCH - 3.6
  return {a, b, x, w:(b - a) * PITCH + 7.2}
})

// Internal layers bottom to top. Assembled, they sit inside the tub and the cover rests
// on its rim. Exploded, each one rises so that GAP separates it from the layer below.
const STACK = [
  ['sink', 7], ['tim', 1.6], ['lower', 3], ['cells', 30], ['upper', 3], ['bus', 1.2], ['bms', 2.4], ['cover', 5],
] as const
type LayerId = typeof STACK[number][0]
const L = {} as Record<LayerId, {z:number; h:number; lift:number; i:number}>
{
  let assembled = FLOOR, exploded = TUB_H + GAP
  STACK.forEach(([id, h], i) => {
    // The cover rises further, so the BMS board underneath stays in view.
    if (id === 'cover') {assembled = TUB_H; exploded += GAP * 1.5}
    L[id] = {z:assembled, h, lift:exploded - assembled, i:i + 1}
    assembled += h; exploded += h + GAP
  })
}
// The enclosure drops by half the cover's travel, so both states stay centred.
const SHIFT = Math.round(L.cover.lift / 2)

// Callout columns sit just outside the module's left and right corners.
const XL = project(0, D, 0)[0] - 16, XR = project(W, 0, 0)[0] + 16
const VIEW = {x:-202, y:-L.cover.lift + SHIFT - 64, w:424, h:0}
VIEW.h = project(W, D, 0)[1] + SHIFT + 10 - VIEW.y
// Closed, the assembled module is scaled up about its own centre and moved to the middle of
// the view, so it fills the card; exploding returns it to 1× so every layer and label fits.
const CLOSED_SCALE = 1.45
const MOD = {cx:(project(0, D, 0)[0] + project(W, 0, 0)[0]) / 2, cy:(project(0, 0, TUB_H + 5)[1] + project(W, D, 0)[1]) / 2}
// Nudged down-left so the corner readout on the hero card clears the cover.
const CLOSED = {dx:VIEW.x + VIEW.w / 2 - MOD.cx - 26, dy:VIEW.y + VIEW.h / 2 - MOD.cy + 36}

const DEMO_HOLD_MS = 2800
const READOUTS:Record<Phase, string> = {
  sealed:'13S9P · 117 cells · hover to open',
  open:'117 × Samsung INR21700-50E · 10.39 kg module',
  closed:'13S9P · 117 cells · move away, then hover',
}

function Callout({at, side, i, children}:{at:Vec3; side:'L' | 'R'; i:number; children:ReactNode}) {
  const [x, y] = project(...at), col = side === 'L' ? XL : XR, s = side === 'L' ? -1 : 1
  return <g className="bm-callout" style={{'--i':i} as CSSProperties} aria-hidden="true">
    <circle className="bm-callout-dot" cx={x} cy={y} r={1.4}/>
    <path className="bm-callout-line" d={`M${x} ${y}L${x + s * 5} ${y - 5}H${col}`}/>
    <text className="bm-callout-text" x={col + s * 4} y={y - 5} textAnchor={side === 'L' ? 'end' : 'start'} dominantBaseline="middle">{children}</text>
  </g>
}

function Layer({id, children}:{id:LayerId; children:ReactNode}) {
  return <g className="bm-layer" style={{'--lift':`${-L[id].lift}px`, '--i':L[id].i} as CSSProperties}>{children}</g>
}

const holes = (r:number) => GRID.map(({c, r:row}) => <circle key={`${c}-${row}`} className="ik-well" cx={OX + c * PITCH} cy={OY + row * PITCH} r={r}/>)
const mid = (id:LayerId) => L[id].z + L[id].h / 2
const leftOf = (id:LayerId):Vec3 => [IN.x, IN.y + IN.d, mid(id)]
const rightOf = (id:LayerId):Vec3 => [IN.x + IN.w, IN.y, mid(id)]

export default function BatteryModule() {
  const [run, setRun] = useState<{phase:Phase; step:number}>({phase:'sealed', step:0})
  const stop = useRef(() => {}), timer = useRef(0)
  useEffect(() => () => {window.clearTimeout(timer.current); stop.current()}, [])
  const {phase, step} = run, open = phase === 'open'

  const toggle = (audible:boolean) => {
    window.clearTimeout(timer.current); stop.current()
    const next:Phase = open ? 'closed' : 'open'
    if (audible) stop.current = playSound(next === 'open' ? 'whoosh' : 'latch')
    setRun({phase:next, step:step + 1})
  }
  // The guided demo opens the module, then lets it settle back so hovering takes over.
  const demo = useDemoTap(() => {
    if (phase !== 'sealed') return
    toggle(false)
    timer.current = window.setTimeout(() => setRun(r => r.phase === 'open' ? {phase:'sealed', step:r.step + 1} : r), DEMO_HOLD_MS)
  }, {delay:900})
  const press = () => {demo.dismiss(); toggle(true)}

  const cover = L.cover, cz = cover.z + cover.h
  return <Plate {...demo.plate}
    fig="VoltTwin" name="Battery module · exploded view"
    hint={open ? 'Press the cover to close' : 'Hover to explode · press the cover to pin'}
    readout={READOUTS[phase]} className="bm-plate" credit={false}
    data-open={open} data-hover={phase !== 'closed'}
    onPointerLeave={() => {if (phase === 'closed') setRun(r => ({...r, phase:'sealed'}))}}
    style={{'--shift':`${SHIFT}px`, '--bm-scale':CLOSED_SCALE, '--bm-dx':`${CLOSED.dx}px`, '--bm-dy':`${CLOSED.dy}px`, '--bm-ox':`${MOD.cx}px`, '--bm-oy':`${MOD.cy}px`} as CSSProperties}
    viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
    label="Exploded view of a 13S9P battery module with 117 cylindrical cells. Hover or press the cover to lift the layers apart: bottom enclosure, aluminium heat sink, thermal interface layer, lower cell holder, the cells, upper cell holder, metallic busbars, BMS circuit board and top cover.">
    <g ref={demo.ref}>
      <g className="bm-all">
        {/* Enclosure, back half: the two far walls and the floor. */}
        <Box x={0} y={0} z={0} w={WALL} d={D} h={TUB_H} r={1}/>
        <Box x={0} y={0} z={0} w={W} d={WALL} h={TUB_H} r={1}/>
        <Box x={IN.x} y={IN.y} z={0} w={IN.w} d={IN.d} h={FLOOR}/>

        <Layer id="sink">
          <Box x={IN.x} y={IN.y} z={L.sink.z} w={IN.w} d={IN.d} h={L.sink.h} r={2}
            top={Array.from({length:22}, (_, k) => <path key={k} className="ik-detail" d={`M${4 + k * 6.1} 4V${IN.d - 4}`}/>)}
            front={Array.from({length:44}, (_, k) => <path key={k} className="ik-detail" d={`M${2.4 + k * 3.05} 1.4V${L.sink.h}`}/>)}
            side={Array.from({length:30}, (_, k) => <path key={k} className="ik-detail" d={`M${2.4 + k * 3.05} 1.4V${L.sink.h}`}/>)}/>
          <Callout at={rightOf('sink')} side="R" i={1}>Aluminium heat sink</Callout>
        </Layer>

        <Layer id="tim">
          <g className="bm-tim"><Box x={IN.x + 2} y={IN.y + 2} z={L.tim.z} w={IN.w - 4} d={IN.d - 4} h={L.tim.h} r={2}
            top={GRID.filter((_, k) => k % 2 === 0).map(({c, r}) => <circle key={`${c}-${r}`} className="ik-fill bm-speck" cx={OX + c * PITCH} cy={OY + r * PITCH} r={0.5}/>)}/></g>
          <Callout at={[IN.x + 2, IN.y + IN.d - 2, mid('tim')]} side="L" i={2}>Thermal interface layer</Callout>
        </Layer>

        <Layer id="lower">
          <Box x={IN.x} y={IN.y} z={L.lower.z} w={IN.w} d={IN.d} h={L.lower.h} r={2} top={holes(CELL_R - 0.6)}/>
          <Callout at={rightOf('lower')} side="R" i={3}>Lower cell holder</Callout>
        </Layer>

        <Layer id="cells">
          <Box x={IN.x} y={IN.y} z={L.cells.z} w={IN.w} d={IN.d} h={L.cells.h}
            top={<>
              <rect className="ik-well" width={IN.w} height={IN.d}/>
              {GRID.map(({c, r}) => <g key={`${c}-${r}`}>
                <circle className="bm-cell-top" cx={OX + c * PITCH} cy={OY + r * PITCH} r={CELL_R}/>
                <circle className="ik-detail" cx={OX + c * PITCH} cy={OY + r * PITCH} r={1.7}/>
              </g>)}
            </>}
            front={<>
              <rect className="ik-well" width={IN.w} height={L.cells.h}/>
              {Array.from({length:COLS}, (_, c) => <rect key={c} className="bm-cyl" x={OX + c * PITCH - CELL_R} y={0.6} width={CELL_R * 2} height={L.cells.h - 1.2} rx={1.4}/>)}
            </>}
            side={<>
              <rect className="ik-well" width={IN.d} height={L.cells.h}/>
              {Array.from({length:ROWS}, (_, r) => <rect key={r} className="bm-cyl" x={OY + r * PITCH - CELL_R} y={0.6} width={CELL_R * 2} height={L.cells.h - 1.2} rx={1.4}/>)}
            </>}/>
          <Callout at={leftOf('cells')} side="L" i={4}>117 cells / 13S9P</Callout>
        </Layer>

        <Layer id="upper">
          <Box x={IN.x} y={IN.y} z={L.upper.z} w={IN.w} d={IN.d} h={L.upper.h} r={2} top={holes(CELL_R - 0.6)}/>
          <Callout at={rightOf('upper')} side="R" i={5}>Upper cell holder</Callout>
        </Layer>

        <Layer id="bus">
          {/* One strip per pair of series groups, with the two pack terminals at the ends. */}
          {BUS_STRIPS.map(({a, b, x, w}) => <Box key={a} x={x} y={IN.y + 3} z={L.bus.z} w={w} d={IN.d - 6} h={L.bus.h} r={1}
            top={GRID.filter(g => g.c >= a && g.c <= b).map(({c, r}) => <circle key={`${c}-${r}`} className="ik-fill" cx={IN.x + OX + c * PITCH - x} cy={OY + r * PITCH - 3} r={0.8}/>)}/>)}
          <g className="bm-tab"><Box x={IN.x - 6} y={IN.y + IN.d - 14} z={L.bus.z} w={8} d={7} h={L.bus.h + 0.6} r={1}/></g>
          <g className="bm-tab"><Box x={IN.x + IN.w - 2} y={IN.y + 6} z={L.bus.z} w={8} d={7} h={L.bus.h + 0.6} r={1}/></g>
          <Callout at={[IN.x + IN.w + 6, IN.y + 6, mid('bus')]} side="R" i={6}>Metallic busbars</Callout>
        </Layer>

        <Layer id="bms">
          <g className="bm-pcb"><Box x={BMS.x} y={BMS.y} z={L.bms.z} w={BMS.w} d={BMS.d} h={L.bms.h} r={1.5}
            top={<>
              {[6, 12, 18, 24].map(y => <path key={y} className="ik-detail" d={`M4 ${y}H${y % 12 ? 20 : 30}`}/>)}
              <path className="ik-detail" d="M36 4V12H52M36 26V18H52"/>
              {[[4, 4], [54, 4], [4, 26], [54, 26]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} className="ik-fill" cx={cx} cy={cy} r={0.9}/>)}
            </>}/></g>
          {[{x:BMS.x + 22, y:BMS.y + 3, w:9, d:8}, {x:BMS.x + 35, y:BMS.y + 4, w:12, d:10}, {x:BMS.x + 8, y:BMS.y + 16, w:10, d:8}, {x:BMS.x + 38, y:BMS.y + 19, w:8, d:6}].map(chip =>
            <g key={chip.x} className="bm-chip"><Box {...chip} z={L.bms.z + L.bms.h} h={1.8} r={0.6}/></g>)}
          <Callout at={[BMS.x, BMS.y + BMS.d, mid('bms')]} side="L" i={7}>BMS circuit board</Callout>
        </Layer>

        <Layer id="cover">
          <Press label={open ? 'Close the exploded view' : 'Open the exploded view'} material="metal" onPress={press} data-hot={phase === 'sealed'}>
            <g><Box x={0} y={0} z={cover.z} w={W} d={D} h={cover.h} r={6}
              top={<>
                <rect className="ik-detail" x={7} y={7} width={W - 14} height={D - 14} rx={5}/>
                <text className="bm-brand" x={24} y={46} fontSize={17}>VoltTwin</text>
                <path className="bm-brand-line" d="M24 53H70"/>
                <text className="ik-label" x={24} y={62} fontSize={4.6}>13S9P · 117 × 21700</text>
                {[[5, 5], [W - 5, 5], [5, D - 5], [W - 5, D - 5]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} className="ik-fill" cx={cx} cy={cy} r={1.2}/>)}
              </>}
              front={<path className="ik-detail" d={`M8 ${cover.h / 2}H${W - 8}`}/>}/></g>
          </Press>
          {phase === 'sealed' && demo.phase !== 'aim' && demo.phase !== 'press' ? <Ripple x={22} y={18} z={cz} w={W - 44} d={D - 36} r={8}/> : null}
          <Callout at={[W, 0, cover.z + cover.h / 2]} side="R" i={8}>Top cover</Callout>
        </Layer>

        {/* Enclosure, front half, drawn last so it hides whatever is still inside. */}
        <Box x={W - WALL} y={0} z={0} w={WALL} d={D} h={TUB_H} r={1}
          side={<>
            {Array.from({length:5}, (_, k) => <path key={k} className="ik-detail" d={`M${D - 30 + k * 4} 12V${TUB_H - 12}`}/>)}
            <path className="ik-detail" d={`M8 ${TUB_H - 5}H${D - 8}`}/>
          </>}/>
        <Box x={0} y={D - WALL} z={0} w={W} d={WALL} h={TUB_H} r={1}
          front={<>
            <path className="ik-detail" d={`M8 6H${W - 8}`}/>
            <text className="ik-label" x={10} y={16} fontSize={5}>VOLTTWIN · 13S9P</text>
            {Array.from({length:6}, (_, k) => <path key={k} className="ik-detail" d={`M${W - 34 + k * 4.5} 14V${TUB_H - 14}`}/>)}
            <path className="ik-detail" d={`M8 ${TUB_H - 5}H${W - 8}`}/>
          </>}/>
        <Callout at={[0, D, 26]} side="L" i={0}>Bottom enclosure</Callout>
        <Cursor at={[W / 2, D / 2, cz]} phase={demo.phase}/>
      </g>
    </g>
  </Plate>
}
