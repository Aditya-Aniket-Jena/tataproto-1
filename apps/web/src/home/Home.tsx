import {useRef} from 'react'
import {ArrowRight, ClipboardCheck, GitCompareArrows, Layers3, Moon, PlayCircle, ShieldCheck, Sun} from 'lucide-react'
import type {Design} from '@contracts'
import baseline from '../../../../data/presets/baseline.json'
import optionA from '../../../../data/presets/option-a.json'
import optionB from '../../../../data/presets/option-b.json'
import BatteryModule from './BatteryModule'
import LeverSwitch from '../components/LeverSwitch'
import {useTheme} from '../theme'
import RunFlow from './RunFlow'
import './home.css'

const designs = [baseline, optionA, optionB] as unknown as Design[]
const cellCounts = designs.map(d => d.series * d.parallel)
const label = (d:Design) => `${d.series}S${d.parallel}P · ${d.cell.chemistry} · ${d.cooling.mode === 'air' ? 'forced air' : d.cooling.mode}`

const steps = [
  {icon:Layers3, title:'Configure', text:'Lay out cells, enclosure, cooling and temperature probes in a 3D workbench. Every edit is checked for fit and electrical topology.'},
  {icon:PlayCircle, title:'Simulate', text:'Run a CC–CV charge or drive cycle through a per-cell electrical and thermal network with BMS derating. A PyBaMM cell study is available as a reference.'},
  {icon:GitCompareArrows, title:'Compare', text:'Run two to four designs under the same conditions and rank only the feasible ones by mass, cost and peak temperature.'},
  {icon:ClipboardCheck, title:'Trace', text:'Follow each requirement to its inputs, model assumptions and recorded evidence. Export CSV and printable reports.'},
]

export default function Home() {
  const how = useRef<HTMLElement>(null)
  const [theme, setTheme] = useTheme()
  return <div className="hm" data-theme={theme}>
    <header className="hm-top">
      <a className="hm-brand" href="#home"><span className="hm-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="26" height="26"><rect width="32" height="32" rx="8" fill="#0c736d"/><path d="m18 4-10 14h7l-1 10 11-16h-8z" fill="#fff"/></svg>
      </span><b>VoltTwin</b><span>Studio</span></a>
      <nav aria-label="Home navigation">
        <button onClick={() => how.current?.scrollIntoView({behavior:'smooth'})}>How it works</button>
        <div className="hm-theme" title={theme === 'dark' ? 'Dark mode' : 'Light mode'}>
          <Sun size={15} aria-hidden="true" data-on={theme === 'light'}/>
          <LeverSwitch checked={theme === 'dark'} onChange={dark => setTheme(dark ? 'dark' : 'light')} label="Dark mode"/>
          <Moon size={15} aria-hidden="true" data-on={theme === 'dark'}/>
        </div>
        <a className="hm-cta small" href="#workbench">Open studio <ArrowRight size={15}/></a>
      </nav>
    </header>

    <main>
      <section className="hm-hero">
        <div className="hm-copy">
          <div className="hm-kicker">BATTERY DIGITAL TWIN</div>
          <h1>Test a battery module before you build it.</h1>
          <p>VoltTwin Studio lets you configure a module, charge it in simulation and see every cell's current and temperature. You can compare designs and catch a failed requirement while the fix still costs minutes, not a prototype.</p>
          <div className="hm-actions">
            <a className="hm-cta" href="#workbench">Open the studio <ArrowRight size={16}/></a>
            <button className="hm-ghost" onClick={() => how.current?.scrollIntoView({behavior:'smooth'})}>See how it works</button>
          </div>
          <dl className="hm-stats">
            <div><dt>Candidate modules</dt><dd>{designs.length}</dd></div>
            <div><dt>Cells per module</dt><dd>{Math.min(...cellCounts)}–{Math.max(...cellCounts)}</dd></div>
            <div><dt>Model</dt><dd>Per-cell electro-thermal</dd></div>
          </dl>
        </div>
        <div className="hm-figure"><BatteryModule/></div>
      </section>

      <section className="hm-section" ref={how} aria-labelledby="hm-how">
        <div className="hm-kicker">HOW IT WORKS</div>
        <h2 id="hm-how">From layout to evidence in one workspace</h2>
        <ol className="hm-steps">{steps.map(({icon:Icon, title, text}, k) => <li key={title}>
          <span className="hm-step-n">{k + 1}</span><Icon size={20}/><h3>{title}</h3><p>{text}</p>
        </li>)}</ol>
      </section>

      <section className="hm-section hm-flow" aria-labelledby="hm-flow">
        <div className="hm-kicker">INSIDE A RUN</div>
        <h2 id="hm-flow">Every input is traced to the result it shaped</h2>
        <p className="hm-lead">Datasheet values, geometry, cooling and the charge protocol feed one coupled solver. Each recorded run keeps its inputs, model version and requirement checks together, so any number can be traced back.</p>
        <RunFlow/>
      </section>

      <section className="hm-section" aria-labelledby="hm-designs">
        <div className="hm-kicker">BUNDLED STUDY</div>
        <h2 id="hm-designs">A baseline and two alternatives, ready to run</h2>
        <ul className="hm-designs">{designs.map(d => <li key={d.name}>
          <b>{d.name}</b><span>{label(d)}</span><small>{d.cell.name}</small>
        </li>)}</ul>
        <a className="hm-cta" href="#workbench">Run the comparison <ArrowRight size={16}/></a>
      </section>

      <section className="hm-note" aria-label="Prototype status">
        <ShieldCheck size={20}/>
        <p><b>Prototype status.</b> Numerical consistency checks and benchmarks run in the app. Physical calibration against bench measurements is still pending, so results are engineering estimates, not validated predictions.</p>
      </section>
    </main>

    <footer className="hm-foot">
      <span>VoltTwin Studio · battery module digital twin</span>
      <span>Illustration drawn with react-isokit (MIT)</span>
    </footer>
  </div>
}
