"""Regression coverage for shared design inputs, source classifications and spatial compilation."""
from copy import deepcopy
import json
from pathlib import Path
import pytest

from packages.domain import catalogue, preflight, presets, validate_design
from packages.domain.geometry import geometry_conflicts

FIXTURE=Path(__file__).with_name('synthetic-1s2p.json')

@pytest.fixture
def fixture():
    return json.loads(FIXTURE.read_text())

@pytest.mark.parametrize('key,n,s,p,usable,mass_status',[
    ('baseline',117,13,9,1872.9747,'pass'),('option-a',117,13,9,1872.9747,'pass'),
    ('option-b',195,15,13,1853.28,'fail')])
def test_primary_identity_and_nominal_window(key,n,s,p,usable,mass_status):
    designs=presets()
    design=designs[key]
    report=preflight(design)
    assert report['valid']
    assert (len(design['cells']),design['series'],design['parallel'])==(n,s,p)
    assert design['scenario']==designs['baseline']['scenario']
    assert len(set(c['id'] for c in design['cells']))==n
    assert report['metrics']['usableWh']==pytest.approx(usable,abs=.02)
    assert report['metrics']['massKg']==pytest.approx(sum(row['massKg'] for row in report['metrics']['bom']))
    assert report['metrics']['cost']==pytest.approx(sum(row['cost'] for row in report['metrics']['bom']))
    assert report['metrics']['currency']=='CU'
    assert next(c for c in report['checks'] if c['id']=='mass')['status']==mass_status
    assert report['thermalNodes']==n+1 and report['interfaces']>=n

def test_fixture_independent_from_catalogue_and_reordering(fixture):
    assert 'Synthetic' in fixture['cell']['status']
    report=preflight(fixture)
    assert report['valid']
    assert report['metrics']['nominalV']==3.6 and report['metrics']['capacityAh']==4.0
    reversed_design=deepcopy(fixture)
    reversed_design['cells'].reverse()
    assert preflight(reversed_design)==report

def test_source_classification_and_current_limits():
    all_cells={c['id']:c for c in catalogue()}
    nmc=all_cells['samsung-50e']
    lfp=all_cells['plb-33a']
    assert nmc['chargeTempC']==[0,45] and nmc['dischargeTempC']==[-20,60]
    assert nmc['maxChargeA']==4.9 and nmc['maxDischargeA']==9.8
    assert lfp['capacityAh']==3.3 and '3.270' in lfp['provenance']['capacityAh']
    assert '25 mΩ' in nmc['provenance']['resistanceOhm']
    assert 'AC' in lfp['provenance']['resistanceOhm']
    assert set(c['shape'] for c in all_cells.values())=={'cylindrical','prismatic','pouch'}

@pytest.mark.parametrize('edit,part',[
    (lambda d:d.update(schemaVersion=2),'schemaVersion'),
    (lambda d:d['cell'].update(capacityAh=float('nan')),'capacityAh'),
    (lambda d:d['cell'].update(massKg=10**500),'massKg'),
    (lambda d:d['cell'].update(ocv=[[0,3.5],[0,3.5],[1,4]]),'increasing'),
    (lambda d:d['cell'].update(ocv=[[0,4],[1,3.5]]),'nondecreasing'),
    (lambda d:d['cell'].update(sizeM=[-.1,.05,.01]),'sizeM'),
    (lambda d:d['cell'].update(chargeTempC=[45,0]),'range|lower'),
    (lambda d:d.update(series=True),'series'),
    (lambda d:d.update(series=512,parallel=2),'512'),
    (lambda d:d['scenario'].update(steps=[{'kind':'csv','durationS':1,'quantity':'currentA','points':[[0,1],[0,2]]}]),'timestamps'),
    (lambda d:d['scenario'].update(sampleS=.1,repeats=50),'samples'),
    (lambda d:d['scenario'].update(steps=[{'kind':'arbitrary-circuit','durationS':1}]),'expected one of'),
    (lambda d:d['scenario'].update(steps=[{'kind':'power','durationS':1,'powerW':'1+2'}]),'finite'),
])
def test_malformed_and_unbounded_inputs_rejected(fixture,edit,part):
    edit(fixture)
    with pytest.raises(ValueError,match=part): validate_design(fixture)

@pytest.mark.parametrize('edit,id,expected',[
    (lambda d:d['cells'][0].update(group=2),'topology','no valid series group'),
    (lambda d:d['cells'][1].update(id='C001'),'topology','Duplicate'),
    (lambda d:d['cells'][1].update(polarity=-1),'topology','reversed'),
    (lambda d:d['cells'].pop(),'topology','1 of 2'),
    (lambda d:d['sensors'][0].update(cellId='absent'),'sensors','absent'),
    (lambda d:d['sensors'][0].update(id='right'),'sensors','Duplicate'),
    (lambda d:d['cells'][0].update(positionM=[.2,.041,0]),'fit','wall'),
    (lambda d:d['cells'][1].update(positionM=d['cells'][0]['positionM']),'fit','overlaps'),
    (lambda d:d['cells'][0].update(rotationDeg=[0,0,90]),'fit','wall'),
])
def test_conflicted_design_can_be_saved_but_cannot_compile(fixture,edit,id,expected):
    edit(fixture)
    validate_design(fixture)
    report=preflight(fixture)
    assert not report['valid'] and report['thermalNodes']==0
    bad=next(c for c in report['checks'] if c['id']==id)
    assert bad['status']=='fail' and expected in bad['detail']

def test_cylinders_clearing_diagonally_accept_and_report_true_overlap(fixture):
    fixture['enclosure']['sizeM']=[.12,.10,.12]
    fixture['cells'][0]['positionM']=[0,.041,0]
    fixture['cells'][1]['positionM']=[.016,.041,.016]
    assert not geometry_conflicts(fixture)
    fixture['cells'][1]['positionM']=[.010,.041,.010]
    assert any('overlaps' in s for s,_ in geometry_conflicts(fixture))

def test_polygon_crossing_and_enclosure_notch(fixture):
    fixture['enclosure'].update(shape='polygon',sizeM=[.2,.09,.2],polygon=[[-.1,-.1],[.1,.1],[.1,-.1],[-.1,.1]])
    assert 'cross' in geometry_conflicts(fixture)[0][0]
    fixture['enclosure'].update(shape='l',polygon=[])
    fixture['cells'][0]['positionM']=[.05,.041,.05]
    assert 'wall' in geometry_conflicts(fixture)[0][0]

def test_application_and_cooling_costs(fixture):
    fixture['profile']='solar'
    fixture['limits']['massKg']=None
    r=preflight(fixture)
    m=next(c for c in r['checks'] if c['id']=='mass')
    assert m['status']=='na'
    fixture['cooling'].update(mode='air',fanW=3,hWm2K=35)
    assert preflight(fixture)['metrics']['massKg']>r['metrics']['massKg']
    assert preflight(fixture)['metrics']['cost']>r['metrics']['cost']

def test_geometry_drives_thermal_compilation(fixture):
    before=preflight(fixture)
    fixture['cells'][0]['positionM'][2]=-.021
    fixture['enclosure']['sizeM'][2]=.08
    assert preflight(fixture)['interfaces']<before['interfaces']
    fixture['cooling']['mode']='liquid'
    after=preflight(fixture)
    assert after['thermalNodes']==before['thermalNodes']+1


def test_interface_checks_flag_cross_subsystem_conflicts():
    design=presets()['baseline']
    checks={c['id']:c for c in preflight(design)['checks']}
    assert checks['current-rating']['status']=='pass'
    assert checks['operating-window']['status']=='pass'
    assert checks['limit-consistency']['status']=='warn' and '45 °C is the binding limit' in checks['limit-consistency']['detail']
    assert checks['probe-coverage']['status']=='warn' and '2 of 13 series groups' in checks['probe-coverage']['detail']
    hot=deepcopy(design)
    hot['scenario']['ambientC']=hot['scenario']['initialC']=50
    hot['scenario']['steps'][0]['rateC']=2
    hot['limits']['peakC']=40
    report=preflight(hot)
    checks={c['id']:c for c in report['checks']}
    assert report['valid'], 'warnings never block compilation'
    assert checks['current-rating']['status']=='warn' and '9.80 A per cell' in checks['current-rating']['detail']
    assert checks['operating-window']['status']=='warn'
    assert checks['limit-consistency']['status']=='pass'
