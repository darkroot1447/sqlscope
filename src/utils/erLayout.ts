import type { Relationship, Table } from '../types/sql';

export interface TablePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const TABLE_CARD_WIDTH = 276;
export const TABLE_HEADER_HEIGHT = 40;
export const TABLE_ROW_HEIGHT = 27;
export const TABLE_FOOTER_HEIGHT = 14;

export function estimateTableHeight(table: Table): number {
  const indexBadgeRow = table.indexes.length > 0 ? 26 : 0;
  return TABLE_HEADER_HEIGHT + table.columns.length * TABLE_ROW_HEIGHT + indexBadgeRow + TABLE_FOOTER_HEIGHT;
}

/**
 * Computes a clean layered layout for ER tables based on foreign-key dependency depth.
 * Referenced (parent) tables are placed to the left; referencing (child) tables flow rightward.
 */
export function computeERLayout(
  tables: Table[],
  relationships: Relationship[],
): Record<string, TablePosition> {
  if (tables.length === 0) return {};

  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const t of tables) {
    inDegree.set(t.name, 0);
    adj.set(t.name, []);
  }

  for (const rel of relationships) {
    if (rel.fromTable === rel.toTable) continue;
    if (!adj.has(rel.toTable) || !inDegree.has(rel.fromTable)) continue;
    adj.get(rel.toTable)!.push(rel.fromTable);
    inDegree.set(rel.fromTable, (inDegree.get(rel.fromTable) ?? 0) + 1);
  }

  // Assign topological layer (BFS from root/parent tables)
  const layer = new Map<string, number>();
  const queue: string[] = [];

  for (const t of tables) {
    if ((inDegree.get(t.name) ?? 0) === 0) {
      layer.set(t.name, 0);
      queue.push(t.name);
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLayer = layer.get(curr) ?? 0;
    for (const next of adj.get(curr) ?? []) {
      const nextDegree = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDegree);
      layer.set(next, Math.max(layer.get(next) ?? 0, currLayer + 1));
      if (nextDegree === 0) {
        queue.push(next);
      }
    }
  }

  // Handle cycles or disconnected components
  for (const t of tables) {
    if (!layer.has(t.name)) {
      layer.set(t.name, 0);
    }
  }

  // Group tables by layer
  const columns = new Map<number, Table[]>();
  for (const t of tables) {
    const l = layer.get(t.name) ?? 0;
    if (!columns.has(l)) columns.set(l, []);
    columns.get(l)!.push(t);
  }

  const colKeys = Array.from(columns.keys()).sort((a, b) => a - b);
  const horizontalGap = 110;
  const verticalGap = 42;
  const startX = 48;
  const startY = 48;

  const positions: Record<string, TablePosition> = {};

  for (const colIdx of colKeys) {
    const colTables = columns.get(colIdx)!;
    let currentY = startY;
    const x = startX + colIdx * (TABLE_CARD_WIDTH + horizontalGap);

    for (const table of colTables) {
      const height = estimateTableHeight(table);
      positions[table.name] = {
        x,
        y: currentY,
        width: TABLE_CARD_WIDTH,
        height,
      };
      currentY += height + verticalGap;
    }
  }

  return positions;
}
