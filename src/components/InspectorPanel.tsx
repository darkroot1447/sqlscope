import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Gauge,
  Info,
  Sparkles,
} from 'lucide-react';
import type { BottleneckFinding, ExplainNode, ParsedExplainPlan, Table } from '../types/sql';

interface InspectorPanelProps {
  plan: ParsedExplainPlan | null;
  selectedNode: ExplainNode | null;
  selectedTable: Table | null;
  onSelectNodeById: (nodeId: string) => void;
}

function severityStyles(severity: BottleneckFinding['severity']) {
  switch (severity) {
    case 'critical':
      return {
        bg: 'var(--red-soft)',
        border: 'rgba(248, 113, 113, 0.35)',
        color: 'var(--red)',
        Icon: AlertCircle,
      };
    case 'warning':
      return {
        bg: 'var(--amber-soft)',
        border: 'rgba(251, 191, 36, 0.35)',
        color: 'var(--amber)',
        Icon: AlertTriangle,
      };
    default:
      return {
        bg: 'var(--accent-soft)',
        border: 'rgba(56, 189, 248, 0.35)',
        color: 'var(--accent)',
        Icon: Info,
      };
  }
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  plan,
  selectedNode,
  selectedTable,
  onSelectNodeById,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  };

  return (
    <aside
      style={{
        width: 'clamp(270px, 25vw, 360px)',
        flexShrink: 0,
        background: 'var(--bg-panel)',
        borderLeft: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      {/* Summary Metrics Header */}
      <div
        style={{
          padding: '14px 16px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            fontWeight: 600,
            marginBottom: 12,
          }}
        >
          <Gauge size={15} color="var(--accent)" />
          <span>Performance &amp; Schema Inspector</span>
        </div>

        {plan ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <MetricBox
              label="Execution Time"
              value={
                plan.executionTimeMs !== undefined
                  ? `${plan.executionTimeMs.toFixed(2)} ms`
                  : '—'
              }
              accent={
                (plan.executionTimeMs ?? 0) > 50
                  ? 'var(--red)'
                  : (plan.executionTimeMs ?? 0) > 15
                    ? 'var(--amber)'
                    : 'var(--green)'
              }
            />
            <MetricBox
              label="Planning Time"
              value={
                plan.planningTimeMs !== undefined
                  ? `${plan.planningTimeMs.toFixed(2)} ms`
                  : '—'
              }
            />
            <MetricBox label="Plan Nodes" value={String(plan.totalNodes)} />
            <MetricBox
              label="Bottlenecks"
              value={String(plan.findings.length)}
              accent={plan.findings.length > 0 ? 'var(--amber)' : 'var(--green)'}
            />
          </div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Paste an EXPLAIN ANALYZE plan to see execution metrics.
          </div>
        )}
      </div>

      {/* Scrollable Findings + Details */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Selected Node Details (prioritized when selected) */}
        {selectedNode && (
          <section>
            <div style={sectionHeaderStyle}>
              <Gauge size={13} color="var(--accent)" />
              <span>Selected Operator</span>
            </div>
            <div
              style={{
                padding: 12,
                borderRadius: 9,
                background: 'var(--bg-elevated)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                fontSize: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <DetailRow label="Operator" value={selectedNode.nodeType} />
              {selectedNode.relationName && (
                <DetailRow label="Table" value={selectedNode.relationName} />
              )}
              {selectedNode.indexName && (
                <DetailRow label="Index" value={selectedNode.indexName} />
              )}
              <DetailRow
                label="Exclusive Time"
                value={`${selectedNode.exclusiveTimeMs.toFixed(3)} ms (${selectedNode.timePercentage}%)`}
              />
              <DetailRow
                label="Inclusive Time"
                value={`${selectedNode.inclusiveTimeMs.toFixed(3)} ms`}
              />
              <DetailRow
                label="Rows (Actual / Est)"
                value={`${selectedNode.actualRows ?? '—'} / ${selectedNode.planRows}`}
              />
              <DetailRow label="Loops" value={String(selectedNode.actualLoops ?? 1)} />
              <DetailRow
                label="Cost"
                value={`${selectedNode.startupCost} .. ${selectedNode.totalCost}`}
              />
              {selectedNode.filter && <DetailRow label="Filter" value={selectedNode.filter} />}
              {selectedNode.indexCond && (
                <DetailRow label="Index Cond" value={selectedNode.indexCond} />
              )}
              {selectedNode.hashCond && (
                <DetailRow label="Hash Cond" value={selectedNode.hashCond} />
              )}
              {selectedNode.buffers && (
                <DetailRow
                  label="Buffers"
                  value={`hit=${selectedNode.buffers.sharedHit ?? 0}, read=${selectedNode.buffers.sharedRead ?? 0}${
                    selectedNode.buffers.tempWritten
                      ? `, temp_written=${selectedNode.buffers.tempWritten}`
                      : ''
                  }`}
                />
              )}
            </div>
          </section>
        )}

        {/* Selected Table Details (prioritized when selected) */}
        {selectedTable && (
          <section>
            <div style={sectionHeaderStyle}>
              <Database size={13} color="var(--purple)" />
              <span>Table: {selectedTable.name}</span>
            </div>
            <div
              style={{
                padding: 12,
                borderRadius: 9,
                background: 'var(--bg-elevated)',
                border: '1px solid rgba(167, 139, 250, 0.35)',
                fontSize: 12,
              }}
            >
              <div style={{ color: 'var(--text-secondary)', marginBottom: 8 }}>
                {selectedTable.columns.length} columns · {selectedTable.indexes.length} explicit indexes
              </div>
              {selectedTable.indexes.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {selectedTable.indexes.map((idx) => (
                    <div
                      key={idx.name}
                      className="mono"
                      style={{
                        fontSize: 11,
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: '#090d14',
                        border: '1px solid var(--border)',
                        color: 'var(--green)',
                      }}
                    >
                      {idx.unique ? 'UNIQUE ' : ''}
                      {idx.name} ({idx.columns.join(', ')})
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  No secondary indexes defined in DDL.
                </div>
              )}
            </div>
          </section>
        )}

        {/* Bottleneck Findings */}
        {plan && (
          <section>
            <div style={sectionHeaderStyle}>
              <Sparkles size={13} color="var(--amber)" />
              <span>Detected Bottlenecks ({plan.findings.length})</span>
            </div>

            {plan.findings.length === 0 ? (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--green-soft)',
                  border: '1px solid rgba(52, 211, 153, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  color: 'var(--green)',
                }}
              >
                <CheckCircle2 size={16} />
                <span>No significant bottlenecks detected in this plan.</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {plan.findings.map((finding) => {
                  const st = severityStyles(finding.severity);
                  const Icon = st.Icon;
                  return (
                    <div
                      key={finding.id}
                      onClick={() => onSelectNodeById(finding.nodeId)}
                      style={{
                        padding: 11,
                        borderRadius: 9,
                        background: 'var(--bg-elevated)',
                        border: `1px solid ${st.border}`,
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
                        <Icon size={14} color={st.color} />
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: st.color }}>
                          {finding.title}
                        </span>
                      </div>
                      <p style={{ margin: '0 0 6px', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                        {finding.description}
                      </p>
                      <p style={{ margin: 0, fontSize: 11.5, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                        <strong>Fix:</strong> {finding.suggestion}
                      </p>

                      {finding.suggestedSql && (
                        <div
                          style={{
                            marginTop: 8,
                            padding: '7px 9px',
                            borderRadius: 6,
                            background: '#090d14',
                            border: '1px solid var(--border)',
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <code
                            className="mono"
                            style={{
                              fontSize: 11,
                              color: '#7dd3fc',
                              overflowX: 'auto',
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'normal',
                              lineHeight: 1.4,
                            }}
                          >
                            {finding.suggestedSql}
                          </code>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(finding.id, finding.suggestedSql!);
                            }}
                            title="Copy SQL"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: copiedId === finding.id ? 'var(--green)' : 'var(--text-secondary)',
                              cursor: 'pointer',
                              padding: 2,
                              flexShrink: 0,
                            }}
                          >
                            {copiedId === finding.id ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  );
};

const MetricBox: React.FC<{ label: string; value: string; accent?: string }> = ({
  label,
  value,
  accent,
}) => (
  <div
    style={{
      padding: '8px 10px',
      borderRadius: 8,
      background: 'var(--bg-elevated)',
      border: '1px solid var(--border)',
    }}
  >
    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3 }}>{label}</div>
    <div
      className="mono"
      style={{
        fontSize: 14,
        fontWeight: 600,
        color: accent ?? 'var(--text-primary)',
      }}
    >
      {value}
    </div>
  </div>
);

const DetailRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
    <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{label}</span>
    <span
      className="mono"
      style={{
        color: 'var(--text-primary)',
        textAlign: 'right',
        wordBreak: 'break-word',
      }}
    >
      {value}
    </span>
  </div>
);

const sectionHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 11.5,
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  color: 'var(--text-secondary)',
  marginBottom: 9,
};
