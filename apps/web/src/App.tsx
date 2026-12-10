import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CellDef, Design, Job, Mode, Point, Preflight, Project, RecordRun, ViewField } from '@contracts'
import Workbench from './ui/Workbench'
import Viewport from './viewport/Viewport'
import Results from './results/Results'
import { api, ApiError, download, engineeringKey, readLocal, signature, writeLocal } from './api'
import baseline from '../../../data/presets/baseline.json'
import optionA from '../../../data/presets/option-a.json'
import optionB from '../../../data/presets/option-b.json'
import cellCatalogue from '../../../data/presets/catalogue.json'

const slots = ['baseline', 'option-a', 'option-b'] as const
const seedProjects: Project[] = [baseline, optionA, optionB].map((design, index) => ({id: slots[index], revision: 0, designHash: '', design: design as unknown as Design}))
const terminal = (job: Job) => !['queued', 'running'].includes(job.status)
type Draft = {design: Design; revision: number}
const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))

export default function App() {
  const [projects, setProjects] = useState<Project[]>(seedProjects)
  const [projectId, setProjectId] = useState('baseline')
  const [design, setDesign] = useState<Design>(baseline as unknown as Design)
  const [catalogue, setCatalogue] = useState<CellDef[]>(cellCatalogue as unknown as CellDef[])
  const [mode, setMode] = useState<Mode>('Design')
  const [selected, setSelected] = useState<string[]>([])
  const [history, setHistory] = useState<Design[]>([])
  const [future, setFuture] = useState<Design[]>([])
  const [preflight, setPreflight] = useState<Preflight | null>(null)
  const [online, setOnline] = useState(false)
  const [pybamm, setPybamm] = useState(false)
  const [status, setStatus] = useState('Connecting to workspace')
  const [error, setError] = useState('')
  const [job, setJob] = useState<Job | null>(null)
  const [currentRun, setCurrentRun] = useState<RecordRun | null>(null)
  const [runs, setRuns] = useState<RecordRun[]>([])
  const [sweepRuns, setSweepRuns] = useState<RecordRun[]>([])
  const [sample, setSample] = useState(0)
  const [field, setField] = useState<ViewField>('geometry')
  const [range, setRange] = useState<Point | undefined>()
  const [busy, setBusy] = useState(false)
  const [comparisonIds,setComparisonIds]=useState<string[]>(()=>readLocal<string[]>('volttwin-comparison-selection',[...slots]))
  const projectsRef = useRef(projects)
  const currentRef = useRef({id: projectId, design})
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve())
  const runLock = useRef(false)
  const cancelled = useRef(false)
  const jobRef = useRef<Job | null>(null)
  const conflict = useRef(new Set<string>())
  const dirty = useRef(false)
  const initialised = useRef(false)
  const comparisonMap = useRef(readLocal<Record<string, string>>('volttwin-comparison-slots', {}))
  const sweepIds = useRef(new Set(readLocal<string[]>('volttwin-sweep-runs', [])))
  projectsRef.current = projects
  currentRef.current = {id: projectId, design}
  jobRef.current = job
  const project = projects.find(p => p.id === projectId) || seedProjects[0]

  const installProject = useCallback((record: Project) => {
    projectsRef.current = [...projectsRef.current.filter(p => p.id !== record.id), record]
    setProjects(projectsRef.current)
  }, [])
  const captureDraft = useCallback((id: string, snapshot: Design) => {
    const saved = projectsRef.current.find(p => p.id === id)
    writeLocal(`volttwin-draft-${id}`, {design: snapshot, revision: saved?.revision ?? 0})
  }, [])
  const reportError = (err: unknown) => setError(err instanceof Error ? err.message : String(err))

  useEffect(() => {
    let disposed = false
    const load = async () => {
      try {
        const [capabilities, loaded, cells] = await Promise.all([
          api<{network: boolean; pybamm: boolean}>('/capabilities'),
          api<Project[]>('/projects'), api<CellDef[]>('/catalogue'),
        ])
        if (disposed) return
        setOnline(true)
        setPybamm(Boolean(capabilities.pybamm))
        setCatalogue(cells)
        if (!initialised.current) {
          const preferred = readLocal<string>('volttwin-active-project', 'baseline')
          const chosen = loaded.find(p => p.id === preferred) || loaded.find(p => p.id === 'baseline') || loaded[0]
          if (!chosen) throw new Error('The server returned no projects.')
          const recovered = readLocal<Draft | null>(`volttwin-draft-${chosen.id}`, null)
          const keepLocal = dirty.current ? currentRef.current.design : recovered?.design
          if (keepLocal && recovered && recovered.revision !== chosen.revision && engineeringKey(keepLocal) !== engineeringKey(chosen.design)) {
            conflict.current.add(chosen.id)
            setError('The saved project changed after this local draft. Your draft is preserved. Clone it to keep both versions.')
          }
          setProjects(loaded)
          projectsRef.current = loaded
          setProjectId(chosen.id)
          setDesign(keepLocal || chosen.design)
          initialised.current = true
          setStatus(keepLocal ? 'Recovered local draft' : 'All changes saved')
          const jobs = await api<Job[]>('/runs')
          const finished = jobs.filter(j => terminal(j)).slice(0, 18)
          const records = await Promise.allSettled(finished.map(j => api<RecordRun>(`/runs/${j.id}/result`)))
          if (disposed) return
          const available = records.flatMap(r => r.status === 'fulfilled' ? [{...r.value, comparisonSlot: comparisonMap.current[r.value.job.projectId]}] : [])
          setRuns(available.filter(r => !sweepIds.current.has(r.job.id)))
          setSweepRuns(available.filter(r => sweepIds.current.has(r.job.id)))
          const latest = available.find(r => r.job.projectId === chosen.id && !sweepIds.current.has(r.job.id))
          if (latest) { setCurrentRun(latest); setSample(latest.result.frames.length - 1) }
        }
      } catch (err) {
        if (!disposed) {
          setOnline(false)
          setStatus('Backend offline · editor available')
        }
      }
    }
    void load()
    const retry = window.setInterval(() => { if (!initialised.current) void load() }, 8000)
    return () => { disposed = true; clearInterval(retry) }
  }, [])

  const saveDesign = useCallback((id: string, snapshot: Design): Promise<Project> => {
    const save = async () => {
      const saved = projectsRef.current.find(p => p.id === id)
      if (!saved) throw new Error('This project is unavailable. Import the local draft into a new project.')
      if (conflict.current.has(id)) throw new Error('This project has a concurrent edit. Clone your draft to keep both versions.')
      if (signature(saved.design) === signature(snapshot) && saved.revision > 0) return saved
      setStatus('Saving design')
      try {
        const record = await api<Project>(`/projects/${encodeURIComponent(id)}`, {design: snapshot, revision: saved.revision}, 'PUT')
        installProject(record)
        writeLocal(`volttwin-draft-${id}`, {design: snapshot, revision: record.revision})
        setStatus('All changes saved')
        return record
      } catch (err) {
        captureDraft(id, snapshot)
        if (err instanceof ApiError && err.status === 409) conflict.current.add(id)
        setStatus('Draft preserved locally')
        throw err
      }
    }
    const request = saveQueue.current.catch(() => undefined).then(save)
    saveQueue.current = request
    return request
  }, [captureDraft, installProject])

  useEffect(() => {
    if (!initialised.current) return
    captureDraft(projectId, design)
    if (!online || conflict.current.has(projectId)) return
    const timer = window.setTimeout(() => void saveDesign(projectId, design).catch(reportError), 700)
    return () => clearTimeout(timer)
  }, [design, projectId, online, saveDesign, captureDraft])

  useEffect(() => {
    let obsolete = false
    setPreflight(null)
    if (!online) return
    const timer = window.setTimeout(() => {
      api<Preflight>('/preflight', {design}).then(value => {if (!obsolete) setPreflight(value)}).catch(err => {
        if (!obsolete) setError(`Preflight could not complete. ${err.message}`)
      })
    }, 300)
    return () => { obsolete = true; clearTimeout(timer) }
  }, [design, online])

  const change = useCallback((next: Design) => {
    if (signature(next) === signature(currentRef.current.design)) return
    setHistory(items => [...items.slice(-79), currentRef.current.design])
    setFuture([])
    dirty.current = true
    setDesign(next)
    setStatus('Unsaved changes')
    captureDraft(currentRef.current.id, next)
    setSelected(ids => ids.filter(id => next.cells.some(cell => cell.id === id)))
  }, [captureDraft])
  const undo = useCallback(() => {
    setHistory(items => {
      if (!items.length) return items
      setFuture(old => [currentRef.current.design, ...old])
      setDesign(items[items.length - 1])
      return items.slice(0, -1)
    })
  }, [])
  const redo = useCallback(() => {
    setFuture(items => {
      if (!items.length) return items
      setHistory(old => [...old, currentRef.current.design])
      setDesign(items[0])
      return items.slice(1)
    })
  }, [])
  const activate = (record: Project, snapshot = record.design) => {
    setProjectId(record.id)
    setDesign(snapshot)
    setHistory([])
    setFuture([])
    setSelected([])
    setRange(undefined)
    dirty.current = false
    writeLocal('volttwin-active-project', record.id)
    const latest = runs.find(r => r.job.projectId === record.id)
    setCurrentRun(latest || null)
    setSample(latest ? Math.max(0, latest.result.frames.length - 1) : 0)
  }
  const openProject = async (id: string) => {
    try {
      captureDraft(projectId, design)
      if (online) await saveDesign(projectId, design)
      const record = projectsRef.current.find(p => p.id === id)
      if (!record) return
      const draft = readLocal<Draft | null>(`volttwin-draft-${id}`, null)
      activate(record, draft && draft.revision === record.revision ? draft.design : record.design)
    } catch (err) { reportError(err) }
  }
  const createProject = async (snapshot: Design) => {
    try {
      if (!online) throw new Error('Start the backend to create a persisted project. Your current editor draft is retained locally.')
      const {comparisonSource,...original}=snapshot
      const record = await api<Project>('/projects', {design: original})
      installProject(record)
      activate(record)
      setStatus('New project saved')
    } catch (err) { reportError(err) }
  }

  const awaitRun = async (record: Project, engine: Job['engine'], slot?: string, sweep = false) => {
    if (cancelled.current) return null
    let active = await api<Job>('/runs', {projectId: record.id, revision: record.revision, engine})
    setJob(active)
    jobRef.current = active
    if (sweep) {
      sweepIds.current.add(active.id)
      writeLocal('volttwin-sweep-runs', [...sweepIds.current])
    }
    while (!terminal(active)) {
      if (cancelled.current) active = await api<Job>(`/runs/${active.id}/cancel`, {})
      else { await sleep(450); active = await api<Job>(`/runs/${active.id}`) }
      setJob(active)
      jobRef.current = active
    }
    let value: RecordRun
    try { value = await api<RecordRun>(`/runs/${active.id}/result`) } catch {
      if (active.status === 'cancelled') { setStatus('Simulation cancelled'); return null }
      throw new Error(active.message || 'The solver did not produce a result. Check the protocol and preflight details.')
    }
    value.comparisonSlot = slot || comparisonMap.current[record.id]
    if (sweep) setSweepRuns(items => [value, ...items.filter(r => r.job.id !== active.id)].slice(0, 12))
    else setRuns(items => [value, ...items.filter(r => r.job.id !== active.id)].slice(0, 24))
    return value
  }
  const operation = async (task: () => Promise<void>) => {
    if (runLock.current) return
    runLock.current = true
    cancelled.current = false
    setBusy(true)
    setError('')
    try {
      if (!online) throw new Error('The Python backend is offline. Start VoltTwin to run a study.')
      await task()
    } catch (err) { reportError(err) }
    finally { runLock.current = false; setBusy(false) }
  }
  const run = (engine: Job['engine'] = 'network') => void operation(async () => {
    const saved = await saveDesign(projectId, design)
    setMode('Results')
    const value = await awaitRun(saved, engine)
    if (value && currentRef.current.id === saved.id) {
      setCurrentRun(value)
      setSample(Math.max(0, value.result.frames.length - 1))
      if (engine === 'network') setField('temperature')
      setStatus(value.result.reason)
    }
  })
  const cancel = () => {
    cancelled.current = true
    const active = jobRef.current
    if (active && !terminal(active)) api<Job>(`/runs/${active.id}/cancel`, {}).then(setJob).catch(reportError)
  }
  const ensureStudy = async (snapshot: Design) => {
    const existing = projectsRef.current.find(p => engineeringKey(p.design) === engineeringKey(snapshot) && p.revision > 0)
    if (existing) return existing
    const record = await api<Project>('/projects', {design: snapshot})
    installProject(record)
    return record
  }
  const compare = () => void operation(async () => {
    const ids=[...new Set(comparisonIds)]
    if(ids.length<2||ids.length>4)throw new Error('Choose two to four saved designs.')
    const saved = await saveDesign(projectId, design)
    const candidates=ids.map(id=>{
      const p=projectsRef.current.find(p=>p.id===id)
      if(!p)throw new Error('A selected design is unavailable. Choose it again.')
      return {projectId:id,revision:p.revision}
    })
    const studies=await api<Project[]>('/comparison-projects',{referenceProjectId:saved.id,referenceRevision:saved.revision,candidates})
    for(const study of studies)installProject(study)
    setMode('Compare')
    for (const study of studies) {
      if (cancelled.current) break
      const source=study.design.comparisonSource!
      setStatus('Comparing '+(projectsRef.current.find(p=>p.id===source.projectId)?.design.name??study.design.name))
      await awaitRun(study, 'network', source.projectId)
    }
    setStatus(cancelled.current ? 'Comparison cancelled' : 'Comparison results ready')
  })
  const sweep = () => void operation(async () => {
    const saved = await saveDesign(projectId, design)
    setSweepRuns([])
    setMode('Compare')
    const temperatures = [25, 35, 45]
    for (const temperature of temperatures) {
      for (const rate of [0.5, 1]) {
        if (cancelled.current) break
        const snapshot = structuredClone(saved.design)
        snapshot.name = `${saved.design.name} · ${temperature} °C / ${rate}C study`
        snapshot.scenario.ambientC = temperature
        snapshot.scenario.initialC = temperature
        snapshot.scenario.name = `${temperature} °C / ${rate}C sensitivity`
        snapshot.scenario.steps = snapshot.scenario.steps.map(step => ['charge', 'discharge', 'pulse'].includes(step.kind) ? {...step, rateC: rate} : step)
        const study = await ensureStudy(snapshot)
        setStatus(`Sensitivity · ${temperature} °C · ${rate}C`)
        await awaitRun(study, 'network', undefined, true)
      }
    }
    setStatus(cancelled.current ? 'Sensitivity study cancelled' : 'Six-point sensitivity study ready')
  })

  const stale = Boolean(currentRun && engineeringKey(currentRun.design) !== engineeringKey(design))
  const compatible = currentRun && !stale && currentRun.job.engine === 'network'
  const frame = compatible ? currentRun.result.frames[Math.max(0, Math.min(sample, currentRun.result.frames.length - 1))] || null : null
  const currentHashes = useMemo(() => Object.fromEntries(projects.map(p => [p.id,
    p.id === projectId && engineeringKey(design) !== engineeringKey(p.design) ? '__unsaved__' : p.designHash,
  ])), [projects, projectId, design])
  const openRun = (record: RecordRun) => {
    const current = projectsRef.current.find(p => p.id === record.job.projectId)
    if (current) {
      captureDraft(projectId, design)
      activate(current)
    }
    setCurrentRun(record)
    setSample(Math.max(0, record.result.frames.length - 1))
    setMode('Results')
    setField(record.job.engine === 'network' ? 'temperature' : 'geometry')
  }
  const results = <Results mode={mode} design={design} run={currentRun} runs={runs} stale={stale}
    selected={selected} onSelect={setSelected} sample={sample} onSample={setSample} onRange={setRange}
    onCompare={compare} onRun={() => run()} onMode={setMode} busy={busy} onSweep={sweep}
    comparisonProjects={projects.filter(p=>!p.design.comparisonSource)} comparisonIds={comparisonIds} onComparisonIds={ids=>{setComparisonIds(ids);writeLocal('volttwin-comparison-selection',ids)}}
    sweepRuns={sweepRuns} currentHashes={currentHashes} currentDesigns={Object.fromEntries(projects.map(p => [p.id, p.id === projectId ? design : p.design]))} preflight={preflight} onOpenRun={openRun} />
  const viewport = <Viewport design={design} selected={selected} onSelect={setSelected} onChange={change}
    frame={frame} cellIds={compatible ? currentRun.result.cellIds : []} field={frame ? field : ['geometry', 'topology', 'material'].includes(field) ? field : 'geometry'}
    onField={setField} mode={mode} range={range} onUndo={undo} onRedo={redo} />

  return <Workbench projects={projects} project={project} design={design} catalogue={catalogue} mode={mode} setMode={setMode}
    selected={selected} setSelected={setSelected} onChange={change} onOpen={id => void openProject(id)}
    onClone={name => void createProject({...structuredClone(design), name})} onImport={d => void createProject(d)}
    onExport={() => download(`${design.name.replace(/[^a-z0-9-]/gi, '_')}.json`, JSON.stringify(design, null, 2))}
    onUndo={undo} onRedo={redo} canUndo={history.length > 0} canRedo={future.length > 0}
    preflight={preflight} job={job} onRun={run} onCancel={cancel} onCompare={compare} onSweep={sweep}
    status={status} error={error} clearError={() => setError('')} online={online} pybamm={pybamm} busy={busy}
    currentRun={currentRun} stale={stale} viewport={viewport} results={results} />
}
