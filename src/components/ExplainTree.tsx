import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Info } from 'lucide-react';
import type { ExplainNode, ParsedExplainPlan } from '../types/sql';

interface ExplainTreeProps {
  plan: ParsedExplainPlan;
  selectedNodeId: string | null;
  onSelectNode: (node: ExplainNode) => void;
}

interface NodeRowProps {
  node: ExplainNode;
  depth: number;
  selectedNodeId: string | null;
  onSelectNode: (node: ExplainNode) => void;
}

function getSeverityColor(node: ExplainNode): string {
  if (node.findings.some((f) => f.severity === 'critical')) return 'var(--red)';
  if (node.findings.some((f) => f.severity === 'warning')) return 'var(--amber)';
  if (node.timePercentage >= 25) return 'var(--purple)';
  return 'var(--green)';
}

const NodeRow: React.FC<NodeRowProps> = ({
  node,
  depth,
  selectedNodeId,
  onSelectNode,
}) => {
  const isSelected = selectedNodeId === node.id;
  const barColor = getSeverityColor(node);
  const hasCritical = node.findings.some((f) => f.severity === 'critical');
  const hasWarning = node.findings.some((f) => f.severity === 'warning');
  const hasInfo = node.findings.some((f) => f.severity === 'info');

  return (
    <div>
      <div
        onClick={() => onSelectNode(node)}
        style={{
          marginLeft: depth * 22,
          marginBottom: 8,
          padding: '10px 14px',
          borderRadius: 10,
          background: isSelected ? 'rgba(56, 189, 248, 0.1)' : 'var(--bg-panel)',
          border: isSelected
            ? '1.5px solid var(--accent)'
            : hasCritical
              ? '1px solid rgba(248, 113, 113, 0.45)'
              : hasWarning
                ? '1px solid rgba(251, 191, 36, 0.4)'
                : '1px solid var(--border)',
          cursor: 'pointer',
          transition: 'border-color 0.15s ease, background 0.15s ease',
        }}
      >
        {/* Top Row: Operator + Target + Timing Pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {depth > 0 && <ChevronRight size={14} color="var(--text-muted)" />}
            <span
              style={{
                fontWeight: 600,
                fontSize: 13.5,
                color: 'var(--text-primary)',
              }}
            >
              {node.nodeType}
            </span>
            {node.relationName && (
              <span
                className="mono"
                style={{
                  fontSize: 12,
                  padding: '2px 7px',
                  borderRadius: 5,
                  background: 'var(--bg-elevated)',
                  color: 'var(--accent)',
                  border: '1px solid var(--border)',
                }}
              >
                {node.relationName}
              </span>
            )}
            {node.indexName && (
              <span
                className="mono"
                style={{
                  fontSize: 11.5,
                  color: 'var(--green)',
                }}
              >
                using {node.indexName}
              </span>
            )}
            {hasCritical && <AlertCircle size={15} color="var(--red)" />}
            {!hasCritical && hasWarning && <AlertTriangle size={15} color="var(--amber)" />}
            {!hasCritical && !hasWarning && hasInfo && <Info size={15} color="var(--accent)" />}
            {node.findings.length === 0 && node.nodeType.includes('Index') && (
              <CheckCircle2 size={14} color="var(--green)" />
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <span
              className="mono"
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: barColor,
              }}
            >
              {node.exclusiveTimeMs.toFixed(2)} ms
            </span>
            <span
              className="mono"
              style={{
                fontSize: 11,
                padding: '2px 7px',
                borderRadius: 999,
                background: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              {node.timePercentage.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Visual Execution Share Bar */}
        <div
          style={{
            marginTop: 8,
            height: 4,
            width: '100%',
            background: 'rgba(148, 163, 184, 0.1)',
            borderRadius: 999,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${Math.max(2, node.timePercentage)}%`,
              background: barColor,
              borderRadius: 999,
            }}
          />
        </div>

        {/* Bottom Metadata Line */}
        <div
          className="mono"
          style={{
            marginTop: 8,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 14,
            fontSize: 11.5,
            color: 'var(--text-secondary)',
          }}
        >
          <span>
            rows: <strong style={{ color: 'var(--text-primary)' }}>{node.actualRows ?? '—'}</strong>{' '}
            <span style={{ color: 'var(--text-muted)' }}>(est {node.planRows})</span>
          </span>
          <span>
            loops: <strong style={{ color: 'var(--text-primary)' }}>{node.actualLoops ?? 1}</strong>
          </span>
          <span>
            cost: {node.startupCost}..{node.totalCost}
          </span>
          {node.rowsRemovedByFilter !== undefined && node.rowsRemovedByFilter > 0 && (
            <span style={{ color: 'var(--amber)' }}>
              discarded: {node.rowsRemovedByFilter.toLocaleString('en-US')}
            </span>
          )}
          {node.sortSpaceType === 'Disk' && (
            <span style={{ color: 'var(--red)' }}>
              disk spill: {node.sortSpaceUsed} kB
            </span>
          )}
        </div>
      </div>

      {node.children.map((child) => (
        <NodeRow
          key={child.id}
          node={child}
          depth={depth + 1}
          selectedNodeId={selectedNodeId}
          onSelectNode={onSelectNode}
        />
      ))}
    </div>
  );
};

export const ExplainTree: React.FC<ExplainTreeProps> = ({
  plan,
  selectedNodeId,
  onSelectNode,
}) => {
  return (
    <div style={{ padding: 18, height: '100%', overflowY: 'auto' }}>
      <NodeRow
        node={plan.root}
        depth={0}
        selectedNodeId={selectedNodeId}
        onSelectNode={onSelectNode}
      />
    </div>
  );
};
