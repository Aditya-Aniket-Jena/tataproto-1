"""Wire validation for schema v1. Topological and clearance conflicts remain editable."""
from math import isfinite

MAX_CELLS = 512
MAX_STEPS = 64
MAX_DURATION_S = 86_400
MAX_FRAMES = 2400

def _fail(path, detail):
    raise ValueError(f"{path}: {detail}")

def _object(value, path, required, optional=()):
    if not isinstance(value, dict):
        _fail(path, "expected an object")
    missing = set(required) - value.keys()
    unknown = value.keys() - set(required) - set(optional)
    if missing:
        _fail(path, "missing " + ", ".join(sorted(missing)))
    if unknown:
        _fail(path, "unsupported fields " + ", ".join(sorted(unknown)))

def _number(value, path, lo, hi, *, integer=False):
    if isinstance(value, bool) or not isinstance(value, (float, int)) or not lo <= value <= hi or not isfinite(value):
        _fail(path, f"expected a finite number in [{lo}, {hi}]")
    if integer and not isinstance(value, int):
        _fail(path, "expected an integer")
    return value

def _text(value, path, bound=200):
    if not isinstance(value, str) or not value.strip() or len(value) > bound or '\x00' in value:
        _fail(path, f"expected nonempty text (at most {bound} characters)")

def _choice(value, path, values):
    if value not in values:
        _fail(path, "expected one of " + ", ".join(values))

def _array(value, path, minimum, maximum):
    if not isinstance(value, list) or not minimum <= len(value) <= maximum:
        _fail(path, f"expected {minimum}–{maximum} entries")
    return value

def _vec(value, path, n, lo, hi):
    for x in _array(value, path, n, n):
        _number(x, path, lo, hi)

def _interval(value, path, lo, hi):
    _vec(value, path, 2, lo, hi)
    if value[0] >= value[1]:
        _fail(path, "lower limit must be below upper limit")

def _cell_definition(c):
    required = "id name chemistry shape sizeM massKg capacityAh nominalV resistanceOhm minV maxV maxChargeA maxDischargeA chargeTempC dischargeTempC cpJkgK ocv cost source provenance status".split()
    _object(c, "cell", required)
    for key in ("id","name","chemistry","source","status"):
        _text(c[key], "cell."+key, 500)
    _choice(c["shape"], "cell.shape", ("cylindrical","prismatic","pouch"))
    _vec(c["sizeM"], "cell.sizeM", 3, 0.0001, 1)
    if c["shape"] == "cylindrical" and abs(c["sizeM"][0]-c["sizeM"][2]) > 1e-8:
        _fail("cell.sizeM","cylindrical X and Z diameters must match")
    for key, lo, hi in (("massKg",.0001,200),("capacityAh",.001,2000),("resistanceOhm",.000001,5),
                        ("maxChargeA",.001,2000),("maxDischargeA",.001,2000),("cpJkgK",1,10000),
                        ("nominalV",.1,10),("minV",.1,10),("maxV",.1,10),("cost",0,1e7)):
        _number(c[key],"cell."+key,lo,hi)
    if not c["minV"] < c["nominalV"] < c["maxV"]:
        _fail("cell.nominalV","must lie between cell voltage limits")
    for key in ("chargeTempC","dischargeTempC"):
        _interval(c[key],"cell."+key,-100,180)
    table = _array(c["ocv"],"cell.ocv",2,201)
    previous = -1
    previous_v = 0
    for row in table:
        _array(row,"cell.ocv row",2,2)
        _number(row[0],"cell.ocv SOC",0,1)
        _number(row[1],"cell.ocv voltage",c["minV"],c["maxV"])
        if row[0] <= previous:
            _fail("cell.ocv","SOC knots must be strictly increasing")
        if row[1] < previous_v:
            _fail("cell.ocv","OCV must be nondecreasing over SOC for this model")
        previous,previous_v = row
    if table[0][0] != 0 or table[-1][0] != 1:
        _fail("cell.ocv","must cover SOC 0 through 1")
    prov = c["provenance"]
    if not isinstance(prov,dict) or not 1 <= len(prov) <= 60:
        _fail("cell.provenance","expected parameter source descriptions")
    for key,value in prov.items():
        _text(key,"provenance key",60)
        _text(value,"provenance "+key,2500)

def _protocol(sc):
    required = "name ambientC initialC initialSoc targetSoc seed variationPct ambientRampC solarW fanFailureS sampleS maxStepS steps repeats".split()
    _object(sc,"scenario",required)
    _text(sc["name"],"scenario.name")
    for key,lo,hi in (("ambientC",-60,120),("initialC",-60,120),("initialSoc",0,1),("targetSoc",0,1),
                      ("variationPct",0,25),("ambientRampC",-150,150),("solarW",0,10000),
                      ("sampleS",0.1,3600),("maxStepS",.05,60)):
        _number(sc[key],"scenario."+key,lo,hi)
    _number(sc["ambientC"]+sc["ambientRampC"],"final ambient temperature",-60,120)
    _number(sc["seed"],"scenario.seed",0,2**32-1,integer=True)
    _number(sc["repeats"],"scenario.repeats",1,50,integer=True)
    if sc["fanFailureS"] is not None:
        _number(sc["fanFailureS"],"scenario.fanFailureS",0,MAX_DURATION_S)
    total = 0
    for i,st in enumerate(_array(sc["steps"],"scenario.steps",1,MAX_STEPS)):
        path = f"protocol step {i+1}"
        if not isinstance(st,dict):
            _fail(path,"expected an object")
        kind = st.get("kind")
        extra = {"charge":["rateC"],"discharge":["rateC"],"cv":["cutoffC"],"rest":[],
                 "power":["powerW"],"pulse":["rateC","periodS","duty"],"csv":["points","quantity"]}
        _choice(kind,path,tuple(extra))
        _object(st,path,["kind","durationS",*extra[kind]])
        _number(st["durationS"],path+" durationS",.1,MAX_DURATION_S)
        total += st["durationS"]
        if "rateC" in st: _number(st["rateC"],path+" C-rate",0,50)
        if kind == "cv": _number(st["cutoffC"],path+" taper C-rate",.0001,2)
        if kind == "power": _number(st["powerW"],path+" discharge power",0,1e6)
        if kind == "pulse":
            _number(st["periodS"],path+" period",.1,MAX_DURATION_S)
            _number(st["duty"],path+" duty",.001,.999)
        if kind == "csv":
            _choice(st["quantity"],path,("currentA","powerW"))
            previous = -1
            for point in _array(st["points"],path+" CSV",2,10000):
                _array(point,path+" CSV row",2,2)
                _number(point[0],path+" CSV timestamp",0,MAX_DURATION_S)
                _number(point[1],path+" CSV value",-1e6,1e6)
                if point[0] <= previous:
                    _fail(path,"CSV timestamps must increase")
                previous=point[0]
            if st["points"][0][0] != 0 or previous < st["durationS"]:
                _fail(path,"CSV must span the step from 0 s through its end")
    total *= sc["repeats"]
    if total > MAX_DURATION_S or total/sc["maxStepS"] > 150_000:
        _fail("protocol","study exceeds 24 hours or 150,000 nominal internal steps")
    if total/sc["sampleS"] + 1 > MAX_FRAMES:
        _fail("protocol",f"raise output interval to stay within {MAX_FRAMES} scheduled samples")

def validate_design(d):
    """Raise ValueError for malformed JSON or unbounded work. Failed engineering checks are separate."""
    _object(d,"design","schemaVersion name profile cell series parallel cells layout enclosure cooling sensors scenario limits".split(),("rack","comparisonSource"))
    if "comparisonSource" in d:
        source=d["comparisonSource"]
        _object(source,"comparisonSource",("projectId","revision","designHash"))
        _text(source["projectId"],"comparison source ID",80)
        _number(source["revision"],"comparison source revision",1,10**9,integer=True)
        _text(source["designHash"],"comparison source hash",64)
        if len(source["designHash"])!=64 or any(c not in '0123456789abcdef' for c in source["designHash"]):
            _fail("comparisonSource.designHash","expected a SHA-256 fingerprint")
    _number(d["schemaVersion"],"schemaVersion",1,1,integer=True)
    _text(d["name"],"design.name")
    _choice(d["profile"],"profile",("vehicle","solar"))
    _cell_definition(d["cell"])
    for key in ("series","parallel"):
        _number(d[key],key,1,MAX_CELLS,integer=True)
    if d["series"]*d["parallel"] > MAX_CELLS:
        _fail("topology",f"at most {MAX_CELLS} cells per module")
    for c in _array(d["cells"],"cells",0,MAX_CELLS):
        _object(c,"cell instance",("id","group","positionM","rotationDeg","polarity"))
        _text(c["id"],"instance ID",80)
        _number(c["group"],"electrical group",-1,MAX_CELLS,integer=True)
        _vec(c["positionM"],"cell.positionM",3,-10,10)
        _vec(c["rotationDeg"],"cell.rotationDeg",3,-36000,36000)
        _number(c["polarity"],"cell.polarity",-1,1,integer=True)
        if c["polarity"] == 0:
            _fail("cell.polarity","must be +1 or −1")
    layout=d["layout"]
    _object(layout,"layout",("kind","gapM","layers"))
    _choice(layout["kind"],"layout.kind",("grid","staggered","stacked"))
    _number(layout["gapM"],"layout gap",0,.25)
    _number(layout["layers"],"layout layers",1,8,integer=True)
    enc=d["enclosure"]
    _object(enc,"enclosure",("shape","sizeM","wallM","polygon"),("curve",))
    _choice(enc["shape"],"enclosure.shape",("rectangle","l","polygon","curved"))
    _vec(enc["sizeM"],"enclosure.sizeM",3,.001,10)
    _number(enc["wallM"],"wall thickness",.0001,.100)
    for pt in _array(enc["polygon"],"enclosure.polygon",0,100):
        _vec(pt,"polygon vertex",2,-10,10)
    if enc["shape"] == "curved" and "curve" not in enc:
        _fail("enclosure.curve","curved packs require centreline length, width and bend")
    if "curve" in enc:
        curve=enc["curve"]
        _object(curve,"enclosure.curve",("lengthM","widthM","bendDeg"))
        _number(curve["lengthM"],"curve.lengthM",.02,5)
        _number(curve["widthM"],"curve.widthM",.005,2)
        _number(curve["bendDeg"],"curve.bendDeg",10,150)
        from math import radians
        if curve["lengthM"]/radians(curve["bendDeg"]) <= curve["widthM"]/2:
            _fail("enclosure.curve","centreline radius must exceed half the width")
    if "rack" in d:
        rack=d["rack"]
        if d["profile"] != "solar":
            _fail("rack","rack layouts require the stationary solar application")
        _object(rack,"rack",("kind","racks","levels","modulesPerLevel","seriesModules","shelfGapM","moduleGapM","aisleM"))
        _choice(rack["kind"],"rack.kind",("stack","rack"))
        for key,hi in (("racks",8),("levels",12),("modulesPerLevel",4),("seriesModules",384)):
            _number(rack[key],"rack."+key,1,hi,integer=True)
        for key,lo,hi in (("shelfGapM",.005,.5),("moduleGapM",.005,.5),("aisleM",.05,3)):
            _number(rack[key],"rack."+key,lo,hi)
    cool=d["cooling"]
    _object(cool,"cooling",("mode","hWm2K","direction","flowKgs","inletC","contactWk","fanW"))
    _choice(cool["mode"],"cooling.mode",("passive","air","plate","liquid","fixed"))
    _choice(cool["direction"],"cooling.direction",("x","z","-x","-z"))
    for key,lo,hi in (("hWm2K",0,1000),("flowKgs",0,10),("inletC",-60,120),("contactWk",0,100),("fanW",0,10000)):
        _number(cool[key],"cooling."+key,lo,hi)
    for s in _array(d["sensors"],"sensors",0,32):
        _object(s,"sensor",("id","cellId"))
        _text(s["id"],"sensor.id",80)
        _text(s["cellId"],"sensor.cellId",80)
    _protocol(d["scenario"])
    limits = d["limits"]
    _object(limits,"limits",("nominalV","massKg","peakC","minUsableWh","maxChargeMin"))
    _interval(limits["nominalV"],"nominal voltage window",0,1e5)
    if limits["massKg"] is not None: _number(limits["massKg"],"mass limit",.001,1e5)
    if limits["maxChargeMin"] is not None: _number(limits["maxChargeMin"],"charge time limit",.1,1e6)
    _number(limits["peakC"],"project temperature limit",-60,150)
    _number(limits["minUsableWh"],"minimum usable energy",0,1e8)
