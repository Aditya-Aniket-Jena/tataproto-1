"""Identical-module rack planning. Does not expand the module solver or thermal graph."""

def rack_metrics(d, module):
    r=d["rack"]
    w,h,depth=d["enclosure"]["sizeM"]
    n=r["racks"]*r["levels"]*r["modulesPerLevel"]
    s=r["seriesModules"]
    rack_w=r["modulesPerLevel"]*w+(r["modulesPerLevel"]-1)*r["moduleGapM"]+.08
    return dict(moduleCount=n,seriesModules=s,parallelStrings=n/s,
                nominalV=s*module["nominalV"],capacityAh=n/s*module["capacityAh"],
                nominalWh=n*module["nominalWh"],usableWh=n*module["usableWh"],
                moduleMassKg=n*module["massKg"],moduleCost=n*module["cost"],
                sizeM=[r["racks"]*rack_w+(r["racks"]-1)*r["aisleM"],
                       r["levels"]*(h+r["shelfGapM"])+.04,depth+.08])
