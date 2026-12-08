import { useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitFork,
  Play,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  SkipForward,
  X,
} from 'lucide-react';
import {
  DEMO_SCRIPT,
  MemoryMeshEngine,
  NaiveRAGBaseline,
  SOURCES,
  type Claim,
  type ClaimStatus,
  type DecisionAction,
  type DecisionRecord,
} from './engine';

type TabId = 'console' | 'graph' | 'timeline' | 'conflicts' | 'ask';

const STATUS_BADGE: Record<ClaimStatus, string> = {
  ACTIVE: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  HISTORICAL: 'border-slate-500/40 bg-slate-500/10 text-slate-400 line-through opacity-80',
  DISPUTED: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
  STALE: 'border-dashed border-orange-500/75 bg-orange-500/10 text-orange-300',
  QUARANTINED: 'border-red-500/50 bg-red-500/15 text-red-300',
  RETRACTED: 'border-zinc-600 bg-zinc-700/20 text-zinc-400',
};

const ACTION_BADGE: Record<DecisionAction, string> = {
  INSERT: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
  MERGE_DUPLICATE: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  MODIFY: 'border-teal-500/40 bg-teal-500/10 text-teal-300',
  REPLACE: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  COEXIST: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300',
  BACKFILL: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
  DISPUTE: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
  REJECT: 'border-red-500/50 bg-red-500/15 text-red-300',
  RETRACT: 'border-zinc-500/50 bg-zinc-500/15 text-zinc-300',
};

const NODE_COLORS: Record<ClaimStatus, { border: string; bg: string; text: string }> = {
  ACTIVE: { border: '#22c55e', bg: '#081d13', text: '#86efac' },
  HISTORICAL: { border: '#64748b', bg: '#0e131b', text: '#94a3b8' },
  DISPUTED: { border: '#f59e0b', bg: '#211606', text: '#fcd34d' },
  STALE: { border: '#f97316', bg: '#231206', text: '#fdba74' },
  QUARANTINED: { border: '#ef4444', bg: '#230a0d', text: '#fca5a5' },
  RETRACTED: { border: '#52525b', bg: '#131316', text: '#a1a1aa' },
};

const PRESET_QUESTIONS = [
  'What Python does Server A use?',
  'What did Server A use in February?',
  'Python version in staging?',
  'What breaks because of the migration?',
];

function ScoreBar({ dec }: { dec: DecisionRecord }) {
  const r = 0.35 * dec.scores.recency;
  const t = 0.3 * dec.scores.trust;
  const c = 0.2 * dec.scores.changeCue;
  const b = 0.15 * dec.scores.corroboration;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
        <span>SCORE</span>
        <span className="text-slate-200">{dec.scores.total.toFixed(2)}</span>
      </div>
      <div className="relative flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div style={{ width: `${r * 100}%` }} className="bg-cyan-400" title={`recency ${dec.scores.recency}`} />
        <div style={{ width: `${t * 100}%` }} className="bg-emerald-400" title={`trust ${dec.scores.trust}`} />
        <div style={{ width: `${c * 100}%` }} className="bg-amber-400" title={`cue ${dec.scores.changeCue}`} />
        <div style={{ width: `${b * 100}%` }} className="bg-violet-400" title={`corrob ${dec.scores.corroboration}`} />
        <div className="absolute top-0 bottom-0 left-[35%] w-px bg-red-400/70" />
        <div className="absolute top-0 bottom-0 left-[60%] w-px bg-emerald-300/80" />
      </div>
      <div className="flex flex-wrap gap-2 font-mono text-[10px] text-slate-400">
        <span>rec:{dec.scores.recency}</span>
        <span>trust:{dec.scores.trust}</span>
        <span>cue:{dec.scores.changeCue}</span>
        <span>corr:{dec.scores.corroboration}</span>
      </div>
    </div>
  );
}

export default function App() {
  const [engineRef] = useState(() => new MemoryMeshEngine('2025-01-01'));
  const [naiveRef] = useState(() => new NaiveRAGBaseline());
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  const [activeTab, setActiveTab] = useState<TabId>('console');
  const [inputText, setInputText] = useState('');
  const [sourceId, setSourceId] = useState('engineer');
  const [clockDate, setClockDate] = useState('2025-01-01');
  const [demoStep, setDemoStep] = useState(0);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);

  // Timeline state
  const [timelineDate, setTimelineDate] = useState('2025-03-05');

  // Ask state
  const [askQuery, setAskQuery] = useState(PRESET_QUESTIONS[0]);
  const [askScope, setAskScope] = useState<'global' | 'prod' | 'staging'>('global');
  const [askAsOf, setAskAsOf] = useState('');
  const [showNaiveInAsk, setShowNaiveInAsk] = useState(true);

  const claims = engineRef.getClaims();
  const decisions = engineRef.getDecisions();
  const naiveEntries = naiveRef.getEntries();

  const openConflicts = claims.filter(
    (c) => c.status === 'DISPUTED' || c.status === 'STALE' || c.status === 'QUARANTINED',
  );

  const resetAll = () => {
    engineRef.reset('2025-01-01');
    naiveRef.reset();
    setClockDate('2025-01-01');
    setDemoStep(0);
    setSelectedClaimId(null);
    bump();
  };

  const handleIngest = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    engineRef.ingest(trimmed, sourceId, clockDate);
    naiveRef.append(trimmed, engineRef.getSource(sourceId).name, clockDate);
    setInputText('');
    bump();
  };

  const stepDemoNext = () => {
    if (demoStep >= DEMO_SCRIPT.length) return;
    const step = DEMO_SCRIPT[demoStep];
    engineRef.ingest(step.text, step.sourceId, step.at);
    naiveRef.append(step.text, engineRef.getSource(step.sourceId).name, step.at);
    setClockDate(step.at);
    setTimelineDate(step.at);
    setDemoStep(demoStep + 1);
    bump();
  };

  const loadDemoScriptStart = () => {
    resetAll();
    const first = DEMO_SCRIPT[0];
    engineRef.ingest(first.text, first.sourceId, first.at);
    naiveRef.append(first.text, engineRef.getSource(first.sourceId).name, first.at);
    setClockDate(first.at);
    setTimelineDate(first.at);
    setDemoStep(1);
    bump();
  };

  const handleResolve = (claimId: string, mode: 'ACCEPT_NEW' | 'KEEP_OLD' | 'SCOPE_BOTH') => {
    engineRef.resolveConflict(claimId, mode);
    bump();
  };

  // Headline side-by-side query on Console
  const consoleMeshAnswer = engineRef.retrieve({ query: 'What Python does Server A use?' });
  const consoleNaiveAnswer = naiveRef.query('What Python does Server A use?');

  // Ask query evaluation
  const askMeshResult = engineRef.retrieve({
    query: askQuery,
    asOf: askAsOf || undefined,
    scope: askScope === 'global' ? undefined : { env: askScope },
  });
  const askNaiveResult = naiveRef.query(askQuery);

  // Timeline evaluation
  const timelineResult = engineRef.retrieve({
    query: 'What Python does Server A use?',
    asOf: timelineDate,
  });

  // React Flow graph build
  const { flowNodes, flowEdges } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const subjects = Array.from(new Set(claims.map((c) => c.subject)));

    subjects.forEach((subject, sIdx) => {
      const subClaims = claims.filter((c) => c.subject === subject);
      const yBase = 40 + sIdx * 360;
      const allRetracted = subClaims.length > 0 && subClaims.every((c) => c.status === 'RETRACTED');

      nodes.push({
        id: `ent-${subject}`,
        position: { x: 40, y: yBase + 100 },
        data: {
          label: (
            <div className="text-left">
              <div className="font-mono text-[10px] text-cyan-400">ENTITY</div>
              <div className="font-mono text-sm font-bold text-slate-100">{subject}</div>
            </div>
          ),
        },
        style: {
          background: '#0c121e',
          border: `1.5px solid ${allRetracted ? '#52525b' : '#00e5ff'}`,
          borderRadius: 10,
          padding: 10,
          width: 155,
          opacity: allRetracted ? 0.55 : 1,
        },
      });

      subClaims.forEach((claim, cIdx) => {
        const col = Math.floor(cIdx / 4);
        const row = cIdx % 4;
        const colors = NODE_COLORS[claim.status];
        const scopeTag = Object.entries(claim.scope)
          .map(([k, v]) => `${k}=${v}`)
          .join(',');

        nodes.push({
          id: claim.id,
          position: { x: 260 + col * 265, y: yBase + row * 98 },
          data: {
            label: (
              <div className="text-left">
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span style={{ color: colors.text }}>{claim.status}</span>
                  <span className="text-slate-400">{(claim.confidence * 100).toFixed(0)}%</span>
                </div>
                <div className="truncate font-mono text-xs font-semibold text-slate-100">
                  {claim.object}
                </div>
                <div className="truncate font-mono text-[10px] text-slate-400">
                  {claim.predicate}
                  {scopeTag ? ` [${scopeTag}]` : ''}
                </div>
              </div>
            ),
          },
          style: {
            background: colors.bg,
            border: `${claim.status === 'STALE' ? '2px dashed' : '1.5px solid'} ${colors.border}`,
            borderRadius: 8,
            padding: 8,
            width: 215,
            cursor: 'pointer',
            opacity: claim.status === 'HISTORICAL' || claim.status === 'RETRACTED' ? 0.65 : 1,
          },
        });

        edges.push({
          id: `e-${subject}-${claim.id}`,
          source: `ent-${subject}`,
          target: claim.id,
          style: { stroke: '#233044' },
        });

        if (claim.replaces) {
          edges.push({
            id: `rep-${claim.id}-${claim.replaces}`,
            source: claim.id,
            target: claim.replaces,
            label: 'replaces',
            animated: true,
            style: { stroke: '#22c55e', strokeWidth: 1.5 },
            labelStyle: { fill: '#86efac', fontSize: 10 },
            labelBgStyle: { fill: '#07090d' },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#22c55e' },
          });
        }

        if (claim.refines) {
          edges.push({
            id: `ref-${claim.id}-${claim.refines}`,
            source: claim.id,
            target: claim.refines,
            label: 'refines',
            style: { stroke: '#14b8a6', strokeWidth: 1.5 },
            labelStyle: { fill: '#5eead4', fontSize: 10 },
            labelBgStyle: { fill: '#07090d' },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#14b8a6' },
          });
        }

        for (const depId of claim.dependsOn) {
          const isStale = claim.status === 'STALE';
          edges.push({
            id: `dep-${claim.id}-${depId}`,
            source: claim.id,
            target: depId,
            label: 'dependsOn',
            animated: isStale,
            style: {
              stroke: isStale ? '#f97316' : '#38bdf8',
              strokeDasharray: '4 4',
              strokeWidth: isStale ? 2 : 1.4,
            },
            labelStyle: { fill: isStale ? '#fdba74' : '#7dd3fc', fontSize: 10 },
            labelBgStyle: { fill: '#07090d' },
            markerEnd: { type: MarkerType.ArrowClosed, color: isStale ? '#f97316' : '#38bdf8' },
          });
        }

        for (const conId of claim.contradicts ?? []) {
          if (claim.id < conId) {
            edges.push({
              id: `con-${claim.id}-${conId}`,
              source: claim.id,
              target: conId,
              label: 'contradicts',
              animated: claim.status === 'DISPUTED',
              style: { stroke: '#f59e0b', strokeWidth: 1.5 },
              labelStyle: { fill: '#fcd34d', fontSize: 10 },
              labelBgStyle: { fill: '#07090d' },
            });
          }
        }
      });
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [claims]);

  const selectedClaim = claims.find((c) => c.id === selectedClaimId) ?? null;

  const tabs: Array<{ id: TabId; label: string; icon: typeof Activity; badge?: number }> = [
    { id: 'console', label: 'Live Console', icon: Activity },
    { id: 'graph', label: 'Memory Graph', icon: GitFork },
    { id: 'timeline', label: 'Timeline + Time Travel', icon: Clock },
    { id: 'conflicts', label: 'Conflict Inbox', icon: AlertTriangle, badge: openConflicts.length },
    { id: 'ask', label: 'Ask', icon: Search },
  ];

  // Timeline SVG scale
  const tlStart = Date.parse('2024-01-01');
  const tlEnd = Date.parse('2025-05-01');
  const tlX = (iso: string) => {
    const ms = Math.min(tlEnd, Math.max(tlStart, Date.parse(iso)));
    return 140 + ((ms - tlStart) / (tlEnd - tlStart)) * 760;
  };

  return (
    <div className="min-h-screen bg-[#07090d] text-[#eef2f6]">
      {/* Header + 5 Tabs */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#07090d]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded border border-cyan-400/50 bg-cyan-500/10 font-mono text-xs font-bold text-cyan-300">
              MM
            </span>
            <div>
              <span className="font-semibold tracking-tight">MemoryMesh</span>
              <span className="ml-2 hidden font-mono text-[11px] text-slate-400 sm:inline">
                Conflict-Aware Bitemporal Memory
              </span>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${active
                      ? 'border border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                    }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span className="rounded-full bg-amber-500/20 px-1.5 font-mono text-[10px] text-amber-300">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300">
              CLK {clockDate}
            </span>
            <button
              type="button"
              onClick={resetAll}
              className="flex items-center gap-1 rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-400 hover:border-cyan-500/40 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5">
        {/* TAB 1: LIVE CONSOLE */}
        {activeTab === 'console' && (
          <div className="space-y-4">
            {/* Demo Script Stepper Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-[#0b111b] p-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-cyan-300">
                  <Play className="h-3.5 w-3.5" />
                  Demo Script ({demoStep}/{DEMO_SCRIPT.length})
                </div>
                <p className="mt-1 text-xs text-slate-200">
                  {demoStep === 0
                    ? 'Click "Load demo script" to start the 11-step deterministic scenario on 2025-01-01.'
                    : `Step ${demoStep}: ${DEMO_SCRIPT[demoStep - 1].narration}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadDemoScriptStart}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
                >
                  Load demo script
                </button>
                <button
                  type="button"
                  disabled={demoStep >= DEMO_SCRIPT.length}
                  onClick={stepDemoNext}
                  className="flex items-center gap-1 rounded-lg bg-cyan-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-40"
                >
                  Next <SkipForward className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* LEFT: Input + Source + Clock */}
              <section className="space-y-4 lg:col-span-4">
                <form
                  onSubmit={handleIngest}
                  className="space-y-3.5 rounded-xl border border-slate-800 bg-[#0c1017] p-4"
                >
                  <div className="font-mono text-xs uppercase tracking-wider text-cyan-300">
                    Ingest Memory
                  </div>
                  <textarea
                    rows={3}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="e.g. Server A migrated to Python 3.12 on 2025-03-01."
                    className="w-full rounded-lg border border-slate-800 bg-[#07090d] p-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />

                  <div>
                    <label className="mb-1 block font-mono text-[11px] uppercase text-slate-400">
                      Source
                    </label>
                    <select
                      value={sourceId}
                      onChange={(e) => setSourceId(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-[#07090d] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                    >
                      {SOURCES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (trust {s.trust.toFixed(2)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-mono text-[11px] uppercase text-slate-400">
                      Simulated Clock Date
                    </label>
                    <input
                      type="date"
                      value={clockDate}
                      onChange={(e) => {
                        setClockDate(e.target.value);
                        engineRef.setClockDate(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-800 bg-[#07090d] px-3 py-1.5 font-mono text-xs text-slate-100"
                    />
                  </div>

                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Ingest Claim
                  </button>
                </form>

                {/* Active/All Claims List */}
                <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0c1017] p-4">
                  <div className="font-mono text-xs uppercase text-slate-400">
                    Claims ({claims.length})
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {claims.length === 0 ? (
                      <p className="text-xs text-slate-600">No claims yet.</p>
                    ) : (
                      claims.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedClaimId(c.id)}
                          className="w-full rounded-lg border border-slate-800 bg-[#07090d] p-2.5 text-left hover:border-cyan-500/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs text-slate-200">
                              {c.subject} · {c.object}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${STATUS_BADGE[c.status]}`}
                            >
                              {c.status}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[10px] text-slate-500">
                            {c.predicate} · conf {(c.confidence * 100).toFixed(0)}% · {c.validFrom}→
                            {c.validTo ?? 'now'}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </section>

              {/* CENTER: Decision Feed */}
              <section className="space-y-3 lg:col-span-4">
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0c1017] px-4 py-2.5">
                  <span className="font-mono text-xs uppercase text-cyan-300">Decision Feed</span>
                  <span className="font-mono text-xs text-slate-400">{decisions.length}</span>
                </div>
                <div className="max-h-[70vh] space-y-2.5 overflow-y-auto pr-1">
                  {decisions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-800 bg-[#0c1017] p-8 text-center text-xs text-slate-500">
                      Click "Load demo script" or ingest a claim to see Decision Records.
                    </div>
                  ) : (
                    [...decisions].reverse().map((dec) => (
                      <div
                        key={dec.id}
                        className="animate-feed-in space-y-2 rounded-xl border border-slate-800 bg-[#0c1017] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${ACTION_BADGE[dec.action]}`}
                            >
                              {dec.action}
                            </span>
                            <span className="font-mono text-[11px] text-cyan-300">{dec.rule}</span>
                          </div>
                          <span className="font-mono text-[10px] text-slate-500">{dec.at}</span>
                        </div>
                        <div className="rounded bg-[#07090d] px-2.5 py-1.5 text-xs text-slate-200">
                          “{dec.input}”
                        </div>
                        <p className="text-xs text-slate-300">{dec.rationale}</p>
                        <ScoreBar dec={dec} />
                        {dec.cascade.length > 0 && (
                          <div className="rounded border border-dashed border-orange-500/60 bg-orange-500/10 px-2.5 py-1 font-mono text-[11px] text-orange-300">
                            CASCADE:{' '}
                            {dec.cascade.map((c) => `${c.claimId} → ${c.newStatus}`).join(', ')}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* RIGHT: Side-by-side Naive RAG comparison */}
              <section className="space-y-3 lg:col-span-4">
                <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0c1017] p-4">
                  <div className="font-mono text-xs uppercase text-amber-300">
                    “What Python does Server A use?”
                  </div>
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      MEMORYMESH
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-100">
                      {claims.length === 0 ? 'No memories yet.' : consoleMeshAnswer.answer}
                    </p>
                  </div>
                  <div className="rounded-lg border border-red-500/40 bg-red-500/5 p-3">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] text-red-300">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      NAIVE RAG (APPEND-ONLY)
                    </div>
                    <p className="mt-1 text-sm font-semibold text-red-100">
                      {naiveEntries.length === 0 ? 'No chunks yet.' : consoleNaiveAnswer.answer}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0c1017] p-4">
                  <div className="font-mono text-xs uppercase text-slate-400">
                    Naive RAG Chunks ({naiveEntries.length})
                  </div>
                  <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                    {[...naiveEntries].reverse().map((e) => (
                      <div
                        key={e.id}
                        className="rounded border border-slate-800/80 bg-[#07090d] p-2 text-xs"
                      >
                        <div className="flex justify-between font-mono text-[10px] text-slate-500">
                          <span>{e.sourceName}</span>
                          <span>{e.at}</span>
                        </div>
                        <p className="mt-0.5 text-slate-300">{e.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: MEMORY GRAPH */}
        {activeTab === 'graph' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-400">
                Click any claim node to inspect its evidence chain, source trust, and Decision Records.
              </p>
              <div className="flex flex-wrap gap-2 font-mono text-[10px]">
                {(['ACTIVE', 'HISTORICAL', 'DISPUTED', 'STALE', 'QUARANTINED', 'RETRACTED'] as ClaimStatus[]).map(
                  (st) => (
                    <span key={st} className={`rounded border px-2 py-0.5 ${STATUS_BADGE[st]}`}>
                      {st}
                    </span>
                  ),
                )}
              </div>
            </div>
            <div className="h-[620px] w-full overflow-hidden rounded-xl border border-slate-800 bg-[#07090d]">
              <ReactFlow
                nodes={flowNodes}
                edges={flowEdges}
                fitView
                colorMode="dark"
                onNodeClick={(_e, node) => {
                  if (!node.id.startsWith('ent-')) setSelectedClaimId(node.id);
                }}
              >
                <Background color="#172030" gap={20} />
                <Controls />
              </ReactFlow>
            </div>
          </div>
        )}

        {/* TAB 3: TIMELINE + TIME TRAVEL */}
        {activeTab === 'timeline' && (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0c1017] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs uppercase text-cyan-300">
                    Valid-Time Slider (asOf: {timelineDate})
                  </span>
                  <div className="mt-1 text-sm font-semibold text-slate-100">
                    Answer at {timelineDate}:{' '}
                    <span className="font-mono text-cyan-300">{timelineResult.answer}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '2024 Backfill', date: '2024-06-15' },
                    { label: 'Feb 15 (3.10)', date: '2025-02-15' },
                    { label: 'Mar 5 (3.12)', date: '2025-03-05' },
                    { label: 'Mar 15 (3.12.4)', date: '2025-03-15' },
                  ].map((p) => (
                    <button
                      key={p.date}
                      type="button"
                      onClick={() => setTimelineDate(p.date)}
                      className="rounded border border-slate-800 bg-[#07090d] px-2.5 py-1 font-mono text-xs text-slate-300 hover:border-cyan-500/40"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="range"
                min={tlStart}
                max={tlEnd}
                step={86_400_000}
                value={Math.min(tlEnd, Math.max(tlStart, Date.parse(timelineDate) || tlStart))}
                onChange={(e) =>
                  setTimelineDate(new Date(Number(e.target.value)).toISOString().slice(0, 10))
                }
                className="w-full accent-cyan-400"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#07090d] p-3">
              <svg
                viewBox={`0 0 940 ${Math.max(240, claims.length * 32 + 70)}`}
                className="w-full min-w-[700px]"
              >
                {['2024-01-01', '2024-07-01', '2025-01-01', '2025-02-15', '2025-03-01', '2025-04-01'].map(
                  (tick) => {
                    const x = tlX(tick);
                    return (
                      <g key={tick}>
                        <line x1={x} y1={24} x2={x} y2={claims.length * 32 + 60} stroke="#162030" />
                        <text x={x} y={16} textAnchor="middle" fill="#8b98ab" fontSize={10} fontFamily="monospace">
                          {tick}
                        </text>
                      </g>
                    );
                  },
                )}

                {claims.map((c, idx) => {
                  const y = 36 + idx * 32;
                  const x1 = tlX(c.validFrom);
                  const x2 = Math.max(x1 + 14, tlX(c.validTo ?? '2025-05-01'));
                  const validAtSlider =
                    c.status !== 'QUARANTINED' &&
                    c.validFrom <= timelineDate &&
                    (!c.validTo || timelineDate < c.validTo);
                  const col = NODE_COLORS[c.status];
                  return (
                    <g
                      key={c.id}
                      onClick={() => setSelectedClaimId(c.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <text x={10} y={y + 13} fill="#94a3b8" fontSize={10} fontFamily="monospace">
                        {c.subject} · {c.id}
                      </text>
                      <rect
                        x={x1}
                        y={y}
                        width={x2 - x1}
                        height={18}
                        rx={4}
                        fill={col.border}
                        fillOpacity={validAtSlider ? 0.85 : 0.25}
                        stroke={validAtSlider ? '#00e5ff' : col.border}
                        strokeWidth={validAtSlider ? 1.8 : 1}
                        strokeDasharray={c.status === 'STALE' ? '4 3' : undefined}
                      />
                      <text x={x1 + 6} y={y + 12} fill="#f8fafc" fontSize={10} fontFamily="monospace">
                        {c.object} {Object.keys(c.scope).length ? `[${c.scope.env}]` : ''} ({c.status})
                      </text>
                    </g>
                  );
                })}

                <line
                  x1={tlX(timelineDate)}
                  y1={20}
                  x2={tlX(timelineDate)}
                  y2={claims.length * 32 + 60}
                  stroke="#00e5ff"
                  strokeWidth={2}
                />
              </svg>
            </div>
          </div>
        )}

        {/* TAB 4: CONFLICT INBOX */}
        {activeTab === 'conflicts' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-400">
                Resolve open DISPUTED, STALE, and QUARANTINED items. Every resolution logs a new DecisionRecord.
              </p>
              <span className="font-mono text-xs text-amber-300">
                {openConflicts.length} open item(s)
              </span>
            </div>

            {openConflicts.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-8 text-center text-sm text-emerald-300">
                No pending DISPUTED, STALE, or QUARANTINED items.
              </div>
            ) : (
              <div className="space-y-3">
                {openConflicts.map((c) => (
                  <div
                    key={c.id}
                    className="space-y-3 rounded-xl border border-slate-800 bg-[#0c1017] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`rounded border px-2 py-0.5 font-mono text-[10px] ${STATUS_BADGE[c.status]}`}>
                          {c.status}
                        </span>
                        <span className="font-mono text-xs text-cyan-300">{c.id}</span>
                        <span className="font-mono text-xs text-slate-400">
                          {c.subject} · {c.predicate} = <strong className="text-white">{c.object}</strong>
                        </span>
                      </div>
                      <span className="font-mono text-xs text-slate-400">
                        {engineRef.getSource(c.evidence[0]?.sourceId ?? '').name} (conf{' '}
                        {(c.confidence * 100).toFixed(0)}%)
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolve(c.id, 'ACCEPT_NEW')}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                      >
                        Accept new
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolve(c.id, 'KEEP_OLD')}
                        className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
                      >
                        Keep old
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolve(c.id, 'SCOPE_BOTH')}
                        className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
                      >
                        Scope both
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: ASK + PROVENANCE */}
        {activeTab === 'ask' && (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0c1017] p-4">
              <div className="flex flex-wrap gap-2">
                {PRESET_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setAskQuery(q);
                      setAskScope('global');
                      setAskAsOf('');
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs ${askQuery === q
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300'
                        : 'border-slate-800 bg-[#07090d] text-slate-300'
                      }`}
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <input
                  type="text"
                  value={askQuery}
                  onChange={(e) => setAskQuery(e.target.value)}
                  className="rounded-lg border border-slate-800 bg-[#07090d] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none md:col-span-6"
                />
                <select
                  value={askScope}
                  onChange={(e) => setAskScope(e.target.value as 'global' | 'prod' | 'staging')}
                  className="rounded-lg border border-slate-800 bg-[#07090d] px-3 py-2 text-xs text-slate-100 md:col-span-2"
                >
                  <option value="global">Scope: global</option>
                  <option value="prod">Scope: prod</option>
                  <option value="staging">Scope: staging</option>
                </select>
                <input
                  type="date"
                  value={askAsOf}
                  onChange={(e) => setAskAsOf(e.target.value)}
                  className="rounded-lg border border-slate-800 bg-[#07090d] px-3 py-2 font-mono text-xs text-slate-100 md:col-span-2"
                />
                <button
                  type="button"
                  onClick={() => setShowNaiveInAsk((s) => !s)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 md:col-span-2"
                >
                  {showNaiveInAsk ? 'Hide Naive RAG' : 'Compare Naive RAG'}
                </button>
              </div>
            </div>

            <div className={`grid grid-cols-1 gap-4 ${showNaiveInAsk ? 'lg:grid-cols-12' : ''}`}>
              <div className={`space-y-4 ${showNaiveInAsk ? 'lg:col-span-7' : ''}`}>
                <div className="rounded-xl border border-emerald-500/40 bg-[#0c1017] p-4">
                  <div className="font-mono text-xs uppercase text-emerald-300">MemoryMesh Answer</div>
                  <p className="mt-2 text-lg font-semibold text-white">{askMeshResult.answer}</p>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-[#0c1017] p-4">
                    <div className="font-mono text-xs uppercase text-slate-400">
                      Historical ({askMeshResult.historical.length})
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {askMeshResult.historical.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => setSelectedClaimId(h.id)}
                          className="flex w-full justify-between rounded bg-[#07090d] px-2.5 py-1.5 font-mono text-xs text-slate-300"
                        >
                          <span className="line-through">{h.object}</span>
                          <span className="text-slate-500">
                            {h.validFrom}→{h.validTo}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#0c1017] p-4">
                    <div className="font-mono text-xs uppercase text-amber-300">
                      Disputed / Stale ({askMeshResult.disputed.length + askMeshResult.stale.length})
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {[...askMeshResult.disputed, ...askMeshResult.stale].map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSelectedClaimId(d.id)}
                          className="flex w-full justify-between rounded bg-[#07090d] px-2.5 py-1.5 font-mono text-xs text-slate-200"
                        >
                          <span>{d.object}</span>
                          <span className={`rounded border px-1.5 ${STATUS_BADGE[d.status]}`}>
                            {d.status}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0c1017] p-4">
                  <div className="font-mono text-xs uppercase text-cyan-300">Why This Answer (Trace)</div>
                  <ul className="mt-2 space-y-1 font-mono text-xs text-slate-300">
                    {askMeshResult.trace.map((line, i) => (
                      <li key={`${i}-${line}`}>• {line}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {showNaiveInAsk && (
                <div className="space-y-3 rounded-xl border border-red-500/30 bg-[#0c1017] p-4 lg:col-span-5">
                  <div className="font-mono text-xs uppercase text-red-300">
                    Naive RAG Comparison
                  </div>
                  <p className="text-base font-semibold text-red-100">{askNaiveResult.answer}</p>
                  <div className="space-y-1.5 pt-2">
                    {askNaiveResult.matches.map((m) => (
                      <div key={m.id} className="rounded bg-[#07090d] p-2 text-xs text-slate-300">
                        <div className="font-mono text-[10px] text-slate-500">
                          {m.sourceName} · {m.at}
                        </div>
                        {m.text}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Provenance Panel */}
            <div className="rounded-xl border border-slate-800 bg-[#0c1017] p-4">
              <div className="mb-2 font-mono text-xs uppercase text-cyan-300">
                Provenance Registry (Source, Trust, Quote, Timestamp)
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
                {claims.map((c) => (
                  <div key={c.id} className="rounded border border-slate-800 bg-[#07090d] p-2.5 text-xs">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-cyan-300">{c.id}: {c.object}</span>
                      <span className={`rounded border px-1 ${STATUS_BADGE[c.status]}`}>{c.status}</span>
                    </div>
                    {c.evidence.map((ev, i) => {
                      const s = engineRef.getSource(ev.sourceId);
                      return (
                        <div key={i} className="mt-1.5 border-t border-slate-800/80 pt-1 text-[11px] text-slate-400">
                          <span className="text-slate-200">{s.name}</span> (trust {s.trust.toFixed(2)}) · {ev.at}
                          <div className="italic text-slate-400">“{ev.quote}”</div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Node / Claim Side Drawer */}
      {selectedClaim && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-[#0a0e15] p-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-cyan-300">{selectedClaim.id}</span>
                <span className={`rounded border px-2 py-0.5 font-mono text-[10px] ${STATUS_BADGE[selectedClaim.status]}`}>
                  {selectedClaim.status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClaimId(null)}
                className="rounded border border-slate-800 p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-4 overflow-y-auto text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#0c1017] p-3 font-mono">
                <div className="text-slate-400">CLAIM</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  ({selectedClaim.subject}, {selectedClaim.predicate}, {selectedClaim.object})
                </div>
                <div className="mt-2 text-slate-400">
                  valid: {selectedClaim.validFrom} → {selectedClaim.validTo ?? 'open-ended'}
                </div>
                <div className="text-slate-400">
                  confidence: {(selectedClaim.confidence * 100).toFixed(1)}%
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase text-slate-400">Evidence</div>
                {selectedClaim.evidence.map((ev, i) => {
                  const src = engineRef.getSource(ev.sourceId);
                  return (
                    <div key={i} className="rounded border border-slate-800 bg-[#0c1017] p-3">
                      <div className="flex justify-between font-semibold text-slate-200">
                        <span>{src.name}</span>
                        <span className="font-mono text-cyan-300">trust {src.trust.toFixed(2)}</span>
                      </div>
                      <p className="mt-1 text-slate-300">“{ev.quote}”</p>
                      <div className="mt-1 font-mono text-[10px] text-slate-500">{ev.at}</div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase text-slate-400">Decision History</div>
                {decisions
                  .filter((d) => d.targetClaimIds.includes(selectedClaim.id) || d.cascade.some((c) => c.claimId === selectedClaim.id))
                  .map((d) => (
                    <div key={d.id} className="rounded border border-slate-800 bg-[#0c1017] p-3">
                      <div className="flex items-center justify-between">
                        <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${ACTION_BADGE[d.action]}`}>
                          {d.action}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">{d.rule} · {d.at}</span>
                      </div>
                      <p className="mt-1.5 text-slate-300">{d.rationale}</p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
