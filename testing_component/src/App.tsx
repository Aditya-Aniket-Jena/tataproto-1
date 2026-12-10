import { useState } from "react";
import { configureSound, useSoundEnabled } from "react-isokit";
import ForcedAirPack from "./components/ForcedAirPack";
import SolarRackTwin from "./components/SolarRackTwin";

configureSound({ defaultOn: true });

type Look = "" | "blueprint" | "paper" | "phosphor";

export default function App() {
  const [look, setLook] = useState<Look>("");
  const [scheme, setScheme] = useState<"light" | "dark">("light");
  const [soundOn, setSoundOn] = useSoundEnabled();

  return (
    <div
      className="preview-shell"
      data-theme={scheme}
      data-look={look || undefined}
    >
      <header className="preview-header">
        <div className="preview-title">
          <h1>VoltTwin · Isometric Interactive Components</h1>
          <p>
            Click the blower manifold or rack drawer R1-L2-M2 to trigger
            docking, signal telemetry, and synthesized audio.
          </p>
        </div>

        <div className="preview-controls">
          <div className="preview-pill-group" role="group" aria-label="Look">
            {(
              [
                ["", "Default"],
                ["blueprint", "Blueprint"],
                ["paper", "Paper"],
                ["phosphor", "Phosphor"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={label}
                type="button"
                className="preview-btn"
                data-active={look === value}
                onClick={() => setLook(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="preview-pill-group">
            <button
              type="button"
              className="preview-btn"
              data-active={scheme === "dark"}
              onClick={() => setScheme((s) => (s === "light" ? "dark" : "light"))}
            >
              {scheme === "light" ? "Dark mode" : "Light mode"}
            </button>
            <button
              type="button"
              className="preview-btn"
              data-active={soundOn}
              onClick={() => setSoundOn(!soundOn)}
            >
              Sound: {soundOn ? "On" : "Muted"}
            </button>
          </div>
        </div>
      </header>

      <main className="preview-grid">
        <section className="preview-card">
          <div className="preview-stage">
            <ForcedAirPack />
          </div>
          <div className="preview-caption">
            <strong>1. ForcedAirPack — 13S9P Scooter Pack Thermal Twin</strong>
            <span>
              Docks Option A&apos;s axial blower onto the 117-cell INR21700
              plenum, shifting CC–CV charging from passive derating (44.0 °C ·
              124.5 min) to guardrail PASS (43.1 °C · 82.0 min).
            </span>
          </div>
        </section>

        <section className="preview-card">
          <div className="preview-stage">
            <SolarRackTwin />
          </div>
          <div className="preview-caption">
            <strong>
              2. SolarRackTwin — Stationary 2S2P Rack &amp; Representative
              Module
            </strong>
            <span>
              Slides and cam-locks representative 16S4P prismatic module
              R1-L2-M2 into the rack backplane, scaling single-module inspection
              (51.2 V · 5.1 kWh) to full 2S2P string telemetry (102.4 V · 20.5
              kWh).
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
