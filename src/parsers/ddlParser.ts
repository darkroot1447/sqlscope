import type { Column, ParsedSchema, Relationship, Table, TableIndex } from '../types/sql';

function stripQuotes(identifier: string): string {
  const trimmed = identifier.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('`') && trimmed.endsWith('`')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseQualifiedName(raw: string): { schema?: string; name: string } {
  const parts = raw.trim().split('.');
  if (parts.length >= 2) {
    return {
      schema: stripQuotes(parts[parts.length - 2]),
      name: stripQuotes(parts[parts.length - 1]),
    };
  }
  return { name: stripQuotes(parts[0]) };
}

function stripSqlComments(sql: string): string {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        while (i < sql.length && sql[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
        i += 2;
        out += ' ';
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    }

    out += ch;
    i++;
  }

  return out;
}

function splitTopLevel(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && input[i + 1] === "'") {
        current += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      else if (ch === delimiter && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractParenthesizedBody(stmt: string, startIndex: number): { body: string; endIndex: number } | null {
  const openIdx = stmt.indexOf('(', startIndex);
  if (openIdx === -1) return null;

  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = openIdx; i < stmt.length; i++) {
    const ch = stmt[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) {
          return { body: stmt.slice(openIdx + 1, i), endIndex: i };
        }
      }
    }
  }
  return null;
}

function parseColumnList(rawList: string): string[] {
  return splitTopLevel(rawList, ',').map((item) => {
    // Strip ASC/DESC/NULLS LAST etc. for index columns
    const cleaned = item.replace(/\s+(ASC|DESC|NULLS\s+FIRST|NULLS\s+LAST).*$/i, '').trim();
    return stripQuotes(cleaned);
  });
}

function parseColumnDefinition(def: string): Column | null {
  // Match leading identifier (quoted or unquoted)
  const nameMatch = def.match(/^("[^"]+"|`[^`]+`|\[[^\]]+\]|[a-zA-Z_][a-zA-Z0-9_$]*)\s+(.+)$/s);
  if (!nameMatch) return null;

  const name = stripQuotes(nameMatch[1]);
  const rest = nameMatch[2].trim();

  // Extract data type up to first constraint keyword
  const constraintKeywordRegex = /\b(NOT\s+NULL|NULL|PRIMARY\s+KEY|UNIQUE|DEFAULT|REFERENCES|CHECK|GENERATED|CONSTRAINT|COLLATE)\b/i;
  const kwMatch = rest.match(constraintKeywordRegex);
  const rawType = kwMatch && kwMatch.index !== undefined ? rest.slice(0, kwMatch.index).trim() : rest;
  const type = rawType.replace(/\s+/g, ' ') || 'unknown';

  const isPrimaryKey = /\bPRIMARY\s+KEY\b/i.test(rest);
  const isNotNull = /\bNOT\s+NULL\b/i.test(rest) || isPrimaryKey;
  const isUnique = /\bUNIQUE\b/i.test(rest);

  let defaultValue: string | undefined;
  const defaultMatch = rest.match(/\bDEFAULT\s+((?:'[^']*'|\([^)]+\)|[^\s,]+))/i);
  if (defaultMatch) {
    defaultValue = defaultMatch[1];
  }

  let references: Column['references'];
  const refMatch = rest.match(
    /\bREFERENCES\s+([a-zA-Z0-9_."`[\]]+)\s*\(\s*([a-zA-Z0-9_."`[\]]+)\s*\)/i,
  );
  if (refMatch) {
    const target = parseQualifiedName(refMatch[1]);
    references = {
      table: target.name,
      column: stripQuotes(refMatch[2]),
    };
  }

  return {
    name,
    type,
    nullable: !isNotNull,
    isPrimaryKey,
    isForeignKey: Boolean(references),
    isUnique,
    defaultValue,
    references,
  };
}

export function parseDDL(sql: string): ParsedSchema {
  const cleanedSql = stripSqlComments(sql);
  const statements = splitTopLevel(cleanedSql, ';');

  const tableMap = new Map<string, Table>();
  const tableOrder: string[] = [];
  const warnings: string[] = [];

  const getOrCreateTable = (name: string, schema?: string): Table => {
    const key = name.toLowerCase();
    let table = tableMap.get(key);
    if (!table) {
      table = { name, schema, columns: [], indexes: [] };
      tableMap.set(key, table);
      tableOrder.push(key);
    }
    return table;
  };

  for (const stmt of statements) {
    const normalized = stmt.trim();
    if (!normalized) continue;

    // 1. CREATE TABLE
    const createTableMatch = normalized.match(
      /^CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_."`[\]]+)\s*\(/i,
    );
    if (createTableMatch) {
      const { schema, name } = parseQualifiedName(createTableMatch[1]);
      const extracted = extractParenthesizedBody(normalized, createTableMatch[0].length - 1);
      if (!extracted) {
        warnings.push(`Could not parse body of table "${name}".`);
        continue;
      }

      const table = getOrCreateTable(name, schema);
      const items = splitTopLevel(extracted.body, ',');

      for (const item of items) {
        const trimmed = item.trim();
        if (!trimmed) continue;

        const withoutConstraintPrefix = trimmed.replace(
          /^CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|[a-zA-Z_][a-zA-Z0-9_$]*)\s+/i,
          '',
        );

        // Table-level PRIMARY KEY
        const pkMatch = withoutConstraintPrefix.match(/^PRIMARY\s+KEY\s*\(([^)]+)\)/i);
        if (pkMatch) {
          const pkCols = new Set(parseColumnList(pkMatch[1]).map((c) => c.toLowerCase()));
          for (const col of table.columns) {
            if (pkCols.has(col.name.toLowerCase())) {
              col.isPrimaryKey = true;
              col.nullable = false;
            }
          }
          continue;
        }

        // Table-level UNIQUE
        const uniqueMatch = withoutConstraintPrefix.match(/^UNIQUE\s*(?:NULLS\s+(?:NOT\s+)?DISTINCT\s*)?\(([^)]+)\)/i);
        if (uniqueMatch) {
          const uCols = parseColumnList(uniqueMatch[1]);
          if (uCols.length === 1) {
            const targetCol = table.columns.find((c) => c.name.toLowerCase() === uCols[0].toLowerCase());
            if (targetCol) targetCol.isUnique = true;
          }
          continue;
        }

        // Table-level FOREIGN KEY
        const fkMatch = withoutConstraintPrefix.match(
          /^FOREIGN\s+KEY\s*\(\s*([^)]+)\s*\)\s*REFERENCES\s+([a-zA-Z0-9_."`[\]]+)\s*\(\s*([^)]+)\s*\)/i,
        );
        if (fkMatch) {
          const localCols = parseColumnList(fkMatch[1]);
          const targetTable = parseQualifiedName(fkMatch[2]).name;
          const targetCols = parseColumnList(fkMatch[3]);
          localCols.forEach((localCol, idx) => {
            const col = table.columns.find((c) => c.name.toLowerCase() === localCol.toLowerCase());
            if (col) {
              col.isForeignKey = true;
              col.references = {
                table: targetTable,
                column: targetCols[idx] ?? targetCols[0] ?? 'id',
              };
            }
          });
          continue;
        }

        // Skip CHECK / EXCLUDE constraints
        if (/^(CHECK|EXCLUDE)\b/i.test(withoutConstraintPrefix)) {
          continue;
        }

        // Column definition
        const column = parseColumnDefinition(trimmed);
        if (column) {
          table.columns.push(column);
        }
      }
      continue;
    }

    // 2. ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY
    const alterFkMatch = normalized.match(
      /^ALTER\s+TABLE\s+(?:ONLY\s+)?([a-zA-Z0-9_."`[\]]+)\s+ADD\s+(?:CONSTRAINT\s+(?:"[^"]+"|[a-zA-Z0-9_]+)\s+)?FOREIGN\s+KEY\s*\(\s*([^)]+)\s*\)\s*REFERENCES\s+([a-zA-Z0-9_."`[\]]+)\s*\(\s*([^)]+)\s*\)/i,
    );
    if (alterFkMatch) {
      const sourceTableName = parseQualifiedName(alterFkMatch[1]).name;
      const table = tableMap.get(sourceTableName.toLowerCase());
      if (table) {
        const localCols = parseColumnList(alterFkMatch[2]);
        const targetTable = parseQualifiedName(alterFkMatch[3]).name;
        const targetCols = parseColumnList(alterFkMatch[4]);
        localCols.forEach((localCol, idx) => {
          const col = table.columns.find((c) => c.name.toLowerCase() === localCol.toLowerCase());
          if (col) {
            col.isForeignKey = true;
            col.references = {
              table: targetTable,
              column: targetCols[idx] ?? targetCols[0] ?? 'id',
            };
          }
        });
      }
      continue;
    }

    // 3. CREATE [UNIQUE] INDEX
    const indexMatch = normalized.match(
      /^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_."`[\]]+)\s+ON\s+(?:ONLY\s+)?([a-zA-Z0-9_."`[\]]+)\s*(?:USING\s+([a-zA-Z0-9_]+)\s*)?\(([^)]+)\)/i,
    );
    if (indexMatch) {
      const unique = Boolean(indexMatch[1]);
      const indexName = stripQuotes(indexMatch[2]);
      const tableName = parseQualifiedName(indexMatch[3]).name;
      const method = indexMatch[4] ? indexMatch[4].toLowerCase() : 'btree';
      const cols = parseColumnList(indexMatch[5]);

      const table = tableMap.get(tableName.toLowerCase());
      if (table) {
        const idx: TableIndex = {
          name: indexName,
          table: table.name,
          columns: cols,
          unique,
          method,
        };
        table.indexes.push(idx);
      }
    }
  }

  const tables = tableOrder.map((k) => tableMap.get(k)!);
  const relationships: Relationship[] = [];

  for (const table of tables) {
    for (const col of table.columns) {
      if (col.isForeignKey && col.references) {
        const targetExists = tableMap.has(col.references.table.toLowerCase());
        if (!targetExists) {
          warnings.push(
            `Foreign key ${table.name}.${col.name} references missing table "${col.references.table}".`,
          );
        }
        const targetTable = tableMap.get(col.references.table.toLowerCase());
        relationships.push({
          id: `${table.name}.${col.name}->${col.references.table}.${col.references.column}`,
          fromTable: table.name,
          fromColumn: col.name,
          toTable: targetTable?.name ?? col.references.table,
          toColumn: col.references.column,
          cardinality: col.isPrimaryKey || col.isUnique ? '1:1' : 'N:1',
        });
      }
    }
  }

  return { tables, relationships, warnings };
}
