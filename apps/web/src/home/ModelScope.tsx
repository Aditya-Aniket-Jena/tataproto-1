import {Check, Minus} from 'lucide-react'

/* What the solver models and what it leaves out. Wording follows the solver's recorded
 * assumptions (services/simulation/network.py) and docs/models.md. */

const MODELLED = [
  ['Every cell\'s current and voltage', 'Internal-resistance cells with state-of-charge-dependent open-circuit voltage, wired in series and parallel.'],
  ['Every cell\'s temperature', 'One thermal node per cell plus the enclosure, with conduction, mounts, and passive, forced-air, cold-plate or liquid cooling.'],
  ['BMS and charger', 'CC–CV charging, charger and branch-current limits, temperature derating, warnings and cutoff.'],
  ['Requirement checks', 'Charge time, mass, peak temperature, usable energy and voltage band, on every run.'],
  ['Cell-to-cell variation', 'Optional seeded spread in resistance and capacity, plus a PyBaMM electrochemical reference cell.'],
]
const NOT_MODELLED = [
  ['Ageing and capacity fade', 'A temperature-exposure index is reported, but it does not predict remaining life.'],
  ['Entropic heat', 'Only resistive (I²R) heat is generated in the cells.'],
  ['Busbar and interconnect losses', 'Parallel busbars are ideal, so they add no resistance or heat.'],
  ['Temperature-dependent resistance', 'Resistance and open-circuit voltage do not change with temperature.'],
  ['Detailed airflow', 'No CFD: airflow and heat-transfer coefficients are engineering assumptions.'],
  ['Bench calibration', 'Results are not yet calibrated against physical measurements.'],
]

export default function ModelScope() {
  return <section className="hm-section hm-scope" aria-labelledby="hm-scope">
    <div className="hm-kicker">MODEL SCOPE</div>
    <h2 id="hm-scope">What the solver models, and what it doesn't</h2>
    <div className="hm-scope-grid">
      <div className="hm-scope-col" data-kind="in">
        <h3><Check size={16} aria-hidden="true"/>Modelled</h3>
        <ul>{MODELLED.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}</ul>
      </div>
      <div className="hm-scope-col" data-kind="out">
        <h3><Minus size={16} aria-hidden="true"/>Not modelled</h3>
        <ul>{NOT_MODELLED.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}</ul>
      </div>
    </div>
  </section>
}
