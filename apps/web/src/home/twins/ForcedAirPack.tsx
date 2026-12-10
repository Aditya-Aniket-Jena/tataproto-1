// Ported from testing_component/src/components (react-isokit 0.6.0). The home page credits
// react-isokit in its footer, so the per-figure credit link is turned off.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
  Box,
  Cursor,
  curve,
  front,
  Glow,
  Plate,
  Press,
  path,
  playSound,
  project,
  Ripple,
  Signal,
  useDemoTap,
  type Vec3,
} from "react-isokit";
import { Callout } from "react-isokit/drafting";

type Phase = "idle" | "cooling" | "passive";

const BASE = { x: 0, y: 0, z: 0, w: 218, d: 144, h: 8 };
const PLATE = { x: 14, y: 22, z: BASE.h, w: 128, d: 64, h: 4 };
const PACK = { x: 18, y: 26, z: PLATE.z + PLATE.h, w: 120, d: 56, h: 30 };
const BMS_BAR = {
  x: 24,
  y: 28,
  z: PACK.z + PACK.h,
  w: 108,
  d: 9,
  h: 4.5,
};
const FLANK = PACK.y + PACK.d;

const INLET = { x: 99, z: 26 };
const GAP = 8;
const NOZZLE = {
  x: INLET.x - 10,
  y: FLANK + GAP,
  z: INLET.z - 8,
  w: 20,
  d: 6,
  h: 16,
};
const BLOWER = {
  x: INLET.x - 11,
  y: NOZZLE.y + NOZZLE.d,
  z: INLET.z - 9,
  w: 26,
  d: 14,
  h: 18,
};
const LATCH = {
  x: INLET.x - 3,
  y: NOZZLE.y + 0.8,
  z: NOZZLE.z + NOZZLE.h,
  w: 6,
  d: 10,
  h: 1.8,
};
const LATCH_LIFT = { y: 2, z: 1.5 };
const DUCT_FIT = {
  x: BLOWER.x,
  y: NOZZLE.y,
  z: BLOWER.z,
  w: BLOWER.w,
  d: NOZZLE.d + BLOWER.d,
  h: BLOWER.h + LATCH.h + LATCH_LIFT.z,
};

const CABLE = { x: 110, z: 21 };
const EXIT: Vec3 = [CABLE.x, BLOWER.y + BLOWER.d, CABLE.z];
const TAIL = path([EXIT, [CABLE.x, EXIT[1] + GAP + 4, CABLE.z]]);

const PLINTH = { x: 158, y: 18, z: BASE.h, w: 50, d: 28, h: 4 };
const ANCHORS = [
  [3.4, 3.4],
  [PLINTH.w - 3.4, 3.4],
  [3.4, PLINTH.d - 3.4],
  [PLINTH.w - 3.4, PLINTH.d - 3.4],
] as const;
const CONSOLE = {
  x: 162,
  y: 22,
  z: PLINTH.z + PLINTH.h,
  w: 42,
  d: 20,
  h: 70,
};
const CAP = {
  x: 159,
  y: 19,
  z: CONSOLE.z + CONSOLE.h,
  w: 48,
  d: 26,
  h: 5,
};
const GLAND: Vec3 = [183, CONSOLE.y + CONSOLE.d, CONSOLE.z + 3];
const GROUND = BASE.h + 0.6;

const LEAD_POINTS: readonly Vec3[] = [
  [CABLE.x, EXIT[1] + 4, CABLE.z],
  ...curve(
    [CABLE.x, EXIT[1] + GAP + 4, CABLE.z],
    [CABLE.x, 133, CABLE.z - 4],
    [124, 134, GROUND],
    [146, 130, GROUND],
    20,
  ),
  ...curve(
    [146, 130, GROUND],
    [172, 124, GROUND],
    [GLAND[0], 86, GROUND],
    [GLAND[0], 54, GROUND],
    18,
  ),
  [GLAND[0], PLINTH.y + PLINTH.d + 1, PLINTH.z + PLINTH.h + 0.6],
  [GLAND[0], GLAND[1] + 1.5, GLAND[2] - 1],
  GLAND,
];
const LEAD = path(LEAD_POINTS);
const SIGNAL_PATH: readonly Vec3[] = [...LEAD_POINTS]
  .reverse()
  .concat([[CABLE.x, EXIT[1] - GAP, CABLE.z]]);

const [SEAT_X, SEAT_Y] = project(0, -GAP, 0);
const [LIFT_X, LIFT_Y] = project(0, LATCH_LIFT.y, LATCH_LIFT.z);
const SEAT_STYLE = {
  "--seat-x": `${SEAT_X}px`,
  "--seat-y": `${SEAT_Y}px`,
  "--lift-x": `${LIFT_X}px`,
  "--lift-y": `${LIFT_Y}px`,
} as CSSProperties;

const SEAT_MS = 380;
const SIGNAL_AT = SEAT_MS;
const SIGNAL_MS = 520;
const ARRIVE_MS = SIGNAL_AT + SIGNAL_MS;
const TIMING = {
  "--seat": `${SEAT_MS}ms`,
  "--arrive": `${ARRIVE_MS}ms`,
} as CSSProperties;

const COLS = [0, 1, 2, 3, 4, 5, 6] as const;
const CELLS = [0, 1, 2, 3, 4] as const;
const GUARD_PASS = 5;
const HEAD_CELL = GUARD_PASS - 1;
const BAR = { x: 8, y: 14.5, w: 7.2, h: 3.4, gap: 1.6 };
const SCREEN = { x: 4, y: 6, w: 34, h: 27 };
const BOLT = "M6 0L1 9h4.4L3 16l7-10H5.6L8 0z";

const READOUTS: Readonly<Record<Phase, string>> = {
  idle: "13S9P · 35 °C · dock blower",
  cooling: "Option A · 43.1 °C · 82.0 min",
  passive: "Baseline · 44.0 °C · 124.5 min",
};
const NEXT: Readonly<Record<Phase, Phase>> = {
  idle: "cooling",
  cooling: "passive",
  passive: "cooling",
};

const PLENUM_POINT: Vec3 = [INLET.x, FLANK, INLET.z];
const local = (x: number, z: number) => ({
  x: x - PACK.x,
  y: PACK.z + PACK.h - z,
});
const INLET_AT = local(INLET.x, INLET.z);
const CABLE_AT = {
  x: CABLE.x - BLOWER.x,
  y: BLOWER.z + BLOWER.h - CABLE.z,
};

const STYLES = `
.fig-forced-air-pack .vt-duct {
  transition: transform var(--seat) var(--ik-ease-move, cubic-bezier(0.22, 1, 0.36, 1));
}
.fig-forced-air-pack svg[data-cooling="true"] .vt-duct {
  transform: translate(var(--seat-x), var(--seat-y));
}
.fig-forced-air-pack svg[data-cooling="true"] .vt-latch {
  animation: vt-latch-snap var(--seat) var(--ik-ease, ease-out);
}
@keyframes vt-latch-snap {
  0%, 100% { transform: translate(0, 0); }
  50% { transform: translate(var(--lift-x), var(--lift-y)); }
}
.fig-forced-air-pack .vt-impeller {
  transform-origin: 0px 0px;
}
.fig-forced-air-pack svg[data-cooling="true"] .vt-impeller {
  animation: vt-impeller-spin 1.05s linear var(--arrive) infinite;
}
@keyframes vt-impeller-spin {
  to { transform: rotate(360deg); }
}
.fig-forced-air-pack .vt-linking {
  animation: vt-hide-linking 1ms linear var(--arrive) forwards;
}
@keyframes vt-hide-linking {
  to { opacity: 0; }
}
.fig-forced-air-pack .vt-cell {
  fill: transparent;
  stroke: currentColor;
  opacity: 0.35;
  transition: fill 220ms ease, opacity 220ms ease, stroke 220ms ease;
}
.fig-forced-air-pack svg[data-cooling="true"] .vt-cell[data-on="true"] {
  fill: var(--ik-live, currentColor);
  stroke: var(--ik-live, currentColor);
  opacity: 1;
  transition-delay: calc(var(--arrive) + var(--k, 0) * 85ms);
}
.fig-forced-air-pack svg[data-cooling="true"] .vt-cell[data-head="true"] {
  animation: vt-pulse 1.5s ease-in-out calc(var(--arrive) + 380ms) infinite;
}
@keyframes vt-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
.fig-forced-air-pack .vt-strip {
  fill: transparent;
  stroke: currentColor;
  opacity: 0.35;
  transition: fill 240ms ease, stroke 240ms ease, opacity 240ms ease;
}
.fig-forced-air-pack svg[data-cooling="true"] .vt-strip {
  fill: var(--ik-live, currentColor);
  stroke: var(--ik-live, currentColor);
  opacity: 1;
  transition-delay: var(--arrive);
}
.fig-forced-air-pack svg[data-cooling="true"] .vt-louver {
  stroke: var(--ik-live, currentColor);
  transition: stroke 240ms ease var(--arrive);
}
@media (prefers-reduced-motion: reduce) {
  .fig-forced-air-pack .vt-duct,
  .fig-forced-air-pack .vt-latch,
  .fig-forced-air-pack .vt-impeller,
  .fig-forced-air-pack .vt-cell {
    animation: none !important;
    transition-duration: 1ms !important;
  }
}
`;

function Impeller() {
  return (
    <g transform={front(INLET.x, BLOWER.y + BLOWER.d + 0.5, INLET.z)}>
      <circle className="ik-well" r={6.2} />
      <g className="vt-impeller ik-loop">
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <path
            key={deg}
            className="ik-detail"
            d="M0 -1.6C1.7 -2.4 2.3 -4.4 0.8 -5.6"
            transform={`rotate(${deg})`}
          />
        ))}
      </g>
      <circle className="ik-fill" r={1.5} />
    </g>
  );
}

export default function ForcedAirPack() {
  const [run, setRun] = useState<{ phase: Phase; step: number }>({
    phase: "idle",
    step: 0,
  });
  const stop = useRef(() => {});
  const timer = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      stop.current();
    },
    [],
  );

  const { phase, step } = run;
  const cooling = phase === "cooling";
  const toggle = (audible: boolean) => {
    const next = NEXT[phase];
    window.clearTimeout(timer.current);
    stop.current();
    if (audible && next === "cooling") {
      timer.current = window.setTimeout(() => {
        playSound("latch");
        stop.current = playSound("process");
        timer.current = window.setTimeout(() => {
          stop.current();
          stop.current = playSound("success");
        }, ARRIVE_MS - SEAT_MS);
      }, SEAT_MS);
    }
    if (audible && next === "passive") stop.current = playSound("whoosh");
    setRun({ phase: next, step: step === 1 ? 2 : 1 });
  };

  const demo = useDemoTap(
    () => {
      if (phase === "idle") toggle(false);
    },
    { delay: 1100 },
  );
  const press = () => {
    demo.dismiss();
    toggle(true);
  };

  return (
    <Plate
      {...demo.plate}
      credit={false}
      fig="Thermal Twin"
      name="13S9P forced-air pack"
      hint={cooling ? "Press for passive baseline" : "Press the blower duct"}
      readout={READOUTS[phase]}
      className="fig-forced-air-pack"
      style={TIMING}
      data-cooling={cooling}
      fit={[
        BASE,
        { ...PACK, z: 0, h: BMS_BAR.z + BMS_BAR.h },
        { ...CAP, z: 0, h: CAP.z + CAP.h },
        DUCT_FIT,
      ]}
      aspect={1.5}
      label="A cutaway 13S9P cylindrical battery module on a cold-plate test fixture, wired to a VoltTwin BMS solver console with a forced-air blower manifold waiting outside the intake plenum. Press the blower to latch it in; a control signal triggers forced airflow, spinning the impeller and bringing CC-CV charging inside the 90-minute, 45-degree guardrail."
    >
      <style>{STYLES}</style>
      <g ref={demo.ref}>
        <Box
          {...BASE}
          r={12}
          top={
            <>
              <path className="ik-detail" d="M8 16H148V92H8Z" />
              <path className="ik-detail" d="M11 19H145V89H11" />
              <path
                className="ik-detail"
                d={BOLT}
                transform="translate(192 98)"
              />
              {[
                [BASE.w - 10, 10],
                [BASE.w - 10, BASE.d - 10],
                [10, BASE.d - 10],
              ].map(([cx, cy]) => (
                <circle
                  key={`${cx}-${cy}`}
                  className="ik-fill"
                  cx={cx}
                  cy={cy}
                  r={1.6}
                />
              ))}
            </>
          }
        />

        <Box
          {...PLATE}
          r={5}
          top={[
            [4, 4],
            [PLATE.w - 4, 4],
            [4, PLATE.d - 4],
            [PLATE.w - 4, PLATE.d - 4],
          ].map(([cx, cy]) => (
            <circle
              key={`${cx}-${cy}`}
              className="ik-fill"
              cx={cx}
              cy={cy}
              r={0.9}
            />
          ))}
        />

        <Box
          {...PACK}
          r={8}
          top={
            <>
              <rect
                className="ik-well"
                x={6}
                y={14}
                width={108}
                height={37}
                rx={4}
              />
              {COLS.map((col) => {
                const x0 = 16 + col * 14;
                const x1 = 20 + col * 14;
                return (
                  <g key={col}>
                    <path className="ik-detail" d={`M${x0} 11V18.5`} />
                    <path className="ik-detail" d={`M${x0} 24L${x1} 39`} />
                    <circle className="ik-detail" cx={x0} cy={24} r={4.9} />
                    <circle className="ik-fill" cx={x0} cy={24} r={1.3} />
                    <Glow on={cooling && col >= 2 && col <= 5}>
                      <circle className="ik-detail" cx={x1} cy={39} r={4.9} />
                    </Glow>
                    <circle className="ik-fill" cx={x1} cy={39} r={1.3} />
                  </g>
                );
              })}
              <circle className="ik-live" cx={58} cy={24} r={2.2} />
            </>
          }
          front={
            <>
              <text className="ik-label" x={8} y={9.5} fontSize={5}>
                13S9P · INR21700
              </text>
              {CELLS.map((k) => (
                <g key={k} style={{ "--k": k } as CSSProperties}>
                  <Glow on={cooling && k < GUARD_PASS} className="vt-lit">
                    <rect
                      className="vt-cell ik-loop"
                      data-on={k < GUARD_PASS}
                      data-head={k === HEAD_CELL}
                      x={BAR.x + k * (BAR.w + BAR.gap)}
                      y={BAR.y}
                      width={BAR.w}
                      height={BAR.h}
                      rx={0.9}
                    />
                  </Glow>
                </g>
              ))}
              <path className="ik-detail" d="M8 23.5H54" />
              <rect
                className="ik-detail"
                x={58}
                y={8}
                width={6}
                height={16}
                rx={1.5}
              />
              <rect
                className="ik-detail"
                x={INLET_AT.x - 11}
                y={INLET_AT.y - 9}
                width={22}
                height={18}
                rx={4}
              />
              <circle
                className="ik-well"
                cx={INLET_AT.x}
                cy={INLET_AT.y}
                r={6.4}
              />
              <path
                className="ik-detail"
                d={`M${INLET_AT.x - 5.5} ${INLET_AT.y}H${INLET_AT.x + 5.5}M${INLET_AT.x} ${INLET_AT.y - 5.5}V${INLET_AT.y + 5.5}`}
              />
              {[
                [-8.5, -6.5],
                [8.5, -6.5],
                [-8.5, 6.5],
                [8.5, 6.5],
              ].map(([dx, dy]) => (
                <circle
                  key={`${dx}-${dy}`}
                  className="ik-fill"
                  cx={INLET_AT.x + dx}
                  cy={INLET_AT.y + dy}
                  r={0.65}
                />
              ))}
            </>
          }
          side={
            <>
              <rect
                className="ik-well"
                x={10}
                y={6}
                width={36}
                height={18}
                rx={3}
              />
              <Glow on={cooling} className="vt-lit">
                <g>
                  {[0, 1, 2, 3].map((k) => (
                    <path
                      key={k}
                      className="ik-detail vt-louver"
                      d={`M13 ${10 + k * 3.5}H43`}
                    />
                  ))}
                </g>
              </Glow>
              <path className="ik-detail" d={`M8 ${PACK.h - 3.5}H${PACK.d - 8}`} />
            </>
          }
        />

        <Box
          {...BMS_BAR}
          r={2.5}
          top={
            <>
              <path
                className="ik-detail"
                d={`M6 ${BMS_BAR.d / 2}H${BMS_BAR.w - 6}`}
              />
              {[18, 46, 74, 94].map((cx) => (
                <circle
                  key={cx}
                  className="ik-fill"
                  cx={cx}
                  cy={BMS_BAR.d / 2}
                  r={0.9}
                />
              ))}
            </>
          }
        />

        <Box
          {...PLINTH}
          r={4}
          top={ANCHORS.map(([cx, cy]) => (
            <g key={`${cx}-${cy}`}>
              <circle className="ik-detail" cx={cx} cy={cy} r={1.5} />
              <circle className="ik-fill" cx={cx} cy={cy} r={0.6} />
            </g>
          ))}
        />
        <Box
          {...CONSOLE}
          r={5}
          front={
            <>
              <rect
                className="ik-screen"
                x={SCREEN.x}
                y={SCREEN.y}
                width={SCREEN.w}
                height={SCREEN.h}
                rx={3}
              />
              <g
                key={`sub-${step}`}
                className="ik-enter"
                style={{ animationDelay: `${cooling ? ARRIVE_MS : 0}ms` }}
              >
                <text
                  className="ik-screen-text ik-dim"
                  x={SCREEN.x + 3.5}
                  y={SCREEN.y + 8}
                  fontSize={5.1}
                >
                  {cooling
                    ? "82.0m · PASS"
                    : phase === "passive"
                      ? "124.5m · DERATE"
                      : "1C CC-CV · 35°C"}
                </text>
              </g>
              <Glow>
                <g key={`main-${step}`}>
                  {cooling ? (
                    <>
                      <text
                        className="ik-screen-text vt-linking"
                        x={SCREEN.x + 3.5}
                        y={SCREEN.y + 20}
                        fontSize={6.8}
                      >
                        solving
                      </text>
                      <g
                        className="ik-enter"
                        style={{ animationDelay: `${ARRIVE_MS}ms` }}
                      >
                        <text
                          className="ik-screen-text"
                          x={SCREEN.x + 3.5}
                          y={SCREEN.y + 20}
                          fontSize={7.6}
                        >
                          43.1 °C
                        </text>
                      </g>
                    </>
                  ) : (
                    <g className="ik-enter">
                      <text
                        className="ik-screen-text"
                        x={SCREEN.x + 3.5}
                        y={SCREEN.y + 20}
                        fontSize={7.6}
                      >
                        {phase === "passive" ? "44.0 °C" : "ready"}
                      </text>
                    </g>
                  )}
                </g>
              </Glow>
              <Glow on={cooling} className="vt-lit">
                <rect
                  className="vt-strip"
                  x={7}
                  y={37}
                  width={28}
                  height={3}
                  rx={1.5}
                />
              </Glow>
              <rect
                className="ik-detail"
                x={8}
                y={44}
                width={26}
                height={13}
                rx={3}
              />
              <path
                className="ik-detail"
                d="M11 53.5Q16 46.5 22 49.5T31 54"
              />
              <text className="ik-label" x={7} y={63} fontSize={4.8}>
                OPT-A · 10.9 KG
              </text>
              <circle
                className="ik-well"
                cx={GLAND[0] - CONSOLE.x}
                cy={CONSOLE.h - 3}
                r={2.2}
              />
            </>
          }
          side={
            <>
              <rect
                className="ik-well"
                x={5}
                y={20}
                width={10}
                height={18}
                rx={2.5}
              />
              {Array.from({ length: 4 }, (_, k) => (
                <path key={k} className="ik-detail" d={`M5 ${52 + k * 3}h10`} />
              ))}
            </>
          }
        />
        <Box
          {...CAP}
          r={6}
          top={
            <circle className="ik-detail" cx={CAP.w / 2} cy={CAP.d / 2} r={5} />
          }
        />

        <path className="ik-line" d={LEAD} />
        <g className="vt-duct" style={SEAT_STYLE}>
          <Press
            label={
              cooling
                ? "Undock forced-air blower (passive baseline)"
                : "Dock forced-air blower (Option A)"
            }
            material="metal"
            onPress={press}
            data-hot={!cooling}
          >
            <g>
              <Box
                {...NOZZLE}
                r={3.5}
                side={
                  <path className="ik-detail" d={`M2 2.5v${NOZZLE.h - 5}`} />
                }
              />
              <Box
                {...BLOWER}
                r={4}
                top={
                  <rect
                    className="ik-detail"
                    x={4}
                    y={3.5}
                    width={BLOWER.w - 8}
                    height={7}
                    rx={2}
                  />
                }
                front={
                  <circle
                    className="ik-well"
                    cx={CABLE_AT.x}
                    cy={CABLE_AT.y}
                    r={2}
                  />
                }
                side={Array.from({ length: 4 }, (_, k) => (
                  <path
                    key={k}
                    className="ik-detail"
                    d={`M${3 + k * 2.6} 3.5v11`}
                  />
                ))}
              />
              <g className="vt-latch">
                <Box
                  {...LATCH}
                  r={1.1}
                  top={
                    <path
                      className="ik-detail"
                      d={`M${LATCH.w / 2} 1.6v${LATCH.d - 4}`}
                    />
                  }
                />
              </g>
              <Impeller />
            </g>
          </Press>
          {phase === "idle" &&
          demo.phase !== "aim" &&
          demo.phase !== "press" ? (
            <Ripple {...DUCT_FIT} z={BLOWER.z + BLOWER.h} r={3.5} />
          ) : null}
          <path className="ik-line" d={TAIL} />
        </g>

        {cooling ? (
          <Signal
            key={step}
            points={SIGNAL_PATH}
            delay={SIGNAL_AT}
            duration={SIGNAL_MS}
          />
        ) : null}
        <Callout
          at={PLENUM_POINT}
          dx={15}
          dy={26}
          label={
            cooling
              ? "plenum · forced air 82m"
              : phase === "passive"
                ? "plenum · passive derate"
                : "plenum · open"
          }
        />
        <Cursor
          at={[
            BLOWER.x + BLOWER.w / 2,
            BLOWER.y + BLOWER.d / 2,
            BLOWER.z + BLOWER.h,
          ]}
          phase={demo.phase}
        />
      </g>
    </Plate>
  );
}
