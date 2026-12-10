/**
 * Money River — Sankey Money Flow Chart, a free piece by Code and Chill.
 * Full Saffra app, every page: https://codeandchill.store/templates/saffra?utm_source=21st&utm_medium=code
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import "./money-river.css";

/* Saffra money river: a three-column flow (Sankey) of where money came from,
   which bucket it went to and what it was spent on. Switching the period
   morphs every ribbon to its new geometry; hover or focus a node to trace it.

   VoltTwin port: the studio has no Tailwind or shadcn, so the utility classes are
   rewritten as plain CSS (money-river.css) with the same layout maths, animations and
   interactions. Two additions keep it usable for non-money quantities:
   - a source may list its explicit bucket split in `to` (energy cannot be spread
     proportionally across every bucket the way the original spreads income);
   - values are formatted by `format`, `minValue` sets the hide-below threshold, and
     `summary` / `controls` customise the three summary boxes and the header. */

export interface RiverSource { id: string; label: string; value: number; color: string; to?: Record<string, number> }
export interface RiverBucket { id: string; label: string; color: string }
export interface RiverCategory { id: string; label: string; bucket: string; value: number }
export interface RiverPeriod { id: string; label: string; sources: RiverSource[]; categories: RiverCategory[] }

export interface RiverPick { id: string; label: string; col: 0 | 1 | 2; value: number }

export interface SaffraMoneyRiverProps {
  periods?: RiverPeriod[];
  /** the middle column; money left over flows into the last bucket */
  buckets?: RiverBucket[];
  defaultPeriod?: string;
  title?: string;
  subtitle?: string;
  currency?: string;
  locale?: string;
  height?: number;
  className?: string;
  onPick?: (node: RiverPick) => void;
  /** formats every value (defaults to the currency formatter) */
  format?: (v: number) => string;
  /** flows at or below this value are hidden (defaults to 0.5) */
  minValue?: number;
  /** replaces the In / Out / Kept boxes */
  summary?: (period: RiverPeriod, totals: { income: number; spend: number }) => { k: string; v: string }[];
  /** accessible name of the period switcher */
  periodLabel?: string;
  /** extra controls shown beside the period switcher */
  controls?: ReactNode;
}

interface FlowNode { id: string; label: string; value: number; col: 0 | 1 | 2; color: string }
interface FlowLink { from: string; to: string; value: number; color: string }
interface Geo {
  total: number;
  nodes: Record<string, { y: number; h: number; v: number }>;
  links: { sy: number; ty: number; w: number; v: number }[];
}

const C = (n: number) => `var(--saffra-c${n})`;

const DEFAULT_BUCKETS: RiverBucket[] = [
  { id: "needs", label: "Needs", color: C(2) },
  { id: "wants", label: "Wants", color: C(4) },
  { id: "work", label: "Studio", color: C(1) },
  { id: "future", label: "Future", color: C(3) },
];

const src = (clients: number, teo: number, other: number): RiverSource[] => [
  { id: "clients", label: "Client work", value: clients, color: C(1) },
  { id: "teo", label: "Teo’s share", value: teo, color: C(5) },
  { id: "other", label: "Interest & refunds", value: other, color: C(6) },
];
const cats = (v: number[]): RiverCategory[] =>
  [
    ["home", "Home & rent", "needs"], ["groceries", "Groceries", "needs"], ["transport", "Transport", "needs"],
    ["health", "Health", "needs"], ["eating", "Eating out", "wants"], ["fun", "Fun & shopping", "wants"],
    ["travel", "Travel", "wants"], ["subs", "Subscriptions", "wants"], ["studio", "Studio costs", "work"],
    ["tax", "Tax paid", "future"], ["pots", "Into pots", "future"],
  ].map(([id, label, bucket], i) => ({ id: id!, label: label!, bucket: bucket!, value: v[i] ?? 0 }));

const DEFAULT_PERIODS: RiverPeriod[] = [
  { id: "month", label: "Month", sources: src(6200, 1450, 85), categories: cats([1650, 520, 140, 90, 310, 260, 0, 62, 780, 1400, 900]) },
  { id: "quarter", label: "Quarter", sources: src(16800, 4350, 240), categories: cats([4950, 1580, 410, 260, 980, 840, 1450, 186, 2400, 3900, 2700]) },
  { id: "year", label: "Year", sources: src(58400, 17400, 920), categories: cats([19800, 6240, 1720, 1080, 3900, 3600, 6800, 744, 9600, 15200, 9000]) },
];

function build(p: RiverPeriod, buckets: RiverBucket[]) {
  const income = p.sources.reduce((s, x) => s + x.value, 0);
  const spend = p.categories.reduce((s, x) => s + x.value, 0);
  const total = Math.max(income, spend);
  const last = buckets[buckets.length - 1]?.id ?? "";
  const sources = [...p.sources, { id: "__balance", label: "From balance", value: Math.max(0, spend - income), color: C(6) } as RiverSource];
  const categories = [...p.categories, { id: "__kept", label: "Left in accounts", bucket: last, value: Math.max(0, income - spend) }];
  const bucketVal: Record<string, number> = {};
  buckets.forEach((b) => { bucketVal[b.id] = 0; });
  categories.forEach((c) => { bucketVal[c.bucket] = (bucketVal[c.bucket] ?? 0) + c.value; });
  const colorOf = (b: string) => buckets.find((x) => x.id === b)?.color ?? C(6);
  const nodes: FlowNode[] = [
    ...sources.map((s) => ({ id: s.id, label: s.label, value: s.value, col: 0 as const, color: s.color })),
    ...buckets.map((b) => ({ id: b.id, label: b.label, value: bucketVal[b.id] ?? 0, col: 1 as const, color: b.color })),
    ...categories.map((c) => ({ id: c.id, label: c.label, value: c.value, col: 2 as const, color: colorOf(c.bucket) })),
  ];
  const links: FlowLink[] = [];
  sources.forEach((s) => buckets.forEach((b) => links.push({
    from: s.id, to: b.id, color: s.color,
    value: s.to ? s.to[b.id] ?? 0 : total ? (s.value * (bucketVal[b.id] ?? 0)) / total : 0,
  })));
  categories.forEach((c) => links.push({ from: c.bucket, to: c.id, value: c.value, color: colorOf(c.bucket) }));
  return { nodes, links, total, income, spend };
}

const GAP = 8;
function layout(nodes: FlowNode[], links: FlowLink[], H: number, min: number): Geo {
  const cols = [0, 1, 2].map((c) => nodes.filter((n) => n.col === c));
  const total = Math.max(1, ...cols.map((c) => c.reduce((s, n) => s + n.value, 0)));
  const maxCount = Math.max(...cols.map((c) => c.filter((n) => n.value > min).length));
  const k = (H - GAP * Math.max(0, maxCount - 1)) / total;
  const g: Geo = { nodes: {}, links: [], total };
  cols.forEach((col) => {
    const live = col.filter((n) => n.value > min);
    let y = (H - (live.reduce((s, n) => s + n.value * k, 0) + GAP * Math.max(0, live.length - 1))) / 2;
    col.forEach((n) => {
      const h = n.value > min ? n.value * k : 0;
      g.nodes[n.id] = { y, h, v: n.value };
      y += h + (h ? GAP : 0);
    });
  });
  const idx = (id: string) => nodes.findIndex((n) => n.id === id);
  const order = links.map((l, i) => ({ l, i }));
  const outOff: Record<string, number> = {};
  const inOff: Record<string, number> = {};
  const sy: number[] = [];
  const ty: number[] = [];
  [...order].sort((a, b) => idx(a.l.from) - idx(b.l.from) || idx(a.l.to) - idx(b.l.to)).forEach(({ l, i }) => {
    const o = outOff[l.from] ?? 0; sy[i] = (g.nodes[l.from]?.y ?? 0) + o; outOff[l.from] = o + l.value * k;
  });
  [...order].sort((a, b) => idx(a.l.to) - idx(b.l.to) || idx(a.l.from) - idx(b.l.from)).forEach(({ l, i }) => {
    const o = inOff[l.to] ?? 0; ty[i] = (g.nodes[l.to]?.y ?? 0) + o; inOff[l.to] = o + l.value * k;
  });
  g.links = links.map((l, i) => ({ sy: sy[i] ?? 0, ty: ty[i] ?? 0, w: l.value * k, v: l.value }));
  return g;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: Geo, b: Geo, t: number): Geo => ({
  total: lerp(a.total, b.total, t),
  nodes: Object.fromEntries(Object.entries(b.nodes).map(([id, n]) => {
    const o = a.nodes[id] ?? n;
    return [id, { y: lerp(o.y, n.y, t), h: lerp(o.h, n.h, t), v: lerp(o.v, n.v, t) }];
  })),
  links: b.links.map((l, i) => {
    const o = a.links[i] ?? l;
    return { sy: lerp(o.sy, l.sy, t), ty: lerp(o.ty, l.ty, t), w: lerp(o.w, l.w, t), v: lerp(o.v, l.v, t) };
  }),
});
const expoInOut = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** pushes stacked labels apart so no two overlap, staying inside [0, max] */
function relax(items: { id: string; c: number; h: number }[], max: number) {
  const list = [...items].sort((a, b) => a.c - b.c);
  const tops = list.map((p) => p.c - p.h / 2);
  for (let i = 1; i < list.length; i++) tops[i] = Math.max(tops[i]!, tops[i - 1]! + list[i - 1]!.h + 2);
  for (let i = list.length - 1; i >= 0; i--) {
    const lim = i === list.length - 1 ? max - list[i]!.h : tops[i + 1]! - list[i]!.h - 2;
    tops[i] = Math.max(0, Math.min(tops[i]!, lim));
  }
  return Object.fromEntries(list.map((p, i) => [p.id, tops[i]!]));
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function SaffraMoneyRiver({
  periods = DEFAULT_PERIODS,
  buckets = DEFAULT_BUCKETS,
  defaultPeriod,
  title = "Money river",
  subtitle = "Where it came from, and where it went",
  currency = "EUR",
  locale = "en-IE",
  height = 360,
  className = "",
  onPick,
  format,
  minValue = 0.5,
  summary,
  periodLabel = "Period",
  controls,
}: SaffraMoneyRiverProps) {
  const [periodId, setPeriodId] = useState(defaultPeriod ?? periods[0]?.id ?? "");
  const period = periods.find((p) => p.id === periodId) ?? periods[0]!;
  const data = useMemo(() => build(period, buckets), [period, buckets]);
  const { nodes, links } = data;
  const reduced = useReducedMotion();

  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [geo, setGeo] = useState<Geo | null>(null);
  const geoRef = useRef<Geo | null>(null);
  const [pour, setPour] = useState(0);
  const [hover, setHover] = useState<{ kind: "node" | "link"; id: string | number } | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; sub: string } | null>(null);
  const clipId = `saffra-river-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const money = useMemo(() => new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }), [locale, currency]);
  const fmt = format ?? ((v: number) => money.format(Math.round(v) + 0));
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  const padT = 6;
  const H = height - padT * 2;
  const narrow = w > 0 && w < 560;
  const L = narrow ? 78 : 128;
  // Wider right gutter than the original: category names here are longer than the original category names.
  const R = narrow ? 118 : 240;
  const NW = 10;
  const inner = Math.max(150, w - L - R);
  const xs = [L, L + inner / 2 - NW / 2, L + inner - NW];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e) setW(Math.round(e.contentRect.width)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // a new period: morph every node and ribbon from where it is now
  useEffect(() => {
    const next = layout(nodes, links, H, minValue);
    const prev = geoRef.current;
    if (!prev || reduced) { geoRef.current = next; setGeo(next); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 900);
      const g = t >= 1 ? next : mix(prev, next, expoInOut(t));
      geoRef.current = g;
      setGeo(g);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [nodes, links, H, reduced, minValue]);

  // entrance: a clip sweeps left to right and pours the ribbons in
  useEffect(() => {
    if (reduced) { setPour(1); return; }
    let raf = 0;
    const t0 = performance.now() + 250;
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - t0) / 1400));
      setPour(easeInOut(t));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  const active = hover ?? (pinned ? { kind: "node" as const, id: pinned } : null);
  const lit = useMemo(() => {
    if (!active) return null;
    const ln = new Set<number>();
    const nd = new Set<string>();
    const colOf = (id: string) => nodes.find((x) => x.id === id)?.col;
    if (active.kind === "link") {
      const l = links[active.id as number];
      if (l) { ln.add(active.id as number); nd.add(l.from); nd.add(l.to); }
    } else {
      const id = active.id as string;
      nd.add(id);
      links.forEach((l, i) => { if (l.from === id || l.to === id) { ln.add(i); nd.add(l.from); nd.add(l.to); } });
      const col = colOf(id);
      if (col === 2) {
        const b = links.find((l) => l.to === id)?.from;
        links.forEach((l, i) => { if (l.to === b && l.value > minValue) { ln.add(i); nd.add(l.from); } });
      }
      if (col === 0) {
        links.forEach((l, i) => {
          if (colOf(l.from) === 1 && links.some((m) => m.from === id && m.to === l.from && m.value > minValue)) { ln.add(i); nd.add(l.to); }
        });
      }
    }
    return { ln, nd };
  }, [active, links, nodes, minValue]);

  const showTip = (e: ReactPointerEvent, t: string, sub: string) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setTip({ x: e.clientX - r.left, y: e.clientY - r.top, title: t, sub });
  };
  const name = (id: string) => nodes.find((n) => n.id === id)?.label ?? id;
  const pick = (n: FlowNode) => {
    setPinned((p) => (p === n.id ? null : n.id));
    onPick?.({ id: n.id, label: n.label, col: n.col, value: n.value });
  };

  // label positions: side columns relax so none overlap, the middle sits on its node
  const labelTop = useMemo(() => {
    if (!geo) return {} as Record<string, number>;
    const side = (col: 0 | 1 | 2, h: number) =>
      relax(nodes.filter((n) => n.col === col && (geo.nodes[n.id]?.v ?? 0) > minValue).map((n) => {
        const q = geo.nodes[n.id]!;
        return { id: n.id, c: padT + q.y + q.h / 2, h };
      }), height);
    // Middle pills are relaxed too, so two thin buckets side by side do not overlap.
    return { ...side(0, narrow ? 30 : 36), ...side(1, 28), ...side(2, 18) };
  }, [geo, nodes, height, narrow, minValue]);

  const ribbon = (i: number, l: FlowLink) => {
    const q = geo?.links[i];
    const a = nodes.find((n) => n.id === l.from);
    const b = nodes.find((n) => n.id === l.to);
    if (!q || !a || !b || q.w < 0.2) return "";
    const x1 = xs[a.col]! + NW, x2 = xs[b.col]!, mx = (x1 + x2) / 2;
    const y1 = padT + q.sy, y2 = padT + q.ty, ww = q.w;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2} L${x2},${y2 + ww} C${mx},${y2 + ww} ${mx},${y1 + ww} ${x1},${y1 + ww} Z`;
  };

  const kept = data.income - data.spend;
  const boxes = summary ? summary(period, { income: data.income, spend: data.spend }) : [
    { k: "In", v: fmt(data.income) },
    { k: "Out", v: fmt(data.spend) },
    { k: kept >= 0 ? "Kept" : "From balance", v: fmt(Math.abs(kept)) },
  ];

  return (
    <section className={`saffra-river mr ${className}`}>
      <header className="mr-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
        <div className="mr-controls">
          {controls}
          <div className="mr-switch" role="group" aria-label={periodLabel}>
            {periods.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === period.id} onClick={() => { setPeriodId(p.id); setPinned(null); }}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <dl className="mr-sum">
        {boxes.map((s) => (
          <div key={s.k}>
            <dt>{s.k}</dt>
            <dd>{s.v}</dd>
          </div>
        ))}
      </dl>

      <p className="mr-swipe" aria-hidden="true">Swipe sideways to follow the flows →</p>
      <div className="mr-scroll">
      <div ref={box} className="mr-box" style={{ height }} onPointerLeave={() => { setHover(null); setTip(null); }}>
        <svg width={w} height={height} viewBox={`0 0 ${w || 1} ${height}`} role="img" aria-label={`${title} for ${period.label}: ${boxes.map((b) => `${b.k} ${b.v}`).join(", ")}`}>
          <defs>
            <clipPath id={clipId}><rect x="0" y="0" width={w * pour} height={height} /></clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {links.map((l, i) => (
              <path
                key={i}
                d={ribbon(i, l)}
                fill={l.color}
                className="mr-ribbon"
                style={{ opacity: lit ? (lit.ln.has(i) ? 0.62 : 0.08) : 0.32 }}
                onPointerEnter={() => setHover({ kind: "link", id: i })}
                onPointerMove={(e) => {
                  const v = geo?.links[i]?.v ?? l.value;
                  showTip(e, `${name(l.from)} → ${name(l.to)}`, `${fmt(v)} · ${pct(v / (geo?.total || 1))} of the total`);
                }}
              />
            ))}
          </g>
          {nodes.map((n, i) => {
            const q = geo?.nodes[n.id];
            return (
              <rect
                key={n.id}
                className="saffra-river-node mr-node"
                x={xs[n.col]}
                y={padT + (q?.y ?? 0)}
                width={NW}
                height={Math.max(0, q?.h ?? 0)}
                rx={NW / 2}
                fill={n.color}
                style={{ opacity: lit && !lit.nd.has(n.id) ? 0.3 : 1, animationDelay: `${i * 25}ms` }}
                onPointerEnter={() => setHover({ kind: "node", id: n.id })}
                onPointerMove={(e) => showTip(e, n.label, fmt(q?.v ?? n.value))}
                onClick={() => pick(n)}
              />
            );
          })}
        </svg>

        {geo && nodes.map((n, i) => {
          const q = geo.nodes[n.id];
          if (!q) return null;
          const on = q.v > minValue;
          const isLit = !lit || lit.nd.has(n.id);
          const value = n.col === 1 ? pct(q.v / (geo.total || 1)) : fmt(q.v);
          const top = labelTop[n.id] ?? 0;
          const left = n.col === 0 ? 0 : n.col === 1 ? xs[1]! + NW / 2 : xs[2]! + NW + 8;
          return (
            <button
              key={n.id}
              type="button"
              aria-label={`${n.label}: ${fmt(n.value)}`}
              aria-pressed={pinned === n.id}
              tabIndex={on ? 0 : -1}
              onPointerEnter={() => { setHover({ kind: "node", id: n.id }); setTip(null); }}
              onFocus={() => setHover({ kind: "node", id: n.id })}
              onBlur={() => setHover(null)}
              onClick={() => pick(n)}
              className={`saffra-river-label mr-label mr-col${n.col}`}
              data-dim={!isLit}
              style={{
                visibility: on ? "visible" : "hidden",
                transform: n.col === 1 ? `translate(${left}px, ${top}px) translateX(-50%)` : `translate(${left}px, ${top}px)`,
                width: n.col === 0 ? L - 14 : undefined,
                animationDelay: `${700 + i * 30}ms`,
              }}
            >
              {n.col === 1 ? (
                <>
                  <i style={{ background: n.color }} aria-hidden />
                  {n.label}
                  <b>{value}</b>
                </>
              ) : n.col === 0 ? (
                <>
                  <span>{n.label}</span>
                  <b>{value}</b>
                </>
              ) : (
                <>
                  <span>{n.label}</span>
                  <b>{value}</b>
                </>
              )}
            </button>
          );
        })}

        {tip && (
          <span role="presentation" className="mr-tip" style={{ left: Math.max(90, Math.min(w - 90, tip.x)), top: Math.max(0, tip.y - 62) }}>
            <b>{tip.title}</b>
            <small>{tip.sub}</small>
          </span>
        )}
      </div>
      </div>
    </section>
  );
}

export default SaffraMoneyRiver;
