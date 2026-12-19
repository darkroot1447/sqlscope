# SQLScope

[![CI](https://github.com/darkroot1447/sqlscope/actions/workflows/ci.yml/badge.svg)](https://github.com/darkroot1447/sqlscope/actions/workflows/ci.yml)

**Visual SQL Schema Explorer & `EXPLAIN ANALYZE` Bottleneck Analyzer** — runs 100% client-side in your browser with zero backend setup.

## Why SQLScope?

Understanding slow SQL queries usually means jumping between a DDL file, an ER tool, and raw `EXPLAIN ANALYZE` output. **SQLScope** unifies both in one workspace:

- **Interactive ER Diagram:** Parses `CREATE TABLE`, `ALTER TABLE`, `PRIMARY KEY`, `FOREIGN KEY`, and `CREATE INDEX` DDL statements into a draggable, zoomable entity-relationship graph with `1:1` / `N:1` cardinality edges.
- **EXPLAIN ANALYZE Visualizer (JSON & Text):** Supports both `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` and standard `psql` text output.
- **Automatic Bottleneck Detection:**
  - **Sequential Scan on Large/Filtered Tables** — extracts filter columns and generates copyable `CREATE INDEX CONCURRENTLY` SQL.
  - **Disk Sort Spills** — flags external merge sorts spilling to disk and recommends `work_mem` or covering indexes.
  - **Cardinality Misestimates** — detects >=10x row estimate drift and suggests `ANALYZE` / extended stats.
  - **High Filter Discard Ratio** — highlights operators scanning thousands of rows only to discard >75%.
  - **Nested Loop Amplification** — catches inner nodes executing hundreds/thousands of loops.
- **Cross-Linked Schema + Query Warnings:** Tables involved in query bottlenecks are automatically badged directly on the ER diagram.

## Architecture

```mermaid
flowchart LR
  DDL["SQL DDL Input"] --> DDLParser["ddlParser.ts"]
  DDLParser --> Layout["erLayout.ts (Topological Layering)"]
  Layout --> ERCanvas["ERCanvas.tsx (SVG + Draggable Cards)"]

  Explain["EXPLAIN ANALYZE (JSON / Text)"] --> ExplainParser["explainParser.ts"]
  ExplainParser --> Analyzer["Bottleneck Detector"]
  Analyzer --> ExplainTree["ExplainTree.tsx"]
  Analyzer --> Inspector["InspectorPanel.tsx"]
  Analyzer --> ERCanvas
```

## Quick Start

```bash
npm install
npm run dev
```

Run typechecking, unit tests, and production build:

```bash
npm run lint
npm test
npm run build
```
