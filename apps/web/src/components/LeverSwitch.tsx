import './lever-switch.css'

// A physical lever toggle: the handle swings across its base slot with a spring.
// The native checkbox stays on top (invisible) so clicks, focus and Space all work.
export default function LeverSwitch({checked, onChange, label, className}:{checked:boolean; onChange:(checked:boolean) => void; label:string; className?:string}) {
  return <label className={'toggle-container' + (className ? ' ' + className : '')} data-checked={checked}>
    <input className="toggle-input" type="checkbox" role="switch" aria-label={label} checked={checked} onChange={e => onChange(e.target.checked)}/>
    <div className="toggle-handle-wrapper" aria-hidden="true">
      <div className="toggle-handle">
        <div className="toggle-handle-knob"/>
        <div className="toggle-handle-bar-wrapper"><div className="toggle-handle-bar"/></div>
      </div>
    </div>
    <div className="toggle-base" aria-hidden="true"><div className="toggle-base-inside"/></div>
  </label>
}
