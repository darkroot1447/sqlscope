import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, KeyRound, Link2, Maximize2, RotateCcw, Table2, ZoomIn, ZoomOut } from 'lucide-react';
import type { BottleneckFinding, ExplainNode, ParsedSchema, Table } from '../types/sql';
import {
  computeERLayout,
  TABLE_CARD_WIDTH,
  TABLE_HEADER_HEIGHT,
  TABLE_ROW_HEIGHT,
  type TablePosition,
} from '../utils/erLayout';

interface ERCanvasProps {
  schema: ParsedSchema;
  selectedTableName: string | null;
  onSelectTable: (table: Table) => void;
  explainRoot?: ExplainNode | null;
}

function collectTableFindings(
  node: ExplainNode | null | undefined,
  map: Map<string, BottleneckFinding[]>,
): void {
  if (!node) return;
  if (node.relationName && node.findings.length > 0) {
    const key = node.relationName.toLowerCase();
    const existing = map.get(key) ?? [];
    map.set(key, [...existing, ...node.findings]);
  }
  for (const child of node.children) {
    collectTableFindings(child, map);
  }
}

export const ERCanvas: React.FC<ERCanvasProps> = ({
  schema,
  selectedTableName,
  onSelectTable,
  explainRoot,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Record<string, TablePosition>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredTable, setHoveredTable] = useState<string | null>(null);

  const [dragState, setDragState] = useState<
    | { type: 'canvas'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { type: 'table'; tableName: string; startX: number; startY: number; origX: number; origY: number }
    | null
  >(null);

  useEffect(() => {
    setPositions(computeERLayout(schema.tables, schema.relationships));
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, [schema]);

  const tableFindingsMap = useMemo(() => {
    const map = new Map<string, BottleneckFinding[]>();
    collectTableFindings(explainRoot, map);
    return map;
  }, [explainRoot]);

  const handleResetLayout = () => {
    setPositions(computeERLayout(schema.tables, schema.relationships));
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleMouseDownCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.canvasLayer) {
      return;
    }
    setDragState({
      type: 'canvas',
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragState) return;
    if (dragState.type === 'canvas') {
      setPan({
        x: dragState.origPanX + (e.clientX - dragState.startX),
        y: dragState.origPanY + (e.clientY - dragState.startY),
      });
    } else if (dragState.type === 'table') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      setPositions((prev) => ({
        ...prev,
        [dragState.tableName]: {
          ...prev[dragState.tableName],
          x: dragState.origX + dx,
          y: dragState.origY + dy,
        },
      }));
    }
  };

  const handleMouseUp = () => {
    setDragState(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      setZoom((z) => Math.min(1.8, Math.max(0.4, Number((z + delta).toFixed(2)))));
    }
  };

  const getColumnYOffset = (table: Table, colName: string): number => {
    const idx = table.columns.findIndex((c) => c.name.toLowerCase() === colName.toLowerCase());
    const rowIdx = idx >= 0 ? idx : 0;
    return TABLE_HEADER_HEIGHT + rowIdx * TABLE_ROW_HEIGHT + TABLE_ROW_HEIGHT / 2;
  };

  return (
    <div
      ref={containerRef}
      className="er-grid-bg"
      onMouseDown={handleMouseDownCanvas}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        cursor: dragState?.type === 'canvas' ? 'grabbing' : 'grab',
        userSelect: 'none',
      }}
    >
      {/* Top-right Canvas Controls */}
      <div
        style={{
          position: 'absolute',
          top: 14,
          right: 14,
          zIndex: 20,
          display: 'flex',
          gap: 6,
          background: 'rgba(17, 24, 39, 0.9)',
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: 4,
          backdropFilter: 'blur(8px)',
        }}
      >
        <button
          onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
          title="Zoom In"
          style={controlBtnStyle}
        >
          <ZoomIn size={15} />
        </button>
        <span
          className="mono"
          style={{
            fontSize: 12,
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            padding: '0 6px',
          }}
        >
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
          title="Zoom Out"
          style={controlBtnStyle}
        >
          <ZoomOut size={15} />
        </button>
        <button onClick={handleResetLayout} title="Auto Layout & Reset View" style={controlBtnStyle}>
          <RotateCcw size={14} />
        </button>
      </div>

      {/* Empty State */}
      {schema.tables.length === 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            gap: 8,
            pointerEvents: 'none',
          }}
        >
          <Maximize2 size={32} />
          <div style={{ fontSize: 14 }}>Paste SQL CREATE TABLE statements to render the ER diagram</div>
        </div>
      )}

      {/* Transform Layer */}
      <div
        data-canvas-layer="true"
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
      >
        {/* SVG Edges Layer */}
        <svg
          data-canvas-layer="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: 4000,
            height: 4000,
            pointerEvents: 'none',
            overflow: 'visible',
          }}
        >
          <defs>
            <marker
              id="arrow-accent"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="#38bdf8" />
            </marker>
            <marker
              id="arrow-muted"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="#475569" />
            </marker>
          </defs>

          {schema.relationships.map((rel) => {
            const fromPos = positions[rel.fromTable];
            const toPos = positions[rel.toTable];
            const fromTable = schema.tables.find((t) => t.name === rel.fromTable);
            const toTable = schema.tables.find((t) => t.name === rel.toTable);
            if (!fromPos || !toPos || !fromTable || !toTable) return null;

            const fromY = fromPos.y + getColumnYOffset(fromTable, rel.fromColumn);
            const toY = toPos.y + getColumnYOffset(toTable, rel.toColumn);

            const fromCenterX = fromPos.x + TABLE_CARD_WIDTH / 2;
            const toCenterX = toPos.x + TABLE_CARD_WIDTH / 2;
            const connectLeft = fromCenterX >= toCenterX;

            const startX = connectLeft ? fromPos.x : fromPos.x + TABLE_CARD_WIDTH;
            const endX = connectLeft ? toPos.x + TABLE_CARD_WIDTH : toPos.x;

            const dx = Math.max(60, Math.abs(endX - startX) * 0.5);
            const c1x = connectLeft ? startX - dx : startX + dx;
            const c2x = connectLeft ? endX + dx : endX - dx;

            const isHighlighted =
              hoveredTable === rel.fromTable ||
              hoveredTable === rel.toTable ||
              selectedTableName === rel.fromTable ||
              selectedTableName === rel.toTable;

            const midX = (startX + endX) / 2;
            const midY = (fromY + toY) / 2;

            return (
              <g key={rel.id}>
                <path
                  d={`M ${startX} ${fromY} C ${c1x} ${fromY}, ${c2x} ${toY}, ${endX} ${toY}`}
                  fill="none"
                  stroke={isHighlighted ? '#38bdf8' : '#475569'}
                  strokeWidth={isHighlighted ? 2.2 : 1.5}
                  strokeDasharray={isHighlighted ? undefined : '4 3'}
                  markerEnd={isHighlighted ? 'url(#arrow-accent)' : 'url(#arrow-muted)'}
                />
                <rect
                  x={midX - 15}
                  y={midY - 9}
                  width={30}
                  height={18}
                  rx={5}
                  fill="#0f172a"
                  stroke={isHighlighted ? '#38bdf8' : '#334155'}
                  strokeWidth={1}
                />
                <text
                  x={midX}
                  y={midY + 3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                  fill={isHighlighted ? '#38bdf8' : '#94a3b8'}
                >
                  {rel.cardinality}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Table Cards */}
        {schema.tables.map((table) => {
          const pos = positions[table.name];
          if (!pos) return null;

          const isSelected = selectedTableName === table.name;
          const findings = tableFindingsMap.get(table.name.toLowerCase()) ?? [];
          const hasCritical = findings.some((f) => f.severity === 'critical');
          const hasWarning = findings.some((f) => f.severity === 'warning');

          return (
            <div
              key={table.name}
              onMouseEnter={() => setHoveredTable(table.name)}
              onMouseLeave={() => setHoveredTable(null)}
              onClick={(e) => {
                e.stopPropagation();
                onSelectTable(table);
              }}
              style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                width: TABLE_CARD_WIDTH,
                background: 'var(--bg-panel)',
                border: isSelected
                  ? '1.5px solid var(--accent)'
                  : hasCritical
                    ? '1.5px solid rgba(248, 113, 113, 0.7)'
                    : '1px solid var(--border-strong)',
                borderRadius: 10,
                boxShadow: isSelected
                  ? '0 0 0 3px rgba(56, 189, 248, 0.16), 0 12px 30px rgba(0,0,0,0.45)'
                  : '0 10px 24px rgba(0, 0, 0, 0.35)',
                overflow: 'hidden',
                cursor: 'pointer',
              }}
            >
              {/* Header (Draggable) */}
              <div
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectTable(table);
                  setDragState({
                    type: 'table',
                    tableName: table.name,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pos.x,
                    origY: pos.y,
                  });
                }}
                style={{
                  height: TABLE_HEADER_HEIGHT,
                  padding: '0 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: isSelected ? 'rgba(56, 189, 248, 0.14)' : 'var(--bg-elevated)',
                  borderBottom: '1px solid var(--border)',
                  cursor: 'move',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <Table2 size={14} color="var(--accent)" />
                  <span
                    className="mono"
                    style={{
                      fontWeight: 600,
                      fontSize: 13,
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {table.name}
                  </span>
                </div>

                {findings.length > 0 && (
                  <span
                    title={`${findings.length} query bottleneck(s) on this table`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: hasCritical ? 'var(--red-soft)' : 'var(--amber-soft)',
                      color: hasCritical ? 'var(--red)' : 'var(--amber)',
                    }}
                  >
                    <AlertTriangle size={11} />
                    {findings.length}
                  </span>
                )}
              </div>

              {/* Columns */}
              <div>
                {table.columns.map((col) => (
                  <div
                    key={col.name}
                    style={{
                      height: TABLE_ROW_HEIGHT,
                      padding: '0 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      borderBottom: '1px solid rgba(36, 48, 71, 0.45)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      {col.isPrimaryKey ? (
                        <KeyRound size={12} color="#fbbf24" />
                      ) : col.isForeignKey ? (
                        <Link2 size={12} color="#38bdf8" />
                      ) : (
                        <span style={{ width: 12, display: 'inline-block' }} />
                      )}
                      <span
                        className="mono"
                        style={{
                          color: col.isPrimaryKey
                            ? '#fde68a'
                            : col.isForeignKey
                              ? '#bae6fd'
                              : 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {col.name}
                      </span>
                    </div>

                    <span
                      className="mono"
                      style={{
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        marginLeft: 8,
                        flexShrink: 0,
                      }}
                    >
                      {col.type.toLowerCase()}
                      {col.nullable ? '?' : ''}
                    </span>
                  </div>
                ))}
              </div>

              {/* Indexes Badge Footer */}
              {table.indexes.length > 0 && (
                <div
                  style={{
                    height: 26,
                    padding: '0 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'rgba(15, 23, 42, 0.7)',
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ color: 'var(--green)' }}>●</span>
                  <span>
                    {table.indexes.length} index{table.indexes.length > 1 ? 'es' : ''}
                  </span>
                </div>
              )}
              {hasWarning && !hasCritical && null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const controlBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--text-secondary)',
  padding: '5px 7px',
  borderRadius: 6,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
