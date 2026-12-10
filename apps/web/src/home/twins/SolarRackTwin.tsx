// Ported from testing_component/src/components (react-isokit 0.6.0). The home page credits
// react-isokit in its footer, so the per-figure credit link is turned off.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
  Box,
  Cursor,
  curve,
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

type Phase = "open" | "linked" | "inspect";

const BASE = { x: 0, y: 0, z: 0, w: 222, d: 146, h: 8 };
const RACK_PLINTH = { x: 16, y: 15, z: BASE.h, w: 120, d: 63, h: 5 };
const BACKPLANE = {
  x: 18,
  y: 16,
  z: RACK_PLINTH.z + RACK_PLINTH.h,
  w: 116,
  d: 10,
  h: 50,
};

const MOD_W = 53;
const MOD_D = 51;
const MOD_H = 20;
const BAY_Y = BACKPLANE.y + BACKPLANE.d;

const MOD_L1_A = { x: 20, y: BAY_Y, z: 13, w: MOD_W, d: MOD_D, h: MOD_H };
const MOD_L1_B = { x: 79, y: BAY_Y, z: 13, w: MOD_W, d: MOD_D, h: MOD_H };
const MID_SHELF = { x: 16, y: BAY_Y, z: 33, w: 120, d: 52, h: 4 };
const MOD_L2_A = { x: 20, y: BAY_Y, z: 37, w: MOD_W, d: MOD_D, h: MOD_H };

const GAP = 11;
const DRAWER = {
  x: 79,
  y: BAY_Y + GAP,
  z: 37,
  w: MOD_W,
  d: MOD_D,
  h: MOD_H,
};
const HANDLE_D = 3.5;
const HANDLE_L = {
  x: DRAWER.x + 4.5,
  y: DRAWER.y + DRAWER.d,
  z: DRAWER.z + 5,
  w: 3.6,
  d: HANDLE_D,
  h: 10,
};
const HANDLE_R = {
  x: DRAWER.x + DRAWER.w - 8.1,
  y: DRAWER.y + DRAWER.d,
  z: DRAWER.z + 5,
  w: 3.6,
  d: HANDLE_D,
  h: 10,
};
const CAM = {
  x: DRAWER.x + DRAWER.w / 2 - 4,
  y: DRAWER.y + DRAWER.d - 6,
  z: DRAWER.z + DRAWER.h,
  w: 8,
  d: 7,
  h: 2,
};
const CAM_LIFT = { y: 2.2, z: 1.6 };
const DRAWER_FIT = {
  x: DRAWER.x,
  y: DRAWER.y,
  z: DRAWER.z,
  w: DRAWER.w,
  d: DRAWER.d + HANDLE_D,
  h: DRAWER.h + CAM.h + CAM_LIFT.z,
};

const TOWER_PLINTH = { x: 158, y: 18, z: BASE.h, w: 52, d: 30, h: 4 };
const ANCHORS = [
  [3.4, 3.4],
  [TOWER_PLINTH.w - 3.4, 3.4],
  [3.4, TOWER_PLINTH.d - 3.4],
  [TOWER_PLINTH.w - 3.4, TOWER_PLINTH.d - 3.4],
] as const;
const TOWER = {
  x: 162,
  y: 22,
  z: TOWER_PLINTH.z + TOWER_PLINTH.h,
  w: 44,
  d: 22,
  h: 72,
};
const TOWER_CAP = {
  x: 159,
  y: 19,
  z: TOWER.z + TOWER.h,
  w: 50,
  d: 28,
  h: 5,
};

const RACK_GLAND: Vec3 = [
  128,
  RACK_PLINTH.y + RACK_PLINTH.d,
  RACK_PLINTH.z + 2.5,
];
const TOWER_GLAND: Vec3 = [184, TOWER.y + TOWER.d, TOWER.z + 3];
const GROUND = BASE.h + 0.6;

const LEAD_POINTS: readonly Vec3[] = [
  RACK_GLAND,
  [RACK_GLAND[0], RACK_GLAND[1] + 2, RACK_GLAND[2] - 1],
  ...curve(
    [RACK_GLAND[0], 82, GROUND],
    [RACK_GLAND[0], 114, GROUND],
    [142, 122, GROUND],
    [158, 120, GROUND],
    18,
  ),
  ...curve(
    [158, 120, GROUND],
    [176, 118, GROUND],
    [TOWER_GLAND[0], 84, GROUND],
    [TOWER_GLAND[0], 54, GROUND],
    18,
  ),
  [
    TOWER_GLAND[0],
    TOWER_PLINTH.y + TOWER_PLINTH.d + 1,
    TOWER_PLINTH.z + TOWER_PLINTH.h + 0.6,
  ],
  [TOWER_GLAND[0], TOWER_GLAND[1] + 1.5, TOWER_GLAND[2] - 1],
  TOWER_GLAND,
];
const LEAD = path(LEAD_POINTS);

const [SEAT_X, SEAT_Y] = project(0, -GAP, 0);
const [LIFT_X, LIFT_Y] = project(0, CAM_LIFT.y, CAM_LIFT.z);
const SEAT_STYLE = {
  "--seat-x": `${SEAT_X}px`,
  "--seat-y": `${SEAT_Y}px`,
  "--lift-x": `${LIFT_X}px`,
  "--lift-y": `${LIFT_Y}px`,
} as CSSProperties;

const SEAT_MS = 420;
const SIGNAL_AT = SEAT_MS;
const SIGNAL_MS = 520;
const ARRIVE_MS = SIGNAL_AT + SIGNAL_MS;
const TIMING = {
  "--seat": `${SEAT_MS}ms`,
  "--arrive": `${ARRIVE_MS}ms`,
} as CSSProperties;

const PRISM_ROWS = [8, 17.5, 27, 36.5] as const;
const PRISM_COLS = [7, 28] as const;
const LEDS = [0, 1, 2, 3] as const;
const SCREEN = { x: 4, y: 6, w: 36, h: 27 };
const SLOT_POINT: Vec3 = [
  DRAWER.x + DRAWER.w / 2,
  MID_SHELF.y + MID_SHELF.d,
  MID_SHELF.z + MID_SHELF.h,
];

const READOUTS: Readonly<Record<Phase, string>> = {
  open: "R1-L2-M2 · slide module in",
  linked: "2S2P · 102.4 V · 20.5 kWh",
  inspect: "inspect 16S4P · 51.2 V · 5.1 kWh",
};
const NEXT: Readonly<Record<Phase, Phase>> = {
  open: "linked",
  linked: "inspect",
  inspect: "linked",
};

const STYLES = `
.fig-solar-rack-twin .sr-drawer {
  transition: transform var(--seat) var(--ik-ease-move, cubic-bezier(0.22, 1, 0.36, 1));
}
.fig-solar-rack-twin svg[data-linked="true"] .sr-drawer {
  transform: translate(var(--seat-x), var(--seat-y));
}
.fig-solar-rack-twin svg[data-linked="true"] .sr-cam {
  animation: sr-cam-snap var(--seat) var(--ik-ease, ease-out);
}
@keyframes sr-cam-snap {
  0%, 100% { transform: translate(0, 0); }
  50% { transform: translate(var(--lift-x), var(--lift-y)); }
}
.fig-solar-rack-twin .sr-syncing {
  animation: sr-hide-syncing 1ms linear var(--arrive) forwards;
}
@keyframes sr-hide-syncing {
  to { opacity: 0; }
}
.fig-solar-rack-twin .sr-led {
  fill: transparent;
  stroke: currentColor;
  opacity: 0.35;
  transition: fill 220ms ease, stroke 220ms ease, opacity 220ms ease;
}
.fig-solar-rack-twin svg[data-linked="true"] .sr-led {
  fill: var(--ik-live, currentColor);
  stroke: var(--ik-live, currentColor);
  opacity: 1;
  transition-delay: calc(var(--arrive) + var(--m, 0) * 75ms);
}
.fig-solar-rack-twin .sr-strip {
  fill: transparent;
  stroke: currentColor;
  opacity: 0.35;
  transition: fill 240ms ease, stroke 240ms ease, opacity 240ms ease;
}
.fig-solar-rack-twin svg[data-linked="true"] .sr-strip {
  fill: var(--ik-live, currentColor);
  stroke: var(--ik-live, currentColor);
  opacity: 1;
  transition-delay: var(--arrive);
}
.fig-solar-rack-twin svg[data-linked="true"] .sr-bus {
  stroke: var(--ik-live, currentColor);
  animation: sr-bus-pulse 1.6s ease-in-out calc(var(--arrive) + 260ms) infinite;
}
@keyframes sr-bus-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.48; }
}
@media (prefers-reduced-motion: reduce) {
  .fig-solar-rack-twin .sr-drawer,
  .fig-solar-rack-twin .sr-cam,
  .fig-solar-rack-twin .sr-bus {
    animation: none !important;
    transition-duration: 1ms !important;
  }
}
`;

function ModuleFront({
  slot,
  modIndex,
  linked,
  rep = false,
}: {
  slot: string;
  modIndex: number;
  linked: boolean;
  rep?: boolean;
}) {
  return (
    <g style={{ "--m": modIndex } as CSSProperties}>
      {!rep ? (
        <>
          <rect
            className="ik-detail"
            x={3.5}
            y={4.5}
            width={2.8}
            height={11}
            rx={1}
          />
          <rect
            className="ik-detail"
            x={MOD_W - 6.3}
            y={4.5}
            width={2.8}
            height={11}
            rx={1}
          />
        </>
      ) : null}
      <text className="ik-label" x={11} y={7.5} fontSize={4.6}>
        {slot}
      </text>
      {LEDS.map((k) => (
        <Glow key={k} on={linked} className="sr-lit">
          <rect
            className="sr-led"
            x={11 + k * 6.2}
            y={10.5}
            width={4.8}
            height={2.6}
            rx={0.7}
          />
        </Glow>
      ))}
      <circle className="ik-well" cx={40} cy={11.8} r={1.8} />
      <path className="ik-detail" d="M11 16.2H42" />
    </g>
  );
}

export default function SolarRackTwin() {
  const [run, setRun] = useState<{ phase: Phase; step: number }>({
    phase: "open",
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
  const linked = phase === "linked";
  const toggle = (audible: boolean) => {
    const next = NEXT[phase];
    window.clearTimeout(timer.current);
    stop.current();
    if (audible && next === "linked") {
      timer.current = window.setTimeout(() => {
        playSound("latch");
        stop.current = playSound("process");
        timer.current = window.setTimeout(() => {
          stop.current();
          stop.current = playSound("success");
        }, ARRIVE_MS - SEAT_MS);
      }, SEAT_MS);
    }
    if (audible && next === "inspect") stop.current = playSound("whoosh");
    setRun({ phase: next, step: step === 1 ? 2 : 1 });
  };

  const demo = useDemoTap(
    () => {
      if (phase === "open") toggle(false);
    },
    { delay: 1450 },
  );
  const press = () => {
    demo.dismiss();
    toggle(true);
  };

  return (
    <Plate
      {...demo.plate}
      credit={false}
      fig="Stationary ESS"
      name="Solar rack twin"
      hint={linked ? "Press to inspect module cells" : "Press module R1-L2-M2"}
      readout={READOUTS[phase]}
      className="fig-solar-rack-twin"
      style={TIMING}
      data-linked={linked}
      fit={[
        BASE,
        { ...RACK_PLINTH, z: 0, h: BACKPLANE.z + BACKPLANE.h },
        { ...TOWER_CAP, z: 0, h: TOWER_CAP.z + TOWER_CAP.h },
        DRAWER_FIT,
      ]}
      aspect={1.5}
      label="A two-level stationary solar battery rack holding four identical 16S4P prismatic LFP modules wired to a supervisory inverter console. Representative module R1-L2-M2 sits pulled forward on inspection rails revealing its eight prismatic cells. Press the module to slide and cam-lock it into the DC backplane; a string signal energizes the supervisory tower at 102.4 volts and 20.5 kilowatt-hours."
    >
      <style>{STYLES}</style>
      <g ref={demo.ref}>
        <Box
          {...BASE}
          r={12}
          top={
            <>
              <path className="ik-detail" d="M10 11H142V84H10Z" />
              <path className="ik-detail" d="M13 14H139V81H13" />
              <g className="ik-detail" transform="translate(194 104)">
                <circle cx={0} cy={0} r={4.2} />
                {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                  <path
                    key={deg}
                    d="M0 -5.8V-7.8"
                    transform={`rotate(${deg})`}
                  />
                ))}
              </g>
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
          {...RACK_PLINTH}
          r={4}
          front={
            <circle
              className="ik-well"
              cx={RACK_GLAND[0] - RACK_PLINTH.x}
              cy={RACK_PLINTH.h - 2.5}
              r={1.8}
            />
          }
        />

        <Box
          {...BACKPLANE}
          r={3.5}
          top={
            <path
              className="ik-detail"
              d={`M8 ${BACKPLANE.d / 2}H${BACKPLANE.w - 8}`}
            />
          }
          front={
            <>
              <path className="ik-detail" d="M8 3.2H108" />
              <Glow on={linked}>
                <circle className="ik-fill" cx={28} cy={3.2} r={1.1} />
              </Glow>
              <Glow on={linked}>
                <circle className="ik-fill" cx={87.5} cy={3.2} r={1.1} />
              </Glow>
            </>
          }
        />

        <Box
          {...MOD_L1_A}
          r={3.5}
          front={<ModuleFront slot="R1-L1-M1" modIndex={0} linked={linked} />}
        />
        <Box
          {...MOD_L1_B}
          r={3.5}
          front={<ModuleFront slot="R1-L1-M2" modIndex={1} linked={linked} />}
          side={<path className="ik-detail" d="M8 6H43M8 14H43" />}
        />

        <Box
          {...MID_SHELF}
          r={3}
          top={
            <>
              <path className="ik-detail" d="M60 2V50" />
              <path className="ik-detail" d="M70 3V49M109 3V49" />
            </>
          }
        />

        <Box
          {...MOD_L2_A}
          r={3.5}
          top={
            <>
              <rect
                className="ik-detail"
                x={6}
                y={6}
                width={MOD_W - 12}
                height={MOD_D - 12}
                rx={3}
              />
              <path className="ik-detail" d="M12 12H41" />
            </>
          }
          front={<ModuleFront slot="R1-L2-M1" modIndex={2} linked={linked} />}
        />

        <Box
          {...TOWER_PLINTH}
          r={4}
          top={ANCHORS.map(([cx, cy]) => (
            <g key={`${cx}-${cy}`}>
              <circle className="ik-detail" cx={cx} cy={cy} r={1.5} />
              <circle className="ik-fill" cx={cx} cy={cy} r={0.6} />
            </g>
          ))}
        />
        <Box
          {...TOWER}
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
                style={{ animationDelay: `${linked ? ARRIVE_MS : 0}ms` }}
              >
                <text
                  className="ik-screen-text ik-dim"
                  x={SCREEN.x + 3.5}
                  y={SCREEN.y + 8}
                  fontSize={5}
                >
                  {linked
                    ? "2S2P · 20.5 kWh"
                    : phase === "inspect"
                      ? "16S4P · 5.1 kWh"
                      : "R1-L2-M2 open"}
                </text>
              </g>
              <Glow>
                <g key={`main-${step}`}>
                  {linked ? (
                    <>
                      <text
                        className="ik-screen-text sr-syncing"
                        x={SCREEN.x + 3.5}
                        y={SCREEN.y + 20}
                        fontSize={6.8}
                      >
                        syncing
                      </text>
                      <g
                        className="ik-enter"
                        style={{ animationDelay: `${ARRIVE_MS}ms` }}
                      >
                        <text
                          className="ik-screen-text"
                          x={SCREEN.x + 3.5}
                          y={SCREEN.y + 20}
                          fontSize={7.8}
                        >
                          102.4 V
                        </text>
                      </g>
                    </>
                  ) : (
                    <g className="ik-enter">
                      <text
                        className="ik-screen-text"
                        x={SCREEN.x + 3.5}
                        y={SCREEN.y + 20}
                        fontSize={7.8}
                      >
                        {phase === "inspect" ? "51.2 V" : "standby"}
                      </text>
                    </g>
                  )}
                </g>
              </Glow>
              <Glow on={linked} className="sr-lit">
                <rect
                  className="sr-strip"
                  x={8}
                  y={37}
                  width={28}
                  height={3}
                  rx={1.5}
                />
              </Glow>
              <rect
                className="ik-detail"
                x={9}
                y={44}
                width={26}
                height={13}
                rx={3}
              />
              {[
                [13, 47],
                [23, 47],
                [13, 51.5],
                [23, 51.5],
              ].map(([rx, ry]) => (
                <rect
                  key={`${rx}-${ry}`}
                  className="ik-detail"
                  x={rx}
                  y={ry}
                  width={8}
                  height={3}
                  rx={0.7}
                />
              ))}
              <text className="ik-label" x={8} y={63} fontSize={4.8}>
                4 MOD · LFP RACK
              </text>
              <circle
                className="ik-well"
                cx={TOWER_GLAND[0] - TOWER.x}
                cy={TOWER.h - 3}
                r={2.2}
              />
            </>
          }
          side={
            <>
              <rect
                className="ik-well"
                x={6}
                y={22}
                width={10}
                height={18}
                rx={2.5}
              />
              {Array.from({ length: 4 }, (_, k) => (
                <path key={k} className="ik-detail" d={`M6 ${54 + k * 3}h10`} />
              ))}
            </>
          }
        />
        <Box
          {...TOWER_CAP}
          r={6}
          top={
            <circle
              className="ik-detail"
              cx={TOWER_CAP.w / 2}
              cy={TOWER_CAP.d / 2}
              r={5}
            />
          }
        />

        <path className="ik-line" d={LEAD} />

        <g className="sr-drawer" style={SEAT_STYLE}>
          <Press
            label={
              linked
                ? "Slide out representative module R1-L2-M2 to inspect cells"
                : "Dock representative module R1-L2-M2 into solar rack"
            }
            material="metal"
            onPress={press}
            data-hot={!linked}
          >
            <g>
              <Box
                {...DRAWER}
                r={3.5}
                top={
                  <>
                    <rect
                      className="ik-well"
                      x={4.5}
                      y={5}
                      width={44}
                      height={41}
                      rx={3}
                    />
                    {PRISM_COLS.map((cx) =>
                      PRISM_ROWS.map((cy) => (
                        <g key={`${cx}-${cy}`}>
                          <rect
                            className="ik-detail"
                            x={cx}
                            y={cy}
                            width={18}
                            height={7.2}
                            rx={1.3}
                          />
                          <rect
                            className="ik-detail"
                            x={cx + 2}
                            y={cy + 2}
                            width={3}
                            height={3.2}
                            rx={0.5}
                          />
                          <circle
                            className="ik-detail"
                            cx={cx + 9}
                            cy={cy + 3.6}
                            r={1.1}
                          />
                          <rect
                            className="ik-fill"
                            x={cx + 13}
                            y={cy + 2}
                            width={3}
                            height={3.2}
                            rx={0.5}
                          />
                        </g>
                      )),
                    )}
                    <Glow on={linked}>
                      <path
                        className="ik-detail sr-bus ik-loop"
                        d="M21.5 11.6V40.1H31.5V11.6"
                      />
                    </Glow>
                  </>
                }
                front={
                  <ModuleFront
                    slot="R1-L2-M2 · REP"
                    modIndex={3}
                    linked={linked}
                    rep
                  />
                }
                side={
                  <>
                    <path className="ik-detail" d="M6 10H45" />
                    <path className="ik-detail" d="M10 14.5H41" />
                  </>
                }
              />
              <Box {...HANDLE_L} r={1.2} />
              <Box {...HANDLE_R} r={1.2} />
              <g className="sr-cam">
                <Box
                  {...CAM}
                  r={1.1}
                  top={
                    <path
                      className="ik-detail"
                      d={`M${CAM.w / 2} 1.4v${CAM.d - 2.8}`}
                    />
                  }
                />
              </g>
            </g>
          </Press>
          {phase === "open" &&
          demo.phase !== "aim" &&
          demo.phase !== "press" ? (
            <Ripple {...DRAWER_FIT} z={DRAWER.z + DRAWER.h} r={3.5} />
          ) : null}
        </g>

        {linked ? (
          <Signal
            key={step}
            points={LEAD_POINTS}
            delay={SIGNAL_AT}
            duration={SIGNAL_MS}
          />
        ) : null}
        <Callout
          at={SLOT_POINT}
          dx={15}
          dy={26}
          label={
            linked ? "R1-L2-M2 · 2S2P live" : "R1-L2-M2 · 16S4P cells"
          }
        />
        <Cursor
          at={[
            DRAWER.x + DRAWER.w / 2,
            DRAWER.y + DRAWER.d - 6,
            DRAWER.z + DRAWER.h,
          ]}
          phase={demo.phase}
        />
      </g>
    </Plate>
  );
}
