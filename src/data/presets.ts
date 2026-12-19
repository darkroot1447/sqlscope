export interface SqlPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  ddl: string;
  explain: string;
}

export const SQL_PRESETS: SqlPreset[] = [
  {
    id: 'ecommerce-bottleneck',
    name: 'E-Commerce Order Analytics',
    badge: 'JSON · Slow Plan',
    description: 'Sequential scan on orders + disk sort spill + stale planner stats.',
    ddl: `-- E-Commerce Core Schema
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  tier VARCHAR(32) NOT NULL DEFAULT 'standard',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
  id BIGSERIAL PRIMARY KEY,
  sku VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  category VARCHAR(80) NOT NULL,
  price_cents INTEGER NOT NULL
);

CREATE TABLE orders (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  status VARCHAR(32) NOT NULL,
  total_cents INTEGER NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  product_id BIGINT NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL
);

CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL UNIQUE REFERENCES orders(id),
  provider VARCHAR(40) NOT NULL,
  paid_at TIMESTAMPTZ
);

CREATE INDEX idx_order_items_order_id ON order_items (order_id);
CREATE INDEX idx_products_category ON products (category);`,
    explain: `[
  {
    "Plan": {
      "Node Type": "Limit",
      "Startup Cost": 14820.45,
      "Total Cost": 14825.10,
      "Plan Rows": 50,
      "Plan Width": 72,
      "Actual Startup Time": 142.31,
      "Actual Total Time": 142.48,
      "Actual Rows": 50,
      "Actual Loops": 1,
      "Shared Hit Blocks": 1240,
      "Shared Read Blocks": 4812,
      "Plans": [
        {
          "Node Type": "Sort",
          "Startup Cost": 14820.45,
          "Total Cost": 14912.80,
          "Plan Rows": 36940,
          "Plan Width": 72,
          "Actual Startup Time": 142.30,
          "Actual Total Time": 142.39,
          "Actual Rows": 50,
          "Actual Loops": 1,
          "Sort Key": ["orders.created_at DESC"],
          "Sort Method": "external merge",
          "Sort Space Used": 6144,
          "Sort Space Type": "Disk",
          "Temp Read Blocks": 384,
          "Temp Written Blocks": 768,
          "Plans": [
            {
              "Node Type": "Hash Join",
              "Join Type": "Inner",
              "Startup Cost": 412.00,
              "Total Cost": 11940.20,
              "Plan Rows": 36940,
              "Plan Width": 72,
              "Actual Startup Time": 4.22,
              "Actual Total Time": 118.45,
              "Actual Rows": 4820,
              "Actual Loops": 1,
              "Hash Cond": "(orders.user_id = users.id)",
              "Plans": [
                {
                  "Node Type": "Seq Scan",
                  "Relation Name": "orders",
                  "Alias": "orders",
                  "Startup Cost": 0.00,
                  "Total Cost": 9840.00,
                  "Plan Rows": 180,
                  "Plan Width": 40,
                  "Actual Startup Time": 0.14,
                  "Actual Total Time": 96.80,
                  "Actual Rows": 4820,
                  "Actual Loops": 1,
                  "Filter": "(status = 'paid'::text)",
                  "Rows Removed by Filter": 95180,
                  "Shared Hit Blocks": 910,
                  "Shared Read Blocks": 4620
                },
                {
                  "Node Type": "Hash",
                  "Startup Cost": 285.00,
                  "Total Cost": 285.00,
                  "Plan Rows": 10160,
                  "Plan Width": 36,
                  "Actual Startup Time": 3.95,
                  "Actual Total Time": 3.96,
                  "Actual Rows": 10160,
                  "Actual Loops": 1,
                  "Shared Hit Blocks": 183,
                  "Shared Read Blocks": 0,
                  "Plans": [
                    {
                      "Node Type": "Seq Scan",
                      "Relation Name": "users",
                      "Alias": "users",
                      "Startup Cost": 0.00,
                      "Total Cost": 285.00,
                      "Plan Rows": 10160,
                      "Plan Width": 36,
                      "Actual Startup Time": 0.02,
                      "Actual Total Time": 1.85,
                      "Actual Rows": 10160,
                      "Actual Loops": 1
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    },
    "Planning Time": 1.42,
    "Execution Time": 143.12
  }
]`,
  },
  {
    id: 'saas-text-explain',
    name: 'Multi-Tenant SaaS Events',
    badge: 'TEXT · Nested Loop',
    description: 'psql text EXPLAIN ANALYZE with Nested Loop amplification.',
    ddl: `CREATE TABLE organizations (
  id UUID PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  plan VARCHAR(32) NOT NULL
);

CREATE TABLE workspaces (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id),
  slug VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE api_keys (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id),
  prefix VARCHAR(16) NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE events (
  id BIGSERIAL PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id),
  event_name VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_workspaces_org_id ON workspaces (org_id);`,
    explain: `Nested Loop  (cost=0.43..18420.11 rows=1200 width=48) (actual time=0.28..89.40 rows=1450 loops=1)
  ->  Seq Scan on workspaces  (cost=0.00..42.10 rows=800 width=32) (actual time=0.03..0.62 rows=800 loops=1)
        Filter: (org_id IS NOT NULL)
  ->  Seq Scan on events  (cost=0.00..22.80 rows=2 width=24) (actual time=0.09..0.11 rows=2 loops=800)
        Filter: (workspace_id = workspaces.id)
        Rows Removed by Filter: 1850
Planning Time: 0.74 ms
Execution Time: 90.15 ms`,
  },
  {
    id: 'healthy-index-plan',
    name: 'Optimized Index Scan',
    badge: 'JSON · Healthy',
    description: 'Fast index-only & hash-join query with zero bottlenecks.',
    ddl: `CREATE TABLE customers (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  country CHAR(2) NOT NULL
);

CREATE TABLE invoices (
  id BIGSERIAL PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers(id),
  status VARCHAR(24) NOT NULL,
  amount_cents INTEGER NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_invoices_customer_status ON invoices (customer_id, status);`,
    explain: `[
  {
    "Plan": {
      "Node Type": "Index Scan",
      "Index Name": "idx_invoices_customer_status",
      "Relation Name": "invoices",
      "Alias": "invoices",
      "Startup Cost": 0.43,
      "Total Cost": 12.85,
      "Plan Rows": 18,
      "Plan Width": 44,
      "Actual Startup Time": 0.04,
      "Actual Total Time": 0.19,
      "Actual Rows": 16,
      "Actual Loops": 1,
      "Index Cond": "((customer_id = 42) AND (status = 'paid'::text))",
      "Shared Hit Blocks": 5,
      "Shared Read Blocks": 0
    },
    "Planning Time": 0.31,
    "Execution Time": 0.24
  }
]`,
  },
];
