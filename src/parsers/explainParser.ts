import type {
  BottleneckFinding,
  BufferStats,
  ExplainNode,
  ParsedExplainPlan,
} from '../types/sql';

interface RawPgPlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  Alias?: string;
  Schema?: string;
  'Index Name'?: string;
  'Join Type'?: string;
  'Startup Cost'?: number;
  'Total Cost'?: number;
  'Plan Rows'?: number;
  'Plan Width'?: number;
  'Actual Startup Time'?: number;
  'Actual Total Time'?: number;
  'Actual Rows'?: number;
  'Actual Loops'?: number;
  Filter?: string;
  'Rows Removed by Filter'?: number;
  'Index Cond'?: string;
  'Hash Cond'?: string;
  'Join Filter'?: string;
  'Sort Key'?: string[];
  'Sort Method'?: string;
  'Sort Space Used'?: number;
  'Sort Space Type'?: string;
  'Shared Hit Blocks'?: number;
  'Shared Read Blocks'?: number;
  'Shared Dirtied Blocks'?: number;
  'Shared Written Blocks'?: number;
  'Temp Read Blocks'?: number;
  'Temp Written Blocks'?: number;
  Plans?: RawPgPlanNode[];
}

interface RawPgExplainRoot {
  Plan?: RawPgPlanNode;
  'Planning Time'?: number;
  'Execution Time'?: number;
}

function extractFilterColumns(filterExpr?: string): string[] {
  if (!filterExpr) return [];
  const cols = new Set<string>();
  // Match identifiers like (status = 'paid') or (orders.user_id = 123)
  const regex = /(?:^|[(,\s])(?:[a-zA-Z_][a-zA-Z0-9_]*\.)?([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:=|<>|!=|<|>|<=|>=|LIKE|ILIKE|IN|IS\s+NOT|IS)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(filterExpr)) !== null) {
    const candidate = match[1];
    if (!['AND', 'OR', 'NOT', 'NULL', 'TRUE', 'FALSE', 'ANY', 'ALL'].includes(candidate.toUpperCase())) {
      cols.add(candidate);
    }
  }
  return Array.from(cols);
}

function computeTimings(node: ExplainNode, totalPlanTimeMs: number): number {
  let childrenInclusive = 0;
  for (const child of node.children) {
    childrenInclusive += computeTimings(child, totalPlanTimeMs);
  }

  const loops = node.actualLoops ?? 1;
  const inclusive =
    node.actualTotalTime !== undefined ? node.actualTotalTime * loops : 0;

  // In PostgreSQL EXPLAIN ANALYZE, Actual Total Time is cumulative per loop,
  // except for some CTE/SubPlan edge cases. Clamp at 0 to avoid negative noise.
  const exclusive = Math.max(0, inclusive - childrenInclusive);

  node.inclusiveTimeMs = Number(inclusive.toFixed(3));
  node.exclusiveTimeMs = Number(exclusive.toFixed(3));
  node.timePercentage =
    totalPlanTimeMs > 0
      ? Number(Math.min(100, (exclusive / totalPlanTimeMs) * 100).toFixed(1))
      : 0;

  return inclusive;
}

function detectBottlenecks(
  node: ExplainNode,
  findings: BottleneckFinding[],
  isNestedLoopInner = false,
): void {
  const nodeFindings: BottleneckFinding[] = [];
  const tableLabel = node.relationName ?? node.alias ?? 'table';

  const addFinding = (f: Omit<BottleneckFinding, 'id' | 'nodeId'>) => {
    const full: BottleneckFinding = {
      ...f,
      id: `${node.id}-${f.code}`,
      nodeId: node.id,
    };
    nodeFindings.push(full);
    findings.push(full);
  };

  // 1. Sequential Scan on filtered or large table
  if (node.nodeType === 'Seq Scan') {
    const rowsRemoved = node.rowsRemovedByFilter ?? 0;
    const actualRows = node.actualRows ?? node.planRows;
    if (rowsRemoved >= 500 || actualRows >= 2000 || node.exclusiveTimeMs >= 8) {
      const filterCols = extractFilterColumns(node.filter);
      const suggestedSql =
        filterCols.length > 0 && node.relationName
          ? `CREATE INDEX CONCURRENTLY idx_${node.relationName}_${filterCols.join('_')} ON ${node.relationName} (${filterCols.join(', ')});`
          : undefined;

      addFinding({
        severity: node.timePercentage >= 25 || rowsRemoved >= 5000 ? 'critical' : 'warning',
        code: 'SEQ_SCAN_BOTTLENECK',
        title: `Sequential Scan on "${tableLabel}"`,
        description: `Scanned ${actualRows + rowsRemoved} rows sequentially${node.filter ? ` with filter ${node.filter}` : ''} (${node.exclusiveTimeMs.toFixed(2)} ms).`,
        suggestion:
          filterCols.length > 0
            ? `Add an index on (${filterCols.join(', ')}) to convert this into an Index Scan.`
            : 'Consider adding a selective index or narrowing the WHERE clause.',
        suggestedSql,
      });
    }
  }

  // 2. Row Estimate Mismatch (stale planner stats)
  if (node.rowEstimateRatio !== undefined && node.rowEstimateRatio >= 10) {
    addFinding({
      severity: node.rowEstimateRatio >= 100 ? 'critical' : 'warning',
      code: 'ROW_ESTIMATE_MISMATCH',
      title: `Cardinality misestimate (${Math.round(node.rowEstimateRatio)}x off)`,
      description: `Planner estimated ${node.planRows} rows, but actual execution returned ${node.actualRows} rows. Stale stats can cause suboptimal join strategies.`,
      suggestion: node.relationName
        ? `Run ANALYZE ${node.relationName}; or create extended statistics (CREATE STATISTICS) for correlated columns.`
        : 'Run ANALYZE on the underlying tables to refresh planner statistics.',
      suggestedSql: node.relationName ? `ANALYZE ${node.relationName};` : undefined,
    });
  }

  // 3. Disk Sort Spill
  if (
    node.sortSpaceType?.toLowerCase() === 'disk' ||
    node.sortMethod?.toLowerCase().includes('external')
  ) {
    addFinding({
      severity: 'critical',
      code: 'DISK_SORT_SPILL',
      title: 'Sort spilled to disk',
      description: `Used ${node.sortMethod ?? 'external sort'} (${node.sortSpaceUsed ?? '?'} kB on disk), which causes heavy I/O latency.`,
      suggestion: node.sortKey?.length
        ? `Increase work_mem for this session or add an index matching (${node.sortKey.join(', ')}).`
        : 'Increase work_mem or add an index that provides pre-sorted output.',
    });
  }

  // 4. High Filter Discard Ratio
  if (
    node.rowsRemovedByFilter !== undefined &&
    node.actualRows !== undefined &&
    node.rowsRemovedByFilter >= 500
  ) {
    const totalInspected = node.rowsRemovedByFilter + node.actualRows;
    const discardRatio = totalInspected > 0 ? node.rowsRemovedByFilter / totalInspected : 0;
    if (discardRatio >= 0.75) {
      const pct = Math.round(discardRatio * 100);
      addFinding({
        severity: discardRatio >= 0.95 ? 'critical' : 'warning',
        code: 'HIGH_FILTER_DISCARD',
        title: `${pct}% of scanned rows discarded by filter`,
        description: `Discarded ${node.rowsRemovedByFilter.toLocaleString('en-US')} rows while keeping only ${node.actualRows.toLocaleString('en-US')} rows.`,
        suggestion:
          'A composite or partial index covering the filter predicate can eliminate wasted row fetches.',
      });
    }
  }

  // 5. Nested Loop Amplification
  if (isNestedLoopInner && (node.actualLoops ?? 1) >= 500 && node.inclusiveTimeMs >= 5) {
    addFinding({
      severity: (node.actualLoops ?? 1) >= 5000 ? 'critical' : 'warning',
      code: 'NESTED_LOOP_AMPLIFICATION',
      title: `High loop amplification (${node.actualLoops?.toLocaleString('en-US')}x)`,
      description: `Node executed ${node.actualLoops?.toLocaleString('en-US')} times inside a Nested Loop, accumulating ${node.inclusiveTimeMs.toFixed(2)} ms.`,
      suggestion:
        'Ensure the join column is indexed, or check if stale row estimates prevented a Hash Join.',
    });
  }

  // 6. Hotspot Node (>= 40% of total execution time)
  if (node.timePercentage >= 40 && node.exclusiveTimeMs >= 5 && nodeFindings.length === 0) {
    addFinding({
      severity: 'info',
      code: 'HOTSPOT_NODE',
      title: `Execution hotspot (${node.timePercentage}% of total time)`,
      description: `${node.nodeType} accounts for ${node.exclusiveTimeMs.toFixed(2)} ms (${node.timePercentage}%) of query time.`,
      suggestion: 'Focus optimization efforts on this operator first for maximum latency reduction.',
    });
  }

  node.findings = nodeFindings;

  node.children.forEach((child, idx) => {
    const childIsInner = node.nodeType === 'Nested Loop' && idx === 1;
    detectBottlenecks(child, findings, childIsInner);
  });
}

function convertJsonNode(raw: RawPgPlanNode, pathId: string): ExplainNode {
  const planRows = raw['Plan Rows'] ?? 0;
  const actualRows = raw['Actual Rows'];
  let rowEstimateRatio: number | undefined;

  if (actualRows !== undefined && planRows > 0 && actualRows > 0) {
    rowEstimateRatio = Math.max(actualRows / planRows, planRows / actualRows);
  } else if (actualRows !== undefined && (planRows === 0 || actualRows === 0)) {
    const diff = Math.abs(planRows - actualRows);
    if (diff >= 100) rowEstimateRatio = diff;
  }

  const hasBuffers =
    raw['Shared Hit Blocks'] !== undefined ||
    raw['Shared Read Blocks'] !== undefined ||
    raw['Temp Read Blocks'] !== undefined ||
    raw['Temp Written Blocks'] !== undefined;

  const buffers: BufferStats | undefined = hasBuffers
    ? {
        sharedHit: raw['Shared Hit Blocks'],
        sharedRead: raw['Shared Read Blocks'],
        sharedDirtied: raw['Shared Dirtied Blocks'],
        sharedWritten: raw['Shared Written Blocks'],
        tempRead: raw['Temp Read Blocks'],
        tempWritten: raw['Temp Written Blocks'],
      }
    : undefined;

  const children = (raw.Plans ?? []).map((child, idx) =>
    convertJsonNode(child, `${pathId}.${idx}`),
  );

  return {
    id: pathId,
    nodeType: raw['Node Type'],
    relationName: raw['Relation Name'],
    alias: raw.Alias,
    schema: raw.Schema,
    indexName: raw['Index Name'],
    joinType: raw['Join Type'],
    startupCost: raw['Startup Cost'] ?? 0,
    totalCost: raw['Total Cost'] ?? 0,
    planRows,
    planWidth: raw['Plan Width'] ?? 0,
    actualStartupTime: raw['Actual Startup Time'],
    actualTotalTime: raw['Actual Total Time'],
    actualRows,
    actualLoops: raw['Actual Loops'],
    inclusiveTimeMs: 0,
    exclusiveTimeMs: 0,
    timePercentage: 0,
    rowEstimateRatio,
    filter: raw.Filter,
    rowsRemovedByFilter: raw['Rows Removed by Filter'],
    indexCond: raw['Index Cond'],
    hashCond: raw['Hash Cond'],
    joinFilter: raw['Join Filter'],
    sortKey: raw['Sort Key'],
    sortMethod: raw['Sort Method'],
    sortSpaceUsed: raw['Sort Space Used'],
    sortSpaceType: raw['Sort Space Type'],
    buffers,
    children,
    findings: [],
  };
}

function countNodes(node: ExplainNode): number {
  return 1 + node.children.reduce((acc, c) => acc + countNodes(c), 0);
}

function parseJsonExplain(parsed: unknown): ParsedExplainPlan {
  const rootObj: RawPgExplainRoot = Array.isArray(parsed)
    ? (parsed[0] as RawPgExplainRoot)
    : (parsed as RawPgExplainRoot);

  if (!rootObj || !rootObj.Plan) {
    throw new Error('JSON does not contain a valid PostgreSQL "Plan" root object.');
  }

  const root = convertJsonNode(rootObj.Plan, '0');
  const rootInclusive =
    (root.actualTotalTime ?? 0) * (root.actualLoops ?? 1);
  const totalTimeMs = rootObj['Execution Time'] ?? rootInclusive;

  computeTimings(root, totalTimeMs);
  const findings: BottleneckFinding[] = [];
  detectBottlenecks(root, findings);

  return {
    root,
    planningTimeMs: rootObj['Planning Time'],
    executionTimeMs: rootObj['Execution Time'] ?? rootInclusive,
    totalNodes: countNodes(root),
    findings,
    format: 'json',
  };
}

function parseTextExplain(input: string): ParsedExplainPlan {
  const lines = input.split(/\r?\n/);
  let planningTimeMs: number | undefined;
  let executionTimeMs: number | undefined;

  interface StackItem {
    indent: number;
    node: ExplainNode;
  }

  const stack: StackItem[] = [];
  let root: ExplainNode | null = null;
  let nodeCounter = 0;

  const nodeLineRegex =
    /^(\s*)(?:->\s*)?([A-Za-z0-9_ ]+?)(?:\s+using\s+([^\s(]+))?(?:\s+on\s+([^\s(]+)(?:\s+([^\s(]+))?)?\s+\(cost=([\d.]+)\.\.([\d.]+)\s+rows=(\d+)\s+width=(\d+)\)(?:\s+\(actual\s+time=([\d.]+)\.\.([\d.]+)\s+rows=(\d+)\s+loops=(\d+)\))?/i;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;

    const planTimeMatch = line.match(/^\s*Planning Time:\s*([\d.]+)\s*ms/i);
    if (planTimeMatch) {
      planningTimeMs = parseFloat(planTimeMatch[1]);
      continue;
    }

    const execTimeMatch = line.match(/^\s*Execution Time:\s*([\d.]+)\s*ms/i);
    if (execTimeMatch) {
      executionTimeMs = parseFloat(execTimeMatch[1]);
      continue;
    }

    const nodeMatch = line.match(nodeLineRegex);
    if (nodeMatch) {
      const indent = nodeMatch[1].length + (line.includes('->') ? 2 : 0);
      const nodeType = nodeMatch[2].trim();
      const indexName = nodeMatch[3]?.trim();
      const relationName = nodeMatch[4]?.trim();
      const alias = nodeMatch[5]?.trim();
      const startupCost = parseFloat(nodeMatch[6]);
      const totalCost = parseFloat(nodeMatch[7]);
      const planRows = parseInt(nodeMatch[8], 10);
      const planWidth = parseInt(nodeMatch[9], 10);
      const actualStartupTime = nodeMatch[10] ? parseFloat(nodeMatch[10]) : undefined;
      const actualTotalTime = nodeMatch[11] ? parseFloat(nodeMatch[11]) : undefined;
      const actualRows = nodeMatch[12] ? parseInt(nodeMatch[12], 10) : undefined;
      const actualLoops = nodeMatch[13] ? parseInt(nodeMatch[13], 10) : undefined;

      let rowEstimateRatio: number | undefined;
      if (actualRows !== undefined && planRows > 0 && actualRows > 0) {
        rowEstimateRatio = Math.max(actualRows / planRows, planRows / actualRows);
      }

      const node: ExplainNode = {
        id: `n${nodeCounter++}`,
        nodeType,
        indexName,
        relationName,
        alias,
        startupCost,
        totalCost,
        planRows,
        planWidth,
        actualStartupTime,
        actualTotalTime,
        actualRows,
        actualLoops,
        inclusiveTimeMs: 0,
        exclusiveTimeMs: 0,
        timePercentage: 0,
        rowEstimateRatio,
        children: [],
        findings: [],
      };

      while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }

      if (stack.length === 0) {
        root = node;
      } else {
        stack[stack.length - 1].node.children.push(node);
      }
      stack.push({ indent, node });
      continue;
    }

    // Attach metadata lines to the most recent node
    if (stack.length > 0) {
      const current = stack[stack.length - 1].node;
      const trimmed = line.trim();

      if (trimmed.startsWith('Filter:')) {
        current.filter = trimmed.replace(/^Filter:\s*/, '');
      } else if (trimmed.startsWith('Rows Removed by Filter:')) {
        current.rowsRemovedByFilter = parseInt(
          trimmed.replace(/^Rows Removed by Filter:\s*/, ''),
          10,
        );
      } else if (trimmed.startsWith('Index Cond:')) {
        current.indexCond = trimmed.replace(/^Index Cond:\s*/, '');
      } else if (trimmed.startsWith('Hash Cond:')) {
        current.hashCond = trimmed.replace(/^Hash Cond:\s*/, '');
      } else if (trimmed.startsWith('Sort Key:')) {
        current.sortKey = trimmed
          .replace(/^Sort Key:\s*/, '')
          .split(',')
          .map((s) => s.trim());
      } else if (trimmed.startsWith('Sort Method:')) {
        const smMatch = trimmed.match(/Sort Method:\s*(.+?)\s+(Disk|Memory):\s*(\d+)kB/i);
        if (smMatch) {
          current.sortMethod = smMatch[1];
          current.sortSpaceType = smMatch[2];
          current.sortSpaceUsed = parseInt(smMatch[3], 10);
        }
      } else if (trimmed.startsWith('Buffers:')) {
        const hit = trimmed.match(/hit=(\d+)/);
        const read = trimmed.match(/read=(\d+)/);
        current.buffers = {
          sharedHit: hit ? parseInt(hit[1], 10) : undefined,
          sharedRead: read ? parseInt(read[1], 10) : undefined,
        };
      }
    }
  }

  if (!root) {
    throw new Error(
      'Could not parse EXPLAIN output. Paste PostgreSQL EXPLAIN (ANALYZE, FORMAT JSON) or standard text EXPLAIN ANALYZE.',
    );
  }

  const rootInclusive = (root.actualTotalTime ?? 0) * (root.actualLoops ?? 1);
  const totalTimeMs = executionTimeMs ?? rootInclusive;
  computeTimings(root, totalTimeMs);

  const findings: BottleneckFinding[] = [];
  detectBottlenecks(root, findings);

  return {
    root,
    planningTimeMs,
    executionTimeMs: executionTimeMs ?? rootInclusive,
    totalNodes: countNodes(root),
    findings,
    format: 'text',
  };
}

export function parseExplainPlan(input: string): ParsedExplainPlan {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('EXPLAIN input is empty.');
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    return parseJsonExplain(parsed);
  }

  return parseTextExplain(trimmed);
}
