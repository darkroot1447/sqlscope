import { describe, expect, it } from 'vitest';
import { parseDDL } from '../src/parsers/ddlParser';

describe('parseDDL', () => {
  it('parses tables, primary keys, foreign keys, and indexes', () => {
    const sql = `
      -- Users table
      CREATE TABLE public.users (
        id BIGSERIAL PRIMARY KEY,
        email VARCHAR(255) NOT NULL UNIQUE
      );

      CREATE TABLE orders (
        id BIGINT NOT NULL,
        user_id BIGINT NOT NULL REFERENCES users(id),
        status VARCHAR(32) NOT NULL,
        PRIMARY KEY (id)
      );

      CREATE TABLE profiles (
        user_id BIGINT PRIMARY KEY REFERENCES users(id),
        bio TEXT
      );

      CREATE INDEX idx_orders_status ON orders USING btree (status);
    `;

    const result = parseDDL(sql);
    expect(result.warnings).toHaveLength(0);
    expect(result.tables).toHaveLength(3);

    const orders = result.tables.find((t) => t.name === 'orders');
    expect(orders).toBeDefined();
    expect(orders?.columns.find((c) => c.name === 'id')?.isPrimaryKey).toBe(true);
    expect(orders?.columns.find((c) => c.name === 'user_id')?.isForeignKey).toBe(true);
    expect(orders?.indexes).toHaveLength(1);
    expect(orders?.indexes[0].name).toBe('idx_orders_status');

    expect(result.relationships).toHaveLength(2);
    const orderRel = result.relationships.find((r) => r.fromTable === 'orders');
    expect(orderRel?.cardinality).toBe('N:1');

    const profileRel = result.relationships.find((r) => r.fromTable === 'profiles');
    expect(profileRel?.cardinality).toBe('1:1');
  });

  it('supports ALTER TABLE ADD FOREIGN KEY and table-level FOREIGN KEY', () => {
    const sql = `
      CREATE TABLE orgs (id UUID PRIMARY KEY);
      CREATE TABLE members (
        id UUID PRIMARY KEY,
        org_id UUID NOT NULL,
        invited_by UUID,
        CONSTRAINT fk_org FOREIGN KEY (org_id) REFERENCES orgs(id)
      );
      ALTER TABLE members ADD CONSTRAINT fk_inviter FOREIGN KEY (invited_by) REFERENCES members(id);
    `;

    const result = parseDDL(sql);
    expect(result.relationships).toHaveLength(2);
    expect(result.warnings).toHaveLength(0);
  });
});
