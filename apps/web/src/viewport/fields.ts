import type {Cell, Design, Frame, Point, ViewField} from '@contracts'
import {Color} from 'three'

export const fieldNames: Record<ViewField,string> = {
  geometry:'Geometry', temperature:'Temperature', soc:'State of charge', voltage:'Cell voltage',
  current:'Branch current', topology:'Electrical groups', material:'Materials',
}
export const units: Partial<Record<ViewField,string>> = {temperature:'°C', soc:'%', voltage:'V', current:'A'}
const palette = ['#366a9c','#63a8ae','#ddd894','#efae65','#c65545']
export const gradient = 'linear-gradient(90deg,' + palette.join(',') + ')'
const ramp = palette.map(hex => new Color(hex))
const groupColours = ['#1f8b86','#5b78ab','#ae8361','#6b9775','#8a79a4','#3887a2','#af9271']

export function fieldValues(field:ViewField, frame:Frame|null):number[]|undefined {
  if (!frame) return undefined
  if (field === 'temperature') return frame.tempC
  if (field === 'voltage') return frame.cellV
  if (field === 'current') return frame.cellA
  if (field === 'soc') return frame.cellSoc.map(v => v*100)
}
export function fieldScale(values:number[]|undefined, manual?:Point):Point {
  if (manual && manual.every(Number.isFinite) && manual[0] < manual[1]) return manual
  let lo=Infinity, hi=-Infinity
  for (const value of values || []) if (Number.isFinite(value)) { lo=Math.min(lo,value); hi=Math.max(hi,value) }
  return hi >= lo ? [lo,hi] : [0,1]
}
export function fieldColor(out:Color, cell:Cell, design:Design, field:ViewField, value:number|undefined, range:Point) {
  if (field === 'topology') return out.set(groupColours[Math.abs(cell.group)%groupColours.length])
  if (field === 'geometry') {
    if (design.cell.chemistry.toLowerCase().includes('lfp') || design.cell.chemistry.toLowerCase().includes('phosphate')) return out.set('#69849b')
    return out.set(design.cell.shape === 'pouch' ? '#9dacb6' : '#318c82')
  }
  if (field === 'material') return out.set('#46899a')
  if (value === undefined || !Number.isFinite(value)) return out.set('#9ca9b2')
  const t = range[1] > range[0] ? Math.max(0,Math.min(1,(value-range[0])/(range[1]-range[0]))) : .5
  const coord = t * (ramp.length-1), i = Math.min(ramp.length-2, Math.floor(coord))
  return out.copy(ramp[i]).lerp(ramp[i+1],coord-i)
}
export function formatValue(field:ViewField,value:number):string {
  return value.toFixed(field === 'voltage' ? 3 : field === 'current' ? 2 : 1) + ' ' + (units[field] || '')
}

export function matchCellIds(design:Design,ids:string[]):boolean {
  if(!ids.length || ids.length!==design.cells.length)return false
  const unique=new Set(ids)
  return unique.size===ids.length && design.cells.every(cell=>unique.has(cell.id))
}
