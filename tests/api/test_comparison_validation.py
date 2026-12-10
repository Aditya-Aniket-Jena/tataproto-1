from copy import deepcopy
import json
from pathlib import Path
import time

from fastapi.testclient import TestClient
import pytest

from services.api.main import create_app


def test_comparison_snapshots_common_conditions_lineage_reuse_and_real_jobs(tmp_path):
    d=json.loads((Path(__file__).parents[1]/'domain/synthetic-1s2p.json').read_text())
    d['scenario'].update(steps=[dict(kind='discharge',durationS=20,rateC=.2)],sampleS=5,initialSoc=.8)
    with TestClient(create_app(tmp_path)) as c:
        a=c.post('/api/projects',json={'design':d}).json()
        air=deepcopy(d)
        air['name']='Custom forced-air pack'
        air['scenario']['ambientC']=27
        air['cooling'].update(mode='air',hWm2K=35,fanW=3)
        b=c.post('/api/projects',json={'design':air}).json()
        body=dict(referenceProjectId=a['id'],referenceRevision=a['revision'],candidates=[dict(projectId=p['id'],revision=p['revision']) for p in (a,b)])
        response=c.post('/api/comparison-projects',json=body)
        assert response.status_code==200,response.text
        studies=response.json()
        assert len(studies)==2 and studies[0]['id']!=studies[1]['id']
        assert c.get('/api/projects/'+a['id']).json()==a
        assert c.get('/api/projects/'+b['id']).json()==b
        assert c.post('/api/comparison-projects',json=body).json()==studies
        for source,study in zip((a,b),studies):
            assert study['design']['comparisonSource']==dict(projectId=source['id'],revision=source['revision'],designHash=source['designHash'])
            assert study['design']['scenario']==a['design']['scenario']
            assert study['design']['limits']==a['design']['limits']
            assert study['design']['cooling']==source['design']['cooling']
            job=c.post('/api/runs',json=dict(projectId=study['id'],revision=study['revision'])).json()
            deadline=time.monotonic()+30
            while time.monotonic()<deadline:
                state=c.get('/api/runs/'+job['id']).json()
                if state['status'] not in ('queued','running'):break
                time.sleep(.04)
            assert state['status']=='succeeded',state
            record=c.get('/api/runs/'+job['id']+'/result').json()
            assert record['design']['comparisonSource']==study['design']['comparisonSource']
        edited=deepcopy(air);edited['cooling']['fanW']=4
        c.put('/api/projects/'+b['id'],json=dict(revision=b['revision'],design=edited)).raise_for_status()
        assert c.post('/api/comparison-projects',json=body).status_code==409
    # Origin survives server restart and needs no localStorage mapping.
    with TestClient(create_app(tmp_path)) as c:
        assert c.get('/api/projects/'+studies[1]['id']).json()['design']['comparisonSource']['projectId']==b['id']


def test_selection_validation_and_no_partial_copies(tmp_path):
    with TestClient(create_app(tmp_path)) as c:
        before=c.get('/api/projects').json()
        body=dict(referenceProjectId='baseline',referenceRevision=1,candidates=[dict(projectId='baseline',revision=1),dict(projectId='baseline',revision=1)])
        assert c.post('/api/comparison-projects',json=body).status_code==422
        body['candidates']=[dict(projectId='baseline',revision=1)]
        assert c.post('/api/comparison-projects',json=body).status_code==422
        body['candidates']=[dict(projectId='baseline',revision=1),dict(projectId='option-a',revision=99)]
        assert c.post('/api/comparison-projects',json=body).status_code==409
        assert c.get('/api/projects').json()==before


def test_benchmarks_are_computed_and_have_explicit_accuracy_boundary(tmp_path):
    with TestClient(create_app(tmp_path)) as c:
        r=c.get('/api/validation/benchmarks')
        assert r.status_code==200,r.text
        result=r.json()
        assert result['passed'] and len(result['checks'])==4
        assert len(result['fingerprint'])==64
        assert 'does not establish physical' in result['scope']
        for check in result['checks']:
            assert check['error']==pytest.approx(abs(check['observed']-check['expected']))
            assert check['error']<=check['tolerance']
