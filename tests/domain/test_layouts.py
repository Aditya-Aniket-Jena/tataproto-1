from copy import deepcopy

import pytest

from packages.domain import preflight, presets, validate_design
from packages.domain.geometry import footprint


def rack_design():
    d=presets()['baseline']
    d['profile']='solar'
    d['rack']=dict(kind='rack',racks=2,levels=4,modulesPerLevel=1,seriesModules=1,
                   shelfGapM=.06,moduleGapM=.03,aisleM=.6)
    return d


@pytest.mark.parametrize('patch,field',[
    ({'racks':9},'rack.racks'),({'levels':True},'rack.levels'),
    ({'modulesPerLevel':0},'rack.modulesPerLevel'),({'shelfGapM':-.01},'rack.shelfGapM'),
    ({'aisleM':float('nan')},'rack.aisleM'),({'kind':'container'},'rack.kind'),
])
def test_invalid_rack_fields_are_rejected(patch,field):
    d=rack_design()
    d['rack'].update(patch)
    with pytest.raises(ValueError,match=field):validate_design(d)


def test_rack_strings_must_be_complete_and_vehicle_profile_rejects_rack():
    d=rack_design()
    original=deepcopy(d)
    assert preflight(d)['valid']
    assert d==original
    d['rack']['seriesModules']=3
    validate_design(d)  # Editable but cannot run incomplete strings.
    p=preflight(d)
    assert not p['valid'] and p['thermalNodes']==0
    assert 'complete parallel strings' in p['errors'][0]
    d['rack']['seriesModules']=16
    assert not preflight(d)['valid']
    d['profile']='vehicle'
    with pytest.raises(ValueError,match='stationary solar'):validate_design(d)


def test_curved_input_bounds_and_mismatched_envelope_are_rejected():
    d=presets()['baseline']
    d['enclosure'].update(shape='curved',curve=dict(lengthM=.65,widthM=.21,bendDeg=70))
    validate_design(d)
    assert any('dimensions disagree' in e for e in preflight(d)['errors'])
    for patch in [{'bendDeg':0},{'lengthM':.02,'widthM':1},{'widthM':float('inf')}]:
        broken=deepcopy(d)
        broken['enclosure']['curve'].update(patch)
        with pytest.raises(ValueError):validate_design(broken)
    del d['enclosure']['curve']
    with pytest.raises(ValueError,match='curved packs require'):validate_design(d)


def test_curve_retains_concavity_and_matches_arc_area():
    from math import radians, sin
    c=dict(lengthM=.65,widthM=.21,bendDeg=70)
    poly=footprint(dict(shape='curved',curve=c))
    from packages.domain.geometry import area_perimeter, polygon_error, _inside
    assert polygon_error(poly) is None
    area,_=area_perimeter(poly)
    # 24 chords approximate the analytic annular-sector area.
    a=radians(c['bendDeg'])/24
    assert area==pytest.approx(c['lengthM']*c['widthM']*sin(a)/a)
    assert not _inside((0,min(z for x,z in poly)+1e-5),poly)
