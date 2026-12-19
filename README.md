<div align="center">

# SQLScope

**Visual SQL Schema Explorer & `EXPLAIN ANALYZE` Bottleneck Analyzer**

Explore entity-relationship diagrams, visualize PostgreSQL query execution plans, and catch performance bottlenecks with one-click index recommendations — **100% client-side, zero backend required**.

[![CI](https://github.com/darkroot1447/sqlscope/actions/workflows/ci.yml/badge.svg)](https://github.com/darkroot1447/sqlscope/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-0EA5E9?logo=githubpages&logoColor=white)](https://darkroot1447.github.io/sqlscope/)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white)
![Privacy](https://img.shields.io/badge/Data-100%25_Client--Side-10B981)

[Features](#-features) • [How It Works](#-how-it-works) • [Bottleneck Rules](#-detected-bottleneck-rules) • [Quick Start](#-quick-start) • [Roadmap](#-roadmap) • [Türkçe](#-türkçe-dokümantasyon)

</div>

---

## Why SQLScope?

Debugging slow SQL queries usually means jumping back and forth between raw DDL files, an ER diagram tool, and dense `EXPLAIN ANALYZE` text dumps. **SQLScope** brings schema topology and runtime query diagnostics into a single workspace:

- **No database connection needed:** Paste your DDL and `EXPLAIN ANALYZE` output directly in the browser — nothing leaves your machine.
- **Schema + Query cross-linking:** Tables involved in slow operators are automatically flagged with warning badges directly on the ER diagram.
- **Actionable fixes, not just charts:** Automatically extracts filter predicates and suggests copyable `CREATE INDEX CONCURRENTLY` and `ANALYZE` statements.

---

## Features

- **Interactive ER Diagram Canvas**
  - Parses `CREATE TABLE`, `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `ALTER TABLE ... ADD FOREIGN KEY`, and `CREATE INDEX` statements.
  - Topological layered auto-layout based on foreign-key dependencies.
  - Draggable table cards, canvas pan/zoom, reset layout, and `1:1` / `N:1` cardinality connectors.
  - Highlights related edges on hover or table selection.
- **Dual-Format `EXPLAIN ANALYZE` Parser**
  - Supports **PostgreSQL JSON format:** `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`
  - Supports **`psql` Text format:** standard indented `EXPLAIN ANALYZE` output.
  - Computes **exclusive time**, **inclusive time**, and **percentage share** for every operator node.
- **Automated Bottleneck Detection**
  - Flags sequential scans, disk sort spills, stale planner statistics, excessive filter discards, and nested-loop amplification.
  - Generates ready-to-copy SQL remediation snippets.
- **Three Built-In Scenarios**
  - Switch between realistic slow, text-formatted, and optimized query plans in one click.
- **Flexible Workspace Views**
  - Toggle between **Split View**, **ER Diagram**, and **EXPLAIN Plan** modes.
  - Prioritized **Inspector Panel** showing operator cost, actual vs. estimated rows, loops, filters, join conditions, and buffer hits/reads.

---

## Detected Bottleneck Rules

| Rule Code | Severity | Trigger Condition | Automated Recommendation |
| :--- | :--- | :--- | :--- |
| `SEQ_SCAN_BOTTLENECK` | `critical` / `warning` | `Seq Scan` with >= 500 filtered rows, >= 2,000 actual rows, or >= 8 ms exclusive time | Generates `CREATE INDEX CONCURRENTLY` using columns extracted from `Filter` |
| `DISK_SORT_SPILL` | `critical` | `Sort Space Type = Disk` or external merge sort | Suggests increasing `work_mem` or adding an index matching `Sort Key` |
| `ROW_ESTIMATE_MISMATCH` | `critical` / `warning` | Planner cardinality estimate is >= 10x off (>= 100x critical) | Generates `ANALYZE <table>;` and notes extended statistics |
| `HIGH_FILTER_DISCARD` | `critical` / `warning` | >= 75% of inspected rows discarded by filter (>= 500 rows) | Suggests a composite or partial index covering the predicate |
| `NESTED_LOOP_AMPLIFICATION` | `critical` / `warning` | Inner `Nested Loop` node executed >= 500 loops and >= 5 ms | Suggests indexing the join column or reviewing join strategy |
| `HOTSPOT_NODE` | `info` | Any operator taking >= 40% of total query execution time | Highlights the highest-leverage operator to optimize first |

---

## Built-In Presets

| Preset | Format | What It Demonstrates |
| :--- | :--- | :--- |
| **E-Commerce Order Analytics** | `JSON` | Multi-table schema (`users`, `orders`, `order_items`, `products`, `payments`), `Seq Scan` on `orders`, disk sort spill (`6144 kB`), and severe cardinality misestimates |
| **Multi-Tenant SaaS Events** | `TEXT` | Standard `psql` output with `Nested Loop` amplification (800x loops) and high filter discard ratio |
| **Optimized Index Scan** | `JSON` | Clean composite index scan (`0.24 ms`, 0 bottlenecks) for side-by-side comparison |

---

## How It Works

```mermaid
flowchart LR
  DDL["SQL DDL Input"] --> DDLParser["ddlParser.ts"]
  DDLParser --> Layout["erLayout.ts (Topological Layers)"]
  Layout --> ERCanvas["ERCanvas.tsx (SVG + Draggable Cards)"]

  Explain["EXPLAIN ANALYZE (JSON / Text)"] --> ExplainParser["explainParser.ts"]
  ExplainParser --> Timings["Exclusive / Inclusive Time Engine"]
  Timings --> Analyzer["Bottleneck Detector"]
  Analyzer --> ExplainTree["ExplainTree.tsx"]
  Analyzer --> Inspector["InspectorPanel.tsx"]
  Analyzer --> ERCanvas
```

### Generate an Input Plan from PostgreSQL

Run either command against your database and paste the result into the **EXPLAIN ANALYZE** tab:

```sql
-- Recommended (richest buffer & sort metadata)
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT o.id, o.total_cents, u.email
FROM orders o
JOIN users u ON u.id = o.user_id
WHERE o.status = 'paid'
ORDER BY o.created_at DESC
LIMIT 50;
```

```sql
-- Also supported (plain psql text output)
EXPLAIN ANALYZE
SELECT * FROM events WHERE workspace_id = '...';
```

---

## Quick Start

### Prerequisites
- Node.js `>= 20`
- npm `>= 10`

### Local Development

```bash
git clone https://github.com/darkroot1447/sqlscope.git
cd sqlscope
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server with HMR |
| `npm run lint` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit tests |
| `npm run build` | Typecheck and build production bundle to `dist/` |
| `npm run preview` | Preview the production build locally |

---

## Project Structure

```text
sqlscope/
├── .github/
│   └── workflows/
│       └── ci.yml              # Typecheck, Vitest tests, and build CI
├── src/
│   ├── components/
│   │   ├── ERCanvas.tsx        # Interactive pan/zoom ER graph & SVG edges
│   │   ├── ExplainTree.tsx     # Hierarchical execution tree with timing bars
│   │   └── InspectorPanel.tsx  # Selected node/table details & SQL fixes
│   ├── data/
│   │   └── presets.ts          # Built-in DDL & EXPLAIN ANALYZE scenarios
│   ├── parsers/
│   │   ├── ddlParser.ts        # SQL DDL tokenizer & relationship extractor
│   │   └── explainParser.ts    # JSON/Text EXPLAIN parser & bottleneck rules
│   ├── types/
│   │   └── sql.ts              # Shared domain types
│   ├── utils/
│   │   └── erLayout.ts         # Layered topological ER table positioning
│   ├── App.tsx                 # Main workspace layout & view state
│   ├── index.css               # Design tokens & dark theme styles
│   └── main.tsx                # Entry point
├── tests/
│   ├── ddlParser.test.ts       # DDL parser & cardinality tests
│   └── explainParser.test.ts   # JSON/Text EXPLAIN & bottleneck tests
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Roadmap

- [ ] Export ER diagram as SVG / PNG
- [ ] Shareable URL state (compressed DDL + EXPLAIN in query hash)
- [ ] Support for MySQL `EXPLAIN FORMAT=JSON` and SQLite `EXPLAIN QUERY PLAN`
- [ ] Compare two `EXPLAIN ANALYZE` plans side-by-side (before vs. after index)
- [ ] Live SQL editor syntax highlighting
- [ ] One-click GitHub Pages / Vercel deploy workflow

---

## Contributing

Contributions, bug reports, and feature ideas are welcome!

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/your-feature`)
3. Run verification (`npm run lint && npm test && npm run build`)
4. Open a Pull Request

---

## License

This project is open source and available for personal and educational use. Feel free to fork and build on top of it!

---
---

<div align="center">

## 🇹🇷 Türkçe Dokümantasyon

**Görsel SQL Şema Gezgini & `EXPLAIN ANALYZE` Darboğaz Analizörü**

Varlık-ilişki (ER) diyagramlarını keşfedin, PostgreSQL sorgu yürütme planlarını görselleştirin ve tek tıkla kopyalanabilir indeks önerileriyle performans darboğazlarını yakalayın — **%100 tarayıcı içinde çalışır, sunucu kurulumu gerektirmez**.

[Özellikler](#özellikler) • [Nasıl Çalışır?](#nasıl-çalışır) • [Darboğaz Kuralları](#tespit-edilen-darboğaz-kuralları) • [Hızlı Başlangıç](#hızlı-başlangıç) • [Yol Haritası](#yol-haritası)

</div>

---

### Neden SQLScope?

Yavaş SQL sorgularını incelemek genellikle ham DDL dosyaları, bir ER diyagramı aracı ve karmaşık `EXPLAIN ANALYZE` çıktıları arasında gidip gelmeyi gerektirir. **SQLScope**, şema yapısını ve çalışma zamanı sorgu analizini tek bir çalışma alanında birleştirir:

- **Veritabanı bağlantısı gerekmez:** DDL ve `EXPLAIN ANALYZE` çıktınızı doğrudan tarayıcıya yapıştırın — verileriniz bilgisayarınızdan dışarı çıkmaz.
- **Şema + sorgu çapraz bağlantısı:** Yavaş operatörlerde yer alan tablolar ER diyagramı üzerinde otomatik olarak uyarı rozetiyle işaretlenir.
- **Sadece grafik değil, uygulanabilir çözüm:** Filtre koşullarındaki sütunları otomatik çıkarıp kopyalanabilir `CREATE INDEX CONCURRENTLY` ve `ANALYZE` sorguları üretir.

---

### Özellikler

- **Etkileşimli ER Diyagramı Tuvali**
  - `CREATE TABLE`, `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `ALTER TABLE ... ADD FOREIGN KEY` ve `CREATE INDEX` ifadelerini ayrıştırır.
  - Yabancı anahtar bağımlılıklarına göre katmanlı (topolojik) otomatik yerleşim yapar.
  - Sürüklenebilir tablo kartları, yakınlaştırma/uzaklaştırma (zoom/pan), yerleşim sıfırlama ve `1:1` / `N:1` ilişki okları sunar.
  - Bir tablonun üzerine gelindiğinde veya seçildiğinde ilişkili bağlantıları vurgular.
- **Çift Formatlı `EXPLAIN ANALYZE` Ayrıştırıcı**
  - **PostgreSQL JSON formatı:** `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`
  - **`psql` metin (Text) formatı:** standart girintili `EXPLAIN ANALYZE` çıktısı.
  - Her operatör için **özel (exclusive)** süre, **toplam (inclusive)** süre ve **yüzde payı** hesaplar.
- **Otomatik Darboğaz Tespiti**
  - Sequential Scan, diske taşan sıralamalar (Disk Sort Spill), eski istatistikler, yüksek filtre eleme oranı ve Nested Loop çarpan etkisini otomatik yakalar.
  - Kopyalanmaya hazır SQL düzeltme önerileri üretir.
- **Üç Hazır Senaryo**
  - Gerçekçi yavaş plan, düz metin planı ve optimize edilmiş indeks planı arasında tek tıkla geçiş yapılabilir.
- **Esnek Çalışma Alanı Görünümleri**
  - **Split (Bölünmüş)**, **ER Diagram** ve **EXPLAIN Plan** görünümleri arasında geçiş yapabilirsiniz.
  - Önceliklendirilmiş **Inspector Panel** ile maliyet, gerçek/tahmini satır sayısı, döngü (loop), filtre, birleştirme koşulu ve buffer istatistiklerini anında görebilirsiniz.

---

### Tespit Edilen Darboğaz Kuralları

| Kural Kodu | Önem | Tetikleyici Koşul | Otomatik Öneri |
| :--- | :--- | :--- | :--- |
| `SEQ_SCAN_BOTTLENECK` | `critical` / `warning` | `Seq Scan` üzerinde >= 500 filtrelenmiş satır, >= 2.000 gerçek satır veya >= 8 ms exclusive süre | `Filter` ifadesindeki sütunları çıkararak `CREATE INDEX CONCURRENTLY` üretir |
| `DISK_SORT_SPILL` | `critical` | `Sort Space Type = Disk` veya external merge sort | `work_mem` değerini artırmayı veya `Sort Key` ile uyumlu indeks eklemeyi önerir |
| `ROW_ESTIMATE_MISMATCH` | `critical` / `warning` | Planlayıcı satır tahmini >= 10 kat sapmalı (>= 100 kat kritik) | `ANALYZE <table>;` önerir ve ilişkili sütunlar için extended statistics notu düşer |
| `HIGH_FILTER_DISCARD` | `critical` / `warning` | İncelenen satırların >= %75'i filtre tarafından eleniyor (>= 500 satır) | Filtreyi kapsayan bileşik (composite) veya kısmi (partial) indeks önerir |
| `NESTED_LOOP_AMPLIFICATION` | `critical` / `warning` | İç `Nested Loop` düğümü >= 500 kez çalışıp >= 5 ms tüketiyor | Birleştirme (join) sütununu indekslemeyi veya join stratejisini gözden geçirmeyi önerir |
| `HOTSPOT_NODE` | `info` | Toplam sorgu süresinin >= %40'ını tek başına tüketen operatör | Optimizasyona ilk başlanması gereken en yüksek etkili operatörü işaretler |

---

### Hazır Senaryolar

| Senaryo | Format | Gösterdiği Durum |
| :--- | :--- | :--- |
| **E-Commerce Order Analytics** | `JSON` | Çok tablolu şema (`users`, `orders`, `order_items`, `products`, `payments`), `orders` üzerinde `Seq Scan`, disk sort spill (`6144 kB`) ve yüksek satır tahmin sapması |
| **Multi-Tenant SaaS Events** | `TEXT` | Standart `psql` çıktısında `Nested Loop` çarpan etkisi (800x döngü) ve yüksek filtre eleme oranı |
| **Optimized Index Scan** | `JSON` | Karşılaştırma için 0 darboğazlı, bileşik indeks kullanan hızlı plan (`0.24 ms`) |

---

### Nasıl Çalışır?

```mermaid
flowchart LR
  DDL["SQL DDL Girdisi"] --> DDLParser["ddlParser.ts"]
  DDLParser --> Layout["erLayout.ts (Topolojik Katmanlar)"]
  Layout --> ERCanvas["ERCanvas.tsx (SVG + Sürüklenebilir Kartlar)"]

  Explain["EXPLAIN ANALYZE (JSON / Text)"] --> ExplainParser["explainParser.ts"]
  ExplainParser --> Timings["Exclusive / Inclusive Süre Motoru"]
  Timings --> Analyzer["Darboğaz Dedektörü"]
  Analyzer --> ExplainTree["ExplainTree.tsx"]
  Analyzer --> Inspector["InspectorPanel.tsx"]
  Analyzer --> ERCanvas
```

#### PostgreSQL'den Plan Çıktısı Alma

Aşağıdaki komutlardan birini veritabanınızda çalıştırıp sonucu **EXPLAIN ANALYZE** sekmesine yapıştırın:

```sql
-- Önerilen (en detaylı buffer ve sort bilgisi için)
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT o.id, o.total_cents, u.email
FROM orders o
JOIN users u ON u.id = o.user_id
WHERE o.status = 'paid'
ORDER BY o.created_at DESC
LIMIT 50;
```

```sql
-- Ayrıca desteklenir (düz psql metin çıktısı)
EXPLAIN ANALYZE
SELECT * FROM events WHERE workspace_id = '...';
```

---

### Hızlı Başlangıç

#### Gereksinimler
- Node.js `>= 20`
- npm `>= 10`

#### Yerel Kurulum

```bash
git clone https://github.com/darkroot1447/sqlscope.git
cd sqlscope
npm install
npm run dev
```

Tarayıcınızda `http://localhost:5173` adresini açın.

#### Komutlar

| Komut | Açıklama |
| :--- | :--- |
| `npm run dev` | Vite geliştirme sunucusunu HMR ile başlatır |
| `npm run lint` | TypeScript tip kontrolünü çalıştırır (`tsc --noEmit`) |
| `npm test` | Vitest birim testlerini çalıştırır |
| `npm run build` | Tip kontrolü yapıp üretim paketini `dist/` içine derler |
| `npm run preview` | Üretim derlemesini yerelde önizler |

---

### Yol Haritası

- [ ] ER diyagramını SVG / PNG olarak dışa aktarma
- [ ] Paylaşılabilir URL durumu (sıkıştırılmış DDL + EXPLAIN hash bağlantısı)
- [ ] MySQL `EXPLAIN FORMAT=JSON` ve SQLite `EXPLAIN QUERY PLAN` desteği
- [ ] İki `EXPLAIN ANALYZE` planını yan yana karşılaştırma (indeks öncesi / sonrası)
- [ ] Canlı SQL editörü sözdizimi renklendirmesi
- [ ] Tek tıkla GitHub Pages / Vercel yayınlama iş akışı

---

### Katkıda Bulunma

Katkılar, hata bildirimleri ve özellik önerileri her zaman açıktır!

1. Repoyu forklayın
2. Yeni bir branch açın (`git checkout -b feat/yeni-ozellik`)
3. Doğrulama komutlarını çalıştırın (`npm run lint && npm test && npm run build`)
4. Pull Request açın

### Lisans

Bu proje kişisel ve eğitim amaçlı kullanım için açık kaynak olarak sunulmaktadır. Forklayıp üzerine geliştirebilirsiniz.
