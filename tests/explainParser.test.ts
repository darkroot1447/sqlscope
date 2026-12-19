import { describe, expect, it } from 'vitest';
import { parseExplainPlan } from '../src/parsers/explainParser';
import { SQL_PRESETS } from '../src/data/presets';

describe('parseExplainPlan', () => {
  it('detects seq scan, disk sort spill, and row estimate mismatch in JSON plan', () => {
    const preset = SQL_PRESETS.find((p) => p.id === 'ecommerce-bottleneck')!;
    const plan = parseExplainPlan(preset.explain);

    expect(plan.format).toBe('json');
    expect(plan.executionTimeMs).toBeCloseTo(143.12, 2);
    expect(plan.totalNodes).toBe(6);

    const codes = plan.findings.map((f) => f.code);
    expect(codes).toContain('SEQ_SCAN_BOTTLENECK');
    expect(codes).toContain('DISK_SORT_SPILL');
    expect(codes).toContain('ROW_ESTIMATE_MISMATCH');

    const seqFinding = plan.findings.find((f) => f.code === 'SEQ_SCAN_BOTTLENECK');
    expect(seqFinding?.suggestedSql).toContain('CREATE INDEX CONCURRENTLY');
    expect(seqFinding?.suggestedSql).toContain('orders');
  });

  it('parses psql text EXPLAIN ANALYZE and detects nested loop amplification', () => {
    const preset = SQL_PRESETS.find((p) => p.id === 'saas-text-explain')!;
    const plan = parseExplainPlan(preset.explain);

    expect(plan.format).toBe('text');
    expect(plan.totalNodes).toBe(3);
    expect(plan.executionTimeMs).toBeCloseTo(90.15, 2);

    const codes = plan.findings.map((f) => f.code);
    expect(codes).toContain('NESTED_LOOP_AMPLIFICATION');
    expect(codes).toContain('HIGH_FILTER_DISCARD');
  });

  it('reports zero bottlenecks on an optimized index scan plan', () => {
    const preset = SQL_PRESETS.find((p) => p.id === 'healthy-index-plan')!;
    const plan = parseExplainPlan(preset.explain);

    expect(plan.findings).toHaveLength(0);
    expect(plan.root.nodeType).toBe('Index Scan');
  });
});
