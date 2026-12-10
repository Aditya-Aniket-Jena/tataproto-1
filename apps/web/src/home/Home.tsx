import {useRef} from 'react'
import {ArrowRight, Moon, ShieldCheck, Sun} from 'lucide-react'
import type {Design} from '@contracts'
import baseline from '../../../../data/presets/baseline.json'
import optionA from '../../../../data/presets/option-a.json'
import optionB from '../../../../data/presets/option-b.json'
import BatteryModule from './BatteryModule'
import LeverSwitch from '../components/LeverSwitch'
import {useTheme} from '../theme'
import RunFlow from './RunFlow'
import StudioScroll, {scrollToStage} from './StudioScroll'
import HeroReadout from './HeroReadout'
import HomeOutputs from './HomeOutputs'
import ModelScope from './ModelScope'
import LidModule, {LID_FACTS} from './LidModule'
import ForcedAirPack from './twins/ForcedAirPack'
import SolarRackTwin from './twins/SolarRackTwin'
import sample from './studio-sample.json'
import './home.css'

const designs = [baseline, optionA, optionB] as unknown as Design[]
const [base, optA] = sample.designs
const fmt = (v:number) => v.toFixed(1)
const limits = sample.limits
// Requirement verdicts for the result strip, from the recorded solver summaries.
const verdicts = sample.designs.map(d => {
  const fails = [d.chargeMin > limits.maxChargeMin && 'charge time', d.massKg > limits.massKg && 'mass', d.peakC > limits.peakC && 'peak temperature'].filter(Boolean) as string[]
  return {...d, fails}
})
const fastestFeasible = verdicts.filter(d => !d.fails.length).reduce((a, b) => b.chargeMin < a.chargeMin ? b : a)
const shortName = (name:string) => name.split(' · ')[0]
const cellCounts = designs.map(d => d.series * d.parallel)
const label = (d:Design) => `${d.series}S${d.parallel}P · ${d.cell.chemistry} · ${d.cooling.mode === 'air' ? 'forced air' : d.cooling.mode}`

export default function Home() {
  const how = useRef<HTMLDivElement>(null)
  const [theme, setTheme] = useTheme()
  return <div className="hm" data-theme={theme}>
    <header className="hm-top"><div className="hm-wrap hm-top-in">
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
    </div></header>

    <main>
      <section className="hm-hero">
        <div className="hm-copy">
          <span className="hm-pill">Beta</span>
          <div className="hm-kicker">BATTERY DIGITAL TWIN</div>
          <h1>Test a battery module before you build it.</h1>
          <p className="hm-for">For battery pack engineers choosing cells, layout and cooling before they order a prototype.</p>
          <p>VoltTwin Studio lets you configure a module, charge it in simulation and see every cell's current and temperature. You can compare designs and catch a failed requirement while the fix still costs minutes, not a prototype.</p>
          <div className="hm-actions">
            <a className="hm-cta" href="#workbench">Open the studio <ArrowRight size={16}/></a>
            <button className="hm-ghost" onClick={() => how.current?.scrollIntoView({behavior:'smooth'})}>See how it works</button>
          </div>
          <p className="hm-trust">Python solver on your machine · Every run recorded · CSV and printable report export</p>
          <dl className="hm-stats">
            <div><dt>Candidate modules</dt><dd>{designs.length}</dd></div>
            <div><dt>Cells per module</dt><dd>{Math.min(...cellCounts)}–{Math.max(...cellCounts)}</dd></div>
            <div><dt>Electro-thermal model</dt><dd>Per-cell</dd></div>
            <div><dt>Fastest passing charge · {shortName(fastestFeasible.name)}</dt><dd>{fmt(fastestFeasible.chargeMin)} min</dd></div>
          </dl>
        </div>
        <div className="hm-figure"><BatteryModule/><HeroReadout/></div>
      </section>


      <div ref={how}><StudioScroll/></div>

      <HomeOutputs/>

      <section className="hm-section" aria-labelledby="hm-twins">
        <div className="hm-kicker">INTERACTIVE TWINS</div>
        <h2 id="hm-twins">Two pack profiles the studio models</h2>
        <p className="hm-lead">Press the highlighted part of each figure. The scooter pack docks its blower and re-runs the charge; the stationary rack slides a module into its backplane.</p>
        <div className="hm-twins">
          <figure>
            <div className="hm-twin-stage"><ForcedAirPack/></div>
            <figcaption><b>Scooter pack · 13S9P forced air</b><span>Docking Option A's blower moves the 35 °C, 1C charge from {fmt(base.chargeMin)} min with BMS derating to {fmt(optA.chargeMin)} min, with the hottest cell at {fmt(optA.peakC)} °C.</span></figcaption>
          </figure>
          <figure>
            <div className="hm-twin-stage"><SolarRackTwin/></div>
            <figcaption><b>Solar storage rack · 2S2P of 16S4P modules</b><span>An illustrative stationary rack: inspect one prismatic module (51.2 V, 5.1 kWh nominal), then link four into the string (102.4 V, 20.5 kWh).</span></figcaption>
          </figure>
        </div>
      </section>

      <section className="hm-section hm-flow" aria-labelledby="hm-flow">
        <div className="hm-kicker">INSIDE A RUN</div>
        <h2 id="hm-flow">Every input is traced to the result it shaped</h2>
        <p className="hm-lead">Datasheet values, geometry, cooling and the charge protocol feed one coupled solver. Each recorded run keeps its inputs, model version and requirement checks together, so any number can be traced back.</p>
        <RunFlow/>
      </section>

      <ModelScope/>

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

      <section className="hm-section hm-lid" aria-labelledby="hm-lid">
        <div className="hm-lid-grid">
          <div className="hm-lid-figure"><LidModule/></div>
          <div className="hm-lid-copy">
            <div className="hm-kicker">THE ORIGINAL MODULE</div>
            <h2 id="hm-lid">Lift the lid on the baseline</h2>
            <p className="hm-lead">Press the lid to open it. Each of the {LID_FACTS.cells} cells sits at its place in the {LID_FACTS.topology} module, coloured by its recorded temperature at the end of the baseline charge ({LID_FACTS.shownMin.toFixed(1)} min), when the cells are furthest apart. The controller shows the hottest cell at any point in the run.</p>
            <ul className="hm-lid-facts">
              <li><b>{LID_FACTS.peakC.toFixed(1)} °C</b><span>Peak cell, whole run</span></li>
              <li><b>{LID_FACTS.spreadC.toFixed(1)} °C</b><span>Cell spread, end of charge</span></li>
              <li><b>{LID_FACTS.chargeMin.toFixed(1)} min</b><span>Charge time</span></li>
              <li><b>{LID_FACTS.cells}</b><span>Cells mapped · {LID_FACTS.topology}</span></li>
            </ul>
            <p className="hm-lid-key"><span>{LID_FACTS.lowC.toFixed(1)} °C</span><i aria-hidden="true"/><span>{LID_FACTS.highC.toFixed(1)} °C</span></p>
          </div>
        </div>
      </section>
    </main>

    <footer className="hm-foot"><div className="hm-wrap hm-foot-in">
      <span>VoltTwin Studio · battery module digital twin</span>
      <span>Illustration drawn with react-isokit (MIT)</span>
    </div></footer>
  </div>
}
