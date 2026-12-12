// VoltTwin JSON wire format v1. Right-handed, Y up. Array order never identifies a cell.
export type Vec3 = [number, number, number]
export type Point = [number, number]
export type Mode = 'Design'|'Connections'|'Environment'|'Experiments'|'Results'|'Compare'|'Traceability'
export type Check = {id:string; label:string; status:'pass'|'fail'|'warn'|'unknown'|'na'; detail:string; componentId?:string}
export type CellDef = {
  id:string; name:string; chemistry:string; shape:'cylindrical'|'prismatic'|'pouch';
  sizeM:Vec3; massKg:number; capacityAh:number; nominalV:number; resistanceOhm:number;
  minV:number; maxV:number; maxChargeA:number; maxDischargeA:number; chargeTempC:Point; dischargeTempC:Point;
  cpJkgK:number; ocv:Point[]; cost:number; source:string; provenance:Record<string,string>; status:string;
}
export type Cell = {id:string; group:number; positionM:Vec3; rotationDeg:Vec3; polarity:1|-1}
export type Step = {kind:'charge'|'discharge'|'cv'|'rest'|'power'|'pulse'|'csv'; durationS:number; rateC?:number; powerW?:number; cutoffC?:number; periodS?:number; duty?:number; points?:Point[]; quantity?:'currentA'|'powerW'}
export type Scenario = {name:string; ambientC:number; initialC:number; initialSoc:number; targetSoc:number; seed:number; variationPct:number; ambientRampC:number; solarW:number; fanFailureS:number|null; sampleS:number; maxStepS:number; steps:Step[]; repeats:number}
export type Curve = {lengthM:number;widthM:number;bendDeg:number}
export type Rack = {kind:'stack'|'rack';racks:number;levels:number;modulesPerLevel:number;seriesModules:number;shelfGapM:number;moduleGapM:number;aisleM:number}
export type RackMetrics = {moduleCount:number;seriesModules:number;parallelStrings:number;nominalV:number;capacityAh:number;nominalWh:number;usableWh:number;moduleMassKg:number;moduleCost:number;sizeM:Vec3}
export type Design = {
  comparisonSource?:{projectId:string;revision:number;designHash:string};
  schemaVersion:1; name:string; profile:'vehicle'|'solar'; cell:CellDef; series:number; parallel:number; cells:Cell[];
  layout:{kind:'grid'|'staggered'|'stacked';gapM:number;layers:number};
  enclosure:{shape:'rectangle'|'l'|'polygon'|'curved';sizeM:Vec3;polygon:Point[];wallM:number;curve?:Curve};
  rack?:Rack;
  cooling:{mode:'passive'|'air'|'plate'|'liquid'|'fixed';hWm2K:number;direction:'x'|'z'|'-x'|'-z';flowKgs:number;inletC:number;contactWk:number;fanW:number};
  sensors:{id:string;cellId:string}[]; scenario:Scenario;
  limits:{massKg:number|null;peakC:number;nominalV:Point;minUsableWh:number;maxChargeMin:number|null};
}
export type Metrics = {count:number;nominalV:number;capacityAh:number;nominalWh:number;usableWh:number;massKg:number;sizeM:Vec3;cost:number;currency:string;bom:{name:string;massKg:number;cost:number}[];rack?:RackMetrics}
export type Preflight = {valid:boolean;errors:string[];warnings:string[];checks:Check[];metrics:Metrics;thermalNodes:number;branches:number;interfaces:number}
export type Frame = {t:number;voltageV:number;currentA:number;requestedA:number;soc:number;minC:number;meanC:number;maxC:number;heatW:number;deliveredWh:number;acceptedWh:number;auxWh:number;bms:string;step:number;tempC:number[];cellSoc:number[];cellV:number[];cellA:number[];probesC:Record<string,number>}
export type RunEvent = {t:number;kind:string;message:string;cellId?:string}
/** Where a network run's generated heat ended up, in Wh. Absent on runs recorded before it was added. */
export type HeatBalance = {generatedWh:number;solarWh:number;cellsWh:number;enclosureWh:number;removedWh:number}
export type StudyResult = {schemaVersion:1;engine:string;version:string;status:'succeeded'|'terminated-by-limit'|'failed'|'cancelled';reason:string;cellIds:string[];frames:Frame[];events:RunEvent[];summary:{durationS:number;peakC:number;spreadC:number;deliveredWh:number;acceptedWh:number;lossWh:number;auxWh:number;chargeMin:number|null;ageingIndex:number;peakCellId:string;heatBalance?:HeatBalance};assumptions:string[];warnings:string[];model:string; [key:string]:unknown}
export type Project = {id:string;revision:number;designHash:string;design:Design}
export type Job = {id:string;projectId:string;revision:number;designHash:string;scenarioHash:string;engine:'network'|'pybamm';status:'queued'|'running'|'succeeded'|'terminated-by-limit'|'failed'|'cancelled';progressS:number;message:string}
export type RecordRun = {job:Job;result:StudyResult;design:Design;preflight:Preflight;comparisonSlot?:string}
export type ViewField = 'geometry'|'temperature'|'soc'|'voltage'|'current'|'topology'|'material'
export type ViewportProps = {design:Design;selected:string[];onSelect:(ids:string[])=>void;onChange:(d:Design)=>void;frame:Frame|null;cellIds:string[];field:ViewField;onField:(f:ViewField)=>void;mode:Mode;range?:Point;onUndo:()=>void;onRedo:()=>void}
export type WorkbenchProps = {
  projects:Project[]; project:Project; design:Design; catalogue:CellDef[]; mode:Mode; setMode:(m:Mode)=>void;
  selected:string[]; setSelected:(ids:string[])=>void; onChange:(d:Design)=>void; onOpen:(id:string)=>void;
  onClone:(name:string)=>void; onImport:(d:Design)=>void; onExport:()=>void; onUndo:()=>void; onRedo:()=>void;
  canUndo:boolean;canRedo:boolean; preflight:Preflight|null; job:Job|null; onRun:(engine?:'network'|'pybamm')=>void;
  onCancel:()=>void;onCompare:()=>void;onSweep:()=>void;status:string;error:string;clearError:()=>void;
  online:boolean;pybamm:boolean;busy:boolean;currentRun:RecordRun|null;stale:boolean; viewport:import('react').ReactNode; results:import('react').ReactNode;
}
export type ResultsProps = {mode:Mode;design:Design;run:RecordRun|null;runs:RecordRun[];stale:boolean;selected:string[];onSelect:(ids:string[])=>void;sample:number;onSample:(index:number)=>void;onRange:(range:Point|undefined)=>void;onCompare:()=>void;onRun:()=>void;onMode:(mode:Mode)=>void;busy:boolean;onSweep:()=>void;sweepRuns:RecordRun[];currentHashes:Record<string,string>;currentDesigns?:Record<string,Design>;preflight:Preflight|null;onOpenRun:(r:RecordRun)=>void;comparisonProjects:Project[];comparisonIds:string[];onComparisonIds:(ids:string[])=>void}
