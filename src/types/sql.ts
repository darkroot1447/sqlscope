export interface ForeignKeyRef {
  table: string;
  column: string;
}

export interface Column {
  name: string;
  type: string;
  nullable: boolean;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isUnique: boolean;
  defaultValue?: string;
  references?: ForeignKeyRef;
}

export interface TableIndex {
  name: string;
  table: string;
  columns: string[];
  unique: boolean;
  method?: string;
}

export interface Table {
  name: string;
  schema?: string;
  columns: Column[];
  indexes: TableIndex[];
}

export interface Relationship {
  id: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  cardinality: '1:1' | 'N:1';
}

export interface ParsedSchema {
  tables: Table[];
  relationships: Relationship[];
  warnings: string[];
}

export type FindingSeverity = 'critical' | 'warning' | 'info';

export interface BottleneckFinding {
  id: string;
  nodeId: string;
  severity: FindingSeverity;
  code: string;
  title: string;
  description: string;
  suggestion: string;
  suggestedSql?: string;
}

export interface BufferStats {
  sharedHit?: number;
  sharedRead?: number;
  sharedDirtied?: number;
  sharedWritten?: number;
  tempRead?: number;
  tempWritten?: number;
}

export interface ExplainNode {
  id: string;
  nodeType: string;
  relationName?: string;
  alias?: string;
  schema?: string;
  indexName?: string;
  joinType?: string;
  startupCost: number;
  totalCost: number;
  planRows: number;
  planWidth: number;
  actualStartupTime?: number;
  actualTotalTime?: number;
  actualRows?: number;
  actualLoops?: number;
  inclusiveTimeMs: number;
  exclusiveTimeMs: number;
  timePercentage: number;
  rowEstimateRatio?: number;
  filter?: string;
  rowsRemovedByFilter?: number;
  indexCond?: string;
  hashCond?: string;
  joinFilter?: string;
  sortKey?: string[];
  sortMethod?: string;
  sortSpaceUsed?: number;
  sortSpaceType?: string;
  buffers?: BufferStats;
  children: ExplainNode[];
  findings: BottleneckFinding[];
}

export interface ParsedExplainPlan {
  root: ExplainNode;
  planningTimeMs?: number;
  executionTimeMs?: number;
  totalNodes: number;
  findings: BottleneckFinding[];
  format: 'json' | 'text';
}
