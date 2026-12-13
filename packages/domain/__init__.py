"""Canonical project catalogue and assembly preflight. Pure JSON input/output, no server dependency."""
from collections import Counter
import json
from pathlib import Path

from .geometry import area_perimeter, footprint, geometry_conflicts
from .validation import validate_design

DATA = Path(__file__).resolve().parents[2] / "data" / "presets"
PROPOSAL_IDS = ("baseline","option-a","option-b")
# Added after the proposal; seeded into new and existing workspaces, never part of the proposal trio.
EXTRA_PRESET_IDS = ("final-pick",)

def presets():
    return {key: json.loads((DATA/(key+".json")).read_text()) for key in PROPOSAL_IDS}

def seed_presets():
    """Every preset a workspace starts with: the proposal trio, then the later additions."""
    return {key: json.loads((DATA/(key+".json")).read_text()) for key in PROPOSAL_IDS+EXTRA_PRESET_IDS}

def catalogue():
    return json.loads((DATA/"catalogue.json").read_text())

def _metrics(d):
    cell=d["cell"]
    n=len(d["cells"])
    s,p=d["series"],d["parallel"]
    v,ah=s*cell["nominalV"],p*cell["capacityAh"]
    enc=d["enclosure"]
    w,h,dep=enc["sizeM"]
    polygon=footprint(enc)
    area,perimeter=area_perimeter(polygon)
    # Thin-wall closed shell, top and bottom plates plus extruded side walls.
    shell=(2*area+perimeter*h)*enc["wallM"]*2700
    mode=d["cooling"]["mode"]
    cooling_mass={"passive":0,"air":.48,"plate":.003*area*2700,"fixed":0,
                  "liquid":.003*area*2700+.36}[mode]
    cooling_cost={"passive":0,"air":5.0,"plate":3.0,"fixed":0.0,"liquid":11.0}[mode]
    rows=[("Cells",n*cell["massKg"],n*cell["cost"]),
          ("Aluminium enclosure",shell,5*shell),
          ("Interconnects",.003*n,.045*n),
          ("Holders and insulation",.004*n,.035*n),
          ("BMS and sensors",.2+.008*len(d["sensors"]),3.5+.12*len(d["sensors"])),
          ("Cooling hardware",cooling_mass,cooling_cost)]
    return dict(count=n,nominalV=v,capacityAh=ah,nominalWh=v*ah,usableWh=.9*v*ah,
                massKg=sum(r[1] for r in rows),sizeM=[w,h,dep],cost=sum(r[2] for r in rows),
                currency="CU",bom=[dict(name=name,massKg=mass,cost=cost) for name,mass,cost in rows])

def _interface_checks(d,check,charge,discharge):
    """Cross-subsystem conflicts between requirements, cell datasheet, protocol, controller and sensing.
    Status 'warn' never blocks a run or makes a design ineligible; it flags an assumption that needs a decision."""
    cell,sc,limits=d["cell"],d["scenario"],d["limits"]
    # Protocol (requested per-cell current) against the cell datasheet ratings.
    over=[]
    for st in sc["steps"]:
        if "rateC" not in st: continue
        amps=st["rateC"]*cell["capacityAh"]
        rating,mode=(cell["maxChargeA"],"charge") if st["kind"]=="charge" else (cell["maxDischargeA"],"discharge")
        if amps>rating+1e-9: over.append(f'{st["kind"]} step asks {amps:.2f} A per cell against the {rating:g} A {mode} rating')
    requests=[st["rateC"]*cell["capacityAh"] for st in sc["steps"] if "rateC" in st]
    check("current-rating","Protocol current vs cell rating","warn" if over else "pass" if requests else "na",
          "; ".join(over)+". The controller limits current, so the protocol is not run as written." if over else
          f'Highest request {max(requests):.2f} A per cell, within {cell["maxChargeA"]:g} A charge / {cell["maxDischargeA"]:g} A discharge ratings.' if requests else
          "Protocol has no C-rate steps.")
    # Start conditions against the cell's temperature windows for the active modes.
    outside=[]
    for mode,active in (("charge",charge),("discharge",discharge)):
        lo,hi=cell[mode+"TempC"]
        for label,t in (("ambient",sc["ambientC"]),("initial cell",sc["initialC"])):
            if active and not lo<=t<=hi: outside.append(f'{label} {t:g} °C outside the {mode} window {lo:g}–{hi:g} °C')
    check("operating-window","Start conditions vs cell window","warn" if outside else "pass" if charge or discharge else "na",
          "; ".join(outside)+"." if outside else
          f'Ambient {sc["ambientC"]:g} °C and initial {sc["initialC"]:g} °C lie inside the active cell windows.' if charge or discharge else "No loaded interval.")
    # Requirement limit against the component limit the controller actually enforces.
    uppers=[cell[m+"TempC"][1] for m,a in (("charge",charge),("discharge",discharge)) if a]
    binding=min(uppers) if uppers else None
    if binding is None:
        check("limit-consistency","Requirement vs cell temperature limit","na","No loaded interval.")
    elif limits["peakC"]>binding+1e-9:
        check("limit-consistency","Requirement vs cell temperature limit","warn",
              f'Project peak limit {limits["peakC"]:g} °C is above the cell\'s {binding:g} °C datasheet limit for this protocol. '
              f'The controller cuts off at {binding:g} °C, so {binding:g} °C is the binding limit; lower the requirement or confirm the cell rating.')
    else:
        check("limit-consistency","Requirement vs cell temperature limit","pass",
              f'Project peak limit {limits["peakC"]:g} °C is within the cell\'s {binding:g} °C datasheet limit.')
    # Sensing: which series groups carry a temperature probe.
    group_of={c["id"]:c["group"] for c in d["cells"]}
    covered={group_of[s["cellId"]] for s in d["sensors"] if s["cellId"] in group_of}
    n=len(d["cells"])
    if not d["sensors"]:
        check("probe-coverage","Probe coverage","warn","No temperature probes. A physical BMS would have no temperature input; the model reads every cell node.")
    else:
        check("probe-coverage","Probe coverage","pass" if len(covered)==d["series"] else "warn",
              f'{len(d["sensors"])} probe(s) on {n} cells, covering {len(covered)} of {d["series"]} series groups. '
              +("Every series group is sensed." if len(covered)==d["series"] else
                "The hottest cell can sit between probes; the simulated controller uses the hottest cell node, a physical BMS only sees probes."))

def preflight(design):
    validate_design(design)
    d=design
    cell=d["cell"]
    limits=d["limits"]
    ids=[x["id"] for x in d["cells"]]
    metrics=_metrics(d)
    checks,errors,warnings=[],[],[]
    def check(id,label,status,detail,component=None,blocking=False):
        record=dict(id=id,label=label,status=status,detail=detail)
        if component is not None: record["componentId"]=component
        checks.append(record)
        if blocking and status=="fail": errors.append(detail)
    if "rack" in d:
        from .racks import rack_metrics
        rack=metrics["rack"]=rack_metrics(d,metrics)
        valid=rack["seriesModules"]<=rack["moduleCount"] and rack["moduleCount"]%rack["seriesModules"]==0
        check("rack-wiring","Rack module wiring","pass" if valid else "fail",
              f'{rack["moduleCount"]} identical modules in {rack["seriesModules"]}S × {rack["parallelStrings"]:g}P strings.' if valid else
              "Series modules must divide the total module count into complete parallel strings.",blocking=True)
        warnings.append("Rack totals assume identical modules. The solver models one representative module; rack airflow, inter-module heat transfer, inverter, cabling and rack frame mass/cost are not included.")
    counts=Counter(x["group"] for x in d["cells"])
    mismatches=[g for g in range(d["series"]) if counts[g]!=d["parallel"]]
    bad=next((c for c in d["cells"] if c["group"]<0 or c["group"]>=d["series"]),None)
    duplicate=next((id for id,n in Counter(ids).items() if n>1),None)
    reversed_cell=next((c for c in d["cells"] if c["polarity"]!=1),None)
    topology=[]
    if duplicate: topology.append((f"Duplicate cell ID {duplicate}.",duplicate))
    if bad: topology.append((f'{bad["id"]} has no valid series group.',bad["id"]))
    if reversed_cell: topology.append((f'{reversed_cell["id"]} has reversed electrical polarity.',reversed_cell["id"]))
    if mismatches:
        g=mismatches[0]
        topology.append((f'Group {g+1} has {counts[g]} of {d["parallel"]} branches. Correct {len(mismatches)} group assignment(s).',f'g{g+1:02}'))
    check("topology","Electrical connectivity","fail" if topology else "pass",
          " ".join(x[0] for x in topology) if topology else f'{d["series"]} series groups × {d["parallel"]} parallel branches.',
          topology[0][1] if topology else None,True)
    issues=geometry_conflicts(d)
    check("fit","Enclosure fit","fail" if issues else "pass",
          " ".join(text for text,_ in issues) if issues else "Cell envelopes clear the enclosure and each other.",
          issues[0][1] if issues else None,True)
    sensors=d["sensors"]
    dangling=next((s for s in sensors if s["cellId"] not in ids),None)
    duplicate_sensor=next((id for id,count in Counter(s["id"] for s in sensors).items() if count>1),None)
    invalid_probe=dangling is not None or duplicate_sensor is not None
    status="fail" if invalid_probe else "pass" if sensors else "unknown"
    check("sensors","Sensor mapping",status,
          f'Probe {dangling["id"]} references missing cell {dangling["cellId"]}.' if dangling else
          f'Duplicate probe ID {duplicate_sensor}.' if duplicate_sensor else
          f'{len(sensors)} probe(s) attached to modelled cell nodes.' if sensors else "No probes attached. Model maximum is available.",
          dangling["cellId"] if dangling else None,True)
    voltage=metrics["nominalV"]
    lo,hi=limits["nominalV"]
    check("nominal-voltage","Nominal voltage","pass" if lo<=voltage<=hi else "fail",
          f'{voltage:.2f} V nominal, required {lo:g}–{hi:g} V.')
    check("usable-energy","Usable energy window","pass" if metrics["usableWh"]>=limits["minUsableWh"] else "fail",
          f'{metrics["usableWh"]:.1f} Wh at 90% nominal DoD, minimum {limits["minUsableWh"]:g} Wh.')
    cap=limits["massKg"]
    check("mass","Module mass","na" if cap is None else "pass" if metrics["massKg"]<=cap else "fail",
          "Stationary installation has no transport mass limit." if cap is None else
          f'{metrics["massKg"]:.2f} kg including hardware, limit {cap:g} kg.')
    charge=any(s["kind"] in ("charge","cv") for s in d["scenario"]["steps"])
    discharge=any(s["kind"] in ("discharge","power","pulse") for s in d["scenario"]["steps"])
    for key,active,rating in [("charge",charge,"maxChargeA"),("discharge",discharge,"maxDischargeA")]:
        requests=[st["rateC"]*cell["capacityAh"] for st in d["scenario"]["steps"] if st["kind"] in (("charge",) if key=="charge" else ("discharge","pulse"))]
        if requests:
            req=max(requests)
            if req > cell[rating]+1e-9: warnings.append(f'Requested {key} {req:.2f} A/cell exceeds {cell[rating]:g} A. BMS current limiting is required.')
        temps=cell[key+"TempC"]
        if active:
            t0=d["scenario"]["initialC"]
            ta=d["scenario"]["ambientC"]
            if any(t<temps[0] or t>temps[1] for t in (t0,ta)):
                warnings.append(f'Initial battery {t0:g} °C or ambient {ta:g} °C is outside the {key} range {temps[0]:g}–{temps[1]:g} °C. Inspect controller events.')
    _interface_checks(d,check,charge,discharge)
    check("temperature","Peak temperature","unknown","Run the experiment to compare the model maximum with the project and active cell limits.")
    check("charge-time","Charge termination","unknown" if charge and limits["maxChargeMin"] is not None else "na",
          "CC-CV charge time requires an attained endpoint." if charge else "Protocol has no charge objective.")
    if d["cooling"]["mode"]=="liquid" and d["cooling"]["flowKgs"]==0:
        warnings.append("Zero coolant flow leaves a stagnant boundary.")
    if d["scenario"]["fanFailureS"] is not None and d["cooling"]["mode"] not in ("air","liquid"):
        warnings.append("Cooling-failure schedule has no active fan or liquid circuit in this design.")
    if d["cooling"]["mode"]=="fixed":
        warnings.append("Fixed temperature represents an ideal external reservoir. Heat-sink mass, cost and auxiliary energy are unquantified.")
    # Ask the actual thermal compiler. Invalid assemblies have no compiled graph.
    nodes=links=0
    if not errors:
        from services.simulation.thermal import ThermalNetwork
        graph=ThermalNetwork(d)
        nodes,links=graph.size,graph.edges
    return dict(valid=not errors,errors=errors,warnings=warnings,checks=checks,metrics=metrics,
                branches=len(ids),thermalNodes=nodes,interfaces=links)
