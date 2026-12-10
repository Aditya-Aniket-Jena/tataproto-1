import { useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import type { Design } from '@contracts'

export const coolingNames: Record<Design['cooling']['mode'],string> = {passive:'Passive convection',air:'Forced air',plate:'Cooling plate',liquid:'Liquid loop',fixed:'Fixed temperature'}
export const profileNames = {vehicle:'Two-wheeler',solar:'Stationary solar'}
export const shortNumber = (n:number, digits=1) => n.toLocaleString('en-US', {maximumFractionDigits:digits})
export function IconButton({label,children,...props}:{label:string;children:ReactNode}&ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="wb-icon" aria-label={label} title={label} {...props}>{children}</button>
}
export function Section({title,children,action}:{title:string;children:ReactNode;action?:ReactNode}) {
  return <section className="wb-section"><header className="wb-section-head"><h3>{title}</h3>{action}</header>{children}</section>
}
export function Fold({title,children,initial=false}:{title:string;children:ReactNode;initial?:boolean}) {
  const [open,setOpen]=useState(initial)
  return <div className="wb-fold"><button className="wb-fold-toggle" aria-expanded={open} onClick={()=>setOpen(!open)}>{title}{open?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>{open&&<div className="wb-fold-body">{children}</div>}</div>
}
export function Numeric({label,value,onChange,unit,step='any',min,max,disabled,help}:{label:string;value:number|null;onChange:(v:number)=>void;unit?:string;step?:number|'any';min?:number;max?:number;disabled?:boolean;help?:string}) {
  const [draft,setDraft]=useState(value==null?'':String(Number(value.toFixed(6))))
  const [error,setError]=useState('')
  const inputRef=useRef<HTMLInputElement>(null)
  const id=useId()
  useEffect(()=>{setDraft(value==null?'':String(Number(value.toFixed(6))));setError('')},[value])
  const commit=()=>{
    const num=Number(draft)
    if (!draft.trim()||!Number.isFinite(num)||inputRef.current?.validity.valid===false) {
      setError(inputRef.current?.validationMessage || 'Enter a number within the allowed range.')
      return
    }
    setError('')
    if(num!==value)onChange(num)
  }
  return <div className="wb-field"><label htmlFor={id} title={help}>{label}</label><div className={'wb-input-wrap'+(error?' wb-invalid':'')}><input id={id} ref={inputRef} aria-invalid={Boolean(error)} aria-describedby={error?id+'-err':undefined} type="number" inputMode="decimal" step={step} min={min} max={max} disabled={disabled} value={draft} onChange={e=>{setDraft(e.target.value);setError('')}} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setDraft(value==null?'':String(value));setError('')}}}/>{unit&&<span>{unit}</span>}</div>{error&&<small id={id+'-err'} className="wb-field-error">{error}</small>}</div>
}
export function Select<T extends string>({label,value,onChange,options,disabled}:{label:string;value:T;onChange:(v:T)=>void;options:readonly (readonly [T,string])[];disabled?:boolean}) {
  const id=useId()
  return <div className="wb-field"><label htmlFor={id}>{label}</label><div className="wb-select-wrap"><select id={id} value={value} onChange={e=>onChange(e.target.value as T)} disabled={disabled}>{options.map(([v,name])=><option value={v} key={v}>{name}</option>)}</select><ChevronDown size={14}/></div></div>
}
export function DataList({rows}:{rows:[string,ReactNode][]}) {
  return <dl className="wb-dl">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
export function Modal({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  const closeRef=useRef(onClose);closeRef.current=onClose
  const id=useId()
  useEffect(()=>{
    const el=ref.current
    if(!el)return
    const before=document.activeElement as HTMLElement|null
    el.showModal()
    return ()=>{el.close();before?.focus()}
  },[])
  return <dialog ref={ref} className={'wb-dialog'+(wide?' wb-wide':'')} onCancel={e=>{e.preventDefault();closeRef.current()}} onClick={e=>{if(e.target===ref.current){const box=ref.current!.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)onClose()}}} aria-labelledby={id}><div className="wb-dialog-title"><h2 id={id}>{title}</h2><IconButton label="Close dialog" onClick={onClose}><X size={18}/></IconButton></div>{children}</dialog>
}
export type EditorProps = {design:Design;onChange:(d:Design)=>void;onError:(msg:string)=>void}
