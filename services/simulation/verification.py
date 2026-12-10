"""Small reproducible numerical benchmarks. Synthetic fixtures, not physical validation."""
from copy import deepcopy
from datetime import datetime, timezone
from functools import lru_cache
from math import exp

import numpy as np

from packages.domain import presets
from .network import run_network
from .thermal import ThermalSystem


@lru_cache(maxsize=2)
def numerical_benchmarks(fingerprint):
    checks=[]
    def record(id,label,observed,expected,tolerance,unit):
        error=abs(float(observed)-float(expected))
        checks.append(dict(id=id,label=label,observed=float(observed),expected=float(expected),
                           error=error,tolerance=tolerance,unit=unit,status="pass" if error<=tolerance else "fail"))

    node=ThermalSystem([40.],[],[2.],[0.])
    temp=np.array([308.15])
    for _ in range(400):
        temp=node.advance(temp,.05,np.array([12.]),298.15,298.15)
    record("cooling","Analytical one-node heating/cooling",temp[0],298.15+6+4*exp(-1),.003,"K")

    pair=ThermalSystem([12.,30.],[(0,1,6.)],[0.,0.],[0.,0.])
    initial=np.array([330.,290.])
    final=pair.advance(initial,9.,np.zeros(2),0.,0.)
    record("conservation","Closed-system thermal energy conservation",np.dot(pair.capacities,final-initial),0.,1e-8,"J")

    d=deepcopy(presets()["baseline"])
    d.update(name="Synthetic 1S2P numerical benchmark",series=1,parallel=2)
    d["cell"].update(id="synthetic-validation",nominalV=3.8,capacityAh=2.,resistanceOhm=.05,
                     ocv=[[0,3.8],[1,3.8]],maxChargeA=8.,maxDischargeA=12.)
    d["enclosure"].update(shape="rectangle",sizeM=[.09,.09,.07],polygon=[])
    d["cells"]=[dict(id=f"V{i}",group=0,positionM=[x,.041,0.],rotationDeg=[0.,0.,0.],polarity=1) for i,x in enumerate([-.013,.013])]
    d["sensors"]=[]
    d["scenario"].update(initialSoc=.5,ambientC=25.,initialC=25.,variationPct=0.,solarW=0.,ambientRampC=0.,fanFailureS=None,
                         repeats=1,maxStepS=2.,sampleS=30.,steps=[dict(kind="discharge",durationS=180.,rateC=1.)])
    coarse=run_network(d)
    d["scenario"]["maxStepS"]=.25
    fine=run_network(d)
    if coarse["status"]!="succeeded" or fine["status"]!="succeeded":
        raise RuntimeError("Synthetic verification fixture did not complete.")
    record("terminal-energy","Flat-OCV terminal energy",coarse["summary"]["deliveredWh"],3.7*4*180/3600,1e-8,"Wh")
    record("refinement","Time-step refinement: 2 s vs 0.25 s",coarse["summary"]["peakC"],fine["summary"]["peakC"],.005,"°C")
    return dict(fingerprint=fingerprint,performedAt=datetime.now(timezone.utc).isoformat(),
                scope="Synthetic numerical verification; does not establish physical battery accuracy.",checks=checks,
                passed=all(c["status"]=="pass" for c in checks))
