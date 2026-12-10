import {createRef, type RefObject, useMemo, useRef} from 'react'
import {Battery, Boxes, ChartNoAxesCombined, Fan, Route, ShieldCheck, Thermometer, Zap, type LucideIcon} from 'lucide-react'
import AnimatedBeam from '../components/AnimatedBeam'
import {useTheme} from '../theme'

// Home-page diagram: everything a VoltTwin run takes in, the solver, and what it hands back.
const inputs:{label:string; icon:LucideIcon}[] = [
  {label:'Cell datasheet', icon:Battery},
  {label:'Module layout', icon:Boxes},
  {label:'Cooling', icon:Fan},
  {label:'Charge protocol', icon:Route},
  {label:'Temperature probes', icon:Thermometer},
  {label:'Requirements', icon:ShieldCheck},
]
const curves = [70, 40, 12, -12, -40, -70]

export default function RunFlow() {
  const [theme] = useTheme(), line = theme === 'dark' ? '#cfe9e5' : '#16353b'
  const container = useRef<HTMLDivElement>(null), solver = useRef<HTMLDivElement>(null), results = useRef<HTMLDivElement>(null)
  const refs = useMemo(() => inputs.map(() => createRef<HTMLDivElement>()) as RefObject<HTMLDivElement>[], [])
  return <div className="rf" ref={container}>
    <div className="rf-inputs">{inputs.map(({label, icon:Icon}, i) => <div key={label} className="rf-chip">
      <div ref={refs[i]} className="rf-node" title={label}><Icon size={18}/></div><span>{label}</span>
    </div>)}</div>
    <div className="rf-hub">
      <div ref={solver} className="rf-node rf-solver" title="VoltTwin solver"><Zap size={28}/></div>
      <span>VoltTwin solver</span><small>electrical · thermal · BMS</small>
    </div>
    <div className="rf-hub">
      <div ref={results} className="rf-node rf-results" title="Results"><ChartNoAxesCombined size={24}/></div>
      <span>Results & evidence</span><small>per-cell traces · checks · report</small>
    </div>
    {refs.map((ref, i) => <AnimatedBeam key={i} containerRef={container} fromRef={ref} toRef={solver} curvature={curves[i]} duration={3.2} delay={i * 0.35} pathColor={line}/>)}
    <AnimatedBeam containerRef={container} fromRef={solver} toRef={results} duration={3.2} delay={0.9} pathColor={line} gradientStartColor="#6483c1" gradientStopColor="#0c736d"/>
  </div>
}
