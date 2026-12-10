// Animated beam: a resting curve between two elements with a gradient pulse that travels along it.
// Adapted from Ballmac UI's Animated Beam (itself based on Magic UI's Animated Beam, MIT, Copyright (c) Magic UI).
// Changes for VoltTwin: no Tailwind or motion dependency, reduced motion read from matchMedia,
// optional `active`/`dim` states for hover highlighting.
import {type CSSProperties, type RefObject, useEffect, useId, useRef, useState, useSyncExternalStore} from 'react'

export type AnimatedBeamProps = {
  /** Positioned element that contains both endpoints. The beam's SVG covers it. */
  containerRef:RefObject<HTMLElement | null>
  fromRef:RefObject<HTMLElement | null>
  toRef:RefObject<HTMLElement | null>
  /** How far the curve bows, in pixels. Positive bends up. */
  curvature?:number
  reverse?:boolean
  /** Seconds for one pulse to travel the path. */
  duration?:number
  delay?:number
  repeatDelay?:number
  /** Pulse length as a fraction of the path. */
  pulseLength?:number
  /** Attach to the element edges instead of centres: 'x' uses left/right edges. */
  edge?:'x' | 'center'
  pathColor?:string
  pathWidth?:number
  pathOpacity?:number
  gradientStartColor?:string
  gradientStopColor?:string
  /** Highlighted (thicker, stronger) or dimmed beam. */
  active?:boolean
  dim?:boolean
  className?:string
  style?:CSSProperties
}

type Geometry = {width:number; height:number; d:string}
const easeInOut = (t:number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

const motionQuery = '(prefers-reduced-motion: reduce)'
function useReducedMotion() {
  return useSyncExternalStore(
    fn => {const m = window.matchMedia(motionQuery); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn)},
    () => window.matchMedia(motionQuery).matches,
    () => false,
  )
}

export default function AnimatedBeam({
  containerRef, fromRef, toRef, curvature = 0, reverse = false, duration = 3.5, delay = 0, repeatDelay = 0.8,
  pulseLength = 0.35, edge = 'center', pathColor = '#16353b', pathWidth = 2, pathOpacity = 0.1,
  gradientStartColor = '#14a99d', gradientStopColor = '#6483c1', active = false, dim = false, className, style,
}:AnimatedBeamProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gradientId = `vt-beam-${uid}`, glowId = `vt-beam-glow-${uid}`
  const reduceMotion = useReducedMotion()
  const svgRef = useRef<SVGSVGElement>(null), pulseRef = useRef<SVGPathElement>(null), glowRef = useRef<SVGPathElement>(null)
  const gradientRef = useRef<SVGLinearGradientElement>(null)
  const [geometry, setGeometry] = useState<Geometry>({width:0, height:0, d:''})

  // Measure both endpoints relative to the container and rebuild the curve on any resize.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const update = () => {
      const from = fromRef.current, to = toRef.current
      if (!from || !to) return
      const box = container.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect()
      const ltr = a.left <= b.left
      const sx = edge === 'x' ? (ltr ? a.right : a.left) - box.left : a.left - box.left + a.width / 2
      const ex = edge === 'x' ? (ltr ? b.left : b.right) - box.left : b.left - box.left + b.width / 2
      const sy = a.top - box.top + a.height / 2, ey = b.top - box.top + b.height / 2
      const d = edge === 'x'
        ? `M ${sx},${sy} C ${(sx + ex) / 2},${sy} ${(sx + ex) / 2},${ey} ${ex},${ey}`
        : `M ${sx},${sy} Q ${(sx + ex) / 2},${(sy + ey) / 2 - curvature} ${ex},${ey}`
      setGeometry(prev => prev.d === d && prev.width === box.width && prev.height === box.height ? prev : {width:box.width, height:box.height, d})
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(container)
    if (fromRef.current) observer.observe(fromRef.current)
    if (toRef.current) observer.observe(toRef.current)
    window.addEventListener('resize', update)
    return () => {observer.disconnect(); window.removeEventListener('resize', update)}
  }, [containerRef, fromRef, toRef, curvature, edge])

  // One rAF loop per beam: a dash slides along the path and the gradient follows it. Pauses off-screen.
  useEffect(() => {
    const svg = svgRef.current, pulse = pulseRef.current, glow = glowRef.current, gradient = gradientRef.current
    if (!svg || !pulse || !glow || !gradient || !geometry.d || reduceMotion) return
    if (typeof pulse.getTotalLength !== 'function') return
    const total = pulse.getTotalLength()
    if (!total) return
    const length = Math.min(Math.max(pulseLength, 0.05), 1), cycle = duration + repeatDelay
    const at = (fraction:number) => {
      const along = Math.min(Math.max(fraction, 0), 1) * total
      return pulse.getPointAtLength(reverse ? total - along : along)
    }
    let frame = 0, visible = true, start:number | null = null
    const paint = (now:number) => {
      start ??= now
      const elapsed = (now - start) / 1000 - delay
      const local = elapsed < 0 ? -1 : (elapsed % cycle) / duration
      if (local < 0 || local > 1) pulse.style.opacity = glow.style.opacity = '0'
      else {
        const head = easeInOut(local) * (1 + length), tail = head - length
        const offset = reverse ? String(-(1 - head)) : String(-tail)
        pulse.style.strokeDashoffset = glow.style.strokeDashoffset = offset
        pulse.style.opacity = '1'; glow.style.opacity = '0.5'
        const t = at(tail), h = at(head)
        gradient.setAttribute('x1', String(t.x)); gradient.setAttribute('y1', String(t.y))
        gradient.setAttribute('x2', String(h.x)); gradient.setAttribute('y2', String(h.y))
      }
      frame = requestAnimationFrame(paint)
    }
    const run = () => {cancelAnimationFrame(frame); if (visible && !document.hidden) frame = requestAnimationFrame(paint)}
    const io = new IntersectionObserver(([entry]) => {visible = entry?.isIntersecting ?? true; run()})
    io.observe(svg)
    document.addEventListener('visibilitychange', run)
    run()
    return () => {cancelAnimationFrame(frame); io.disconnect(); document.removeEventListener('visibilitychange', run)}
  }, [geometry.d, reduceMotion, duration, delay, repeatDelay, pulseLength, reverse])

  const dash = reduceMotion ? undefined : `${Math.min(Math.max(pulseLength, 0.05), 1)} 3`
  const width = active ? pathWidth * 1.5 : pathWidth
  return <svg ref={svgRef} aria-hidden="true" fill="none" width={geometry.width} height={geometry.height}
    viewBox={`0 0 ${geometry.width} ${geometry.height}`} className={className}
    style={{position:'absolute', top:0, left:0, overflow:'visible', pointerEvents:'none', opacity:dim ? 0.18 : 1, transition:'opacity .2s', ...style}}>
    <defs>
      <linearGradient ref={gradientRef} id={gradientId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={geometry.width} y2="0">
        <stop offset="0%" style={{stopColor:gradientStartColor, stopOpacity:0}}/>
        <stop offset="35%" style={{stopColor:gradientStartColor}}/>
        <stop offset="100%" style={{stopColor:gradientStopColor}}/>
      </linearGradient>
      <filter id={glowId} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={width * 1.5}/></filter>
    </defs>
    <path d={geometry.d} strokeWidth={width} strokeLinecap="round" style={{stroke:active ? gradientStartColor : pathColor, strokeOpacity:active ? 0.45 : pathOpacity}}/>
    <path ref={glowRef} d={geometry.d} pathLength={1} stroke={`url(#${gradientId})`} strokeWidth={width * 3} strokeLinecap="round" strokeDasharray={dash} filter={`url(#${glowId})`} style={{opacity:0}}/>
    <path ref={pulseRef} d={geometry.d} pathLength={1} stroke={`url(#${gradientId})`} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash} style={{opacity:reduceMotion ? 0.45 : 0}}/>
  </svg>
}
