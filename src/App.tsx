import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Columns2,
  Database,
  FileCode2,
  GitFork,
  Layers,
} from 'lucide-react';
import { ERCanvas } from './components/ERCanvas';
import { ExplainTree } from './components/ExplainTree';
import { InspectorPanel } from './components/InspectorPanel';
import { SQL_PRESETS } from './data/presets';
import { parseDDL } from './parsers/ddlParser';
import { parseExplainPlan } from './parsers/explainParser';
import type { ExplainNode, ParsedExplainPlan, Table } from './types/sql';

type ViewMode = 'split' | 'er' | 'explain';
type EditorTab = 'ddl' | 'explain';

function findNodeById(node: ExplainNode, id: string): ExplainNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return null;
}

export function App() {
  const defaultPreset = SQL_PRESETS[0];
  const [activePresetId, setActivePresetId] = useState<string>(defaultPreset.id);
  const [ddlInput, setDdlInput] = useState<string>(defaultPreset.ddl);
  const [explainInput, setExplainInput] = useState<string>(defaultPreset.explain);
  const [editorTab, setEditorTab] = useState<EditorTab>('ddl');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [selectedTableName, setSelectedTableName] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const parsedSchema = useMemo(() => parseDDL(ddlInput), [ddlInput]);

  const explainResult = useMemo<{ plan: ParsedExplainPlan | null; error: string | null }>(() => {
    if (!explainInput.trim()) return { plan: null, error: null };
    try {
      return { plan: parseExplainPlan(explainInput), error: null };
    } catch (err) {
      return {
        plan: null,
        error: err instanceof Error ? err.message : 'Failed to parse EXPLAIN output.',
      };
    }
  }, [explainInput]);

  const selectedTable: Table | null = useMemo(() => {
    if (!selectedTableName) return null;
    return parsedSchema.tables.find((t) => t.name === selectedTableName) ?? null;
  }, [parsedSchema.tables, selectedTableName]);

  const selectedNode: ExplainNode | null = useMemo(() => {
    if (!explainResult.plan || !selectedNodeId) return null;
    return findNodeById(explainResult.plan.root, selectedNodeId);
  }, [explainResult.plan, selectedNodeId]);

  const handleSelectPreset = (presetId: string) => {
    const preset = SQL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setDdlInput(preset.ddl);
    setExplainInput(preset.explain);
    setSelectedNodeId(null);
    setSelectedTableName(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100vw' }}>
      {/* Top Navbar */}
      <header
        style={{
          minHeight: 54,
          flexShrink: 0,
          background: 'var(--bg-panel)',
          borderBottom: '1px solid var(--border)',
          padding: '8px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #0284c7, #6366f1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Database size={16} color="#fff" />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14.5, letterSpacing: '-0.01em' }}>
              SQLScope
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              ER Schema &amp; EXPLAIN ANALYZE Explorer
            </div>
          </div>

          <div
            style={{
              marginLeft: 12,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {SQL_PRESETS.map((preset) => {
              const active = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  onClick={() => handleSelectPreset(preset.id)}
                  title={preset.description}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 7,
                    fontSize: 12,
                    fontWeight: 500,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    border: active
                      ? '1px solid rgba(56, 189, 248, 0.45)'
                      : '1px solid var(--border)',
                  }}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* View Mode Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            {parsedSchema.tables.length} {parsedSchema.tables.length === 1 ? 'table' : 'tables'} ·{' '}
            {parsedSchema.relationships.length}{' '}
            {parsedSchema.relationships.length === 1 ? 'relation' : 'relations'}
          </span>

          <div
            style={{
              display: 'flex',
              background: 'var(--bg-app)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: 3,
              gap: 2,
            }}
          >
            <ViewBtn
              active={viewMode === 'split'}
              onClick={() => setViewMode('split')}
              icon={<Columns2 size={14} />}
              label="Split"
            />
            <ViewBtn
              active={viewMode === 'er'}
              onClick={() => setViewMode('er')}
              icon={<GitFork size={14} />}
              label="ER Diagram"
            />
            <ViewBtn
              active={viewMode === 'explain'}
              onClick={() => setViewMode('explain')}
              icon={<Activity size={14} />}
              label="EXPLAIN Plan"
            />
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflowX: 'auto' }}>
        {/* Left Code Input Pane */}
        <section
          style={{
            width: 'clamp(240px, 23vw, 340px)',
            flexShrink: 0,
            background: 'var(--bg-panel)',
            borderRight: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              display: 'flex',
              borderBottom: '1px solid var(--border)',
              padding: '8px 10px 0',
              gap: 6,
            }}
          >
            <TabButton
              active={editorTab === 'ddl'}
              onClick={() => setEditorTab('ddl')}
              icon={<FileCode2 size={13} />}
              label="Schema (DDL)"
            />
            <TabButton
              active={editorTab === 'explain'}
              onClick={() => setEditorTab('explain')}
              icon={<Layers size={13} />}
              label="EXPLAIN ANALYZE"
              badge={
                explainResult.plan?.findings.length
                  ? explainResult.plan.findings.length
                  : undefined
              }
            />
          </div>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <textarea
              className="mono"
              value={editorTab === 'ddl' ? ddlInput : explainInput}
              onChange={(e) =>
                editorTab === 'ddl'
                  ? setDdlInput(e.target.value)
                  : setExplainInput(e.target.value)
              }
              spellCheck={false}
              placeholder={
                editorTab === 'ddl'
                  ? 'Paste PostgreSQL CREATE TABLE / CREATE INDEX DDL...'
                  : 'Paste EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) or text EXPLAIN ANALYZE...'
              }
              style={{
                flex: 1,
                width: '100%',
                background: '#090d14',
                color: '#e2e8f0',
                border: 'none',
                outline: 'none',
                resize: 'none',
                padding: 14,
                fontSize: 12,
                lineHeight: 1.55,
              }}
            />

            {editorTab === 'explain' && explainResult.error && (
              <div
                style={{
                  padding: '10px 12px',
                  background: 'var(--red-soft)',
                  borderTop: '1px solid rgba(248, 113, 113, 0.35)',
                  color: 'var(--red)',
                  fontSize: 12,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{explainResult.error}</span>
              </div>
            )}

            {editorTab === 'ddl' && parsedSchema.warnings.length > 0 && (
              <div
                style={{
                  padding: '8px 12px',
                  background: 'var(--amber-soft)',
                  borderTop: '1px solid rgba(251, 191, 36, 0.35)',
                  color: 'var(--amber)',
                  fontSize: 11.5,
                }}
              >
                {parsedSchema.warnings[0]}
              </div>
            )}
          </div>
        </section>

        {/* Center Visualization Canvas */}
        <main
          style={{
            flex: 1,
            minWidth: 380,
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--bg-app)',
          }}
        >
          {(viewMode === 'split' || viewMode === 'er') && (
            <div
              style={{
                flex: viewMode === 'split' ? 1.1 : 1,
                minHeight: 0,
                borderBottom: viewMode === 'split' ? '1px solid var(--border)' : 'none',
                position: 'relative',
              }}
            >
              <ERCanvas
                schema={parsedSchema}
                selectedTableName={selectedTableName}
                onSelectTable={(t) => setSelectedTableName(t.name)}
                explainRoot={explainResult.plan?.root ?? null}
              />
            </div>
          )}

          {(viewMode === 'split' || viewMode === 'explain') && (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                background: 'var(--bg-app)',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  height: 34,
                  padding: '0 16px',
                  borderBottom: '1px solid var(--border)',
                  background: 'var(--bg-panel)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                }}
              >
                <span style={{ fontWeight: 600 }}>Query Execution Tree</span>
                {explainResult.plan && (
                  <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    format: {explainResult.plan.format.toUpperCase()} · click any operator to inspect
                  </span>
                )}
              </div>

              <div style={{ flex: 1, minHeight: 0 }}>
                {explainResult.plan ? (
                  <ExplainTree
                    plan={explainResult.plan}
                    selectedNodeId={selectedNodeId}
                    onSelectNode={(n) => setSelectedNodeId(n.id)}
                  />
                ) : (
                  <div
                    style={{
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-muted)',
                      fontSize: 13,
                    }}
                  >
                    {explainResult.error
                      ? 'Fix EXPLAIN syntax in the left panel to visualize the query plan.'
                      : 'Paste an EXPLAIN ANALYZE output to inspect query bottlenecks.'}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>

        {/* Right Inspector */}
        <InspectorPanel
          plan={explainResult.plan}
          selectedNode={selectedNode}
          selectedTable={selectedTable}
          onSelectNodeById={(id) => {
            setSelectedNodeId(id);
            if (viewMode === 'er') setViewMode('split');
          }}
        />
      </div>
    </div>
  );
}

const ViewBtn: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}> = ({ active, onClick, icon, label }) => (
  <button
    onClick={onClick}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      padding: '5px 10px',
      borderRadius: 6,
      border: 'none',
      fontSize: 12,
      fontWeight: 500,
      cursor: 'pointer',
      background: active ? 'var(--bg-elevated)' : 'transparent',
      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
    }}
  >
    {icon}
    <span>{label}</span>
  </button>
);

const TabButton: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}> = ({ active, onClick, icon, label, badge }) => (
  <button
    onClick={onClick}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      padding: '7px 11px',
      borderTopLeftRadius: 7,
      borderTopRightRadius: 7,
      border: '1px solid',
      borderColor: active ? 'var(--border)' : 'transparent',
      borderBottom: active ? '1px solid #090d14' : '1px solid transparent',
      background: active ? '#090d14' : 'transparent',
      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
      fontSize: 12,
      fontWeight: 500,
      cursor: 'pointer',
      marginBottom: -1,
    }}
  >
    {icon}
    <span>{label}</span>
    {badge !== undefined && badge > 0 && (
      <span
        className="mono"
        style={{
          fontSize: 10,
          padding: '1px 6px',
          borderRadius: 999,
          background: 'var(--amber-soft)',
          color: 'var(--amber)',
        }}
      >
        {badge}
      </span>
    )}
  </button>
);

export default App;
