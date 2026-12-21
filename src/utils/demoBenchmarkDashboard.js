import { serializeDashboardContent } from "./dashboardSchema";

function cached(fields, rows, engine = "duckdb") {
  return {
    fields,
    rows,
    rowCount: rows.length,
    executionTimeMs: 12,
    engine,
    updatedAt: "2026-12-18T12:00:00.000Z",
  };
}

/**
 * Builds a self-contained default demo dashboard comparing Livy UI against
 * competing BI platforms while showcasing every widget type with inline SQL
 * (no external database tables required) and pre-populated cachedResult data.
 */
export function createBenchmarkDemoDashboard() {
  return {
    version: 1,
    title: "Livy UI Benchmark & Widget Showcase",
    description:
      "Self-contained demo dashboard comparing Livy UI against Superset, Metabase, Grafana & Looker while demonstrating every widget type with cached data and table-free SQL.",
    refreshIntervalSec: 0,
    layoutMode: "grid",
    timeRange: { preset: "all", from: null, to: null },
    parameters: {
      limit: "100",
      commit_page: "1",
      competitor: "All",
      engine: "DuckDB-WASM",
    },
    widgets: [
      {
        id: "demo-01-guide-md",
        title: "Welcome: How Widgets & Benchmarks Work",
        description: "Markdown Note widget — displays formatted guides, documentation, and inline notes without SQL.",
        type: "markdown",
        sql: "",
        markdown: [
          "### Livy UI Widget & Benchmark Showcase",
          "Every panel below runs **without any database table** using pre-cached results and inline DuckDB `VALUES` SQL.",
          "- **Hover `(i)`** on any panel header to read what that widget type does.",
          "- **Click Edit** in the top toolbar to inspect or clone any widget's SQL and field mapping.",
          "- **Click a chart bar or slice** to cross-filter sibling widgets.",
          "- **Live GitHub Stats:** The GitHub Repo, Branch & Commit widgets at the bottom query `https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui` live via DuckDB `read_json_auto` (no auth required, with cached fallback).",
        ].join("\n"),
        compute: { engine: "auto", hostId: null, database: "" },
        mapping: {},
        layout: { x: 0, y: 0, w: 6, h: 4, colSpan: 2, rowSpan: 1 },
      },
      {
        id: "demo-02-clock",
        title: "System Real-Time Clock (gauge_clock)",
        description: "Analog Clock (Gauge) — live 1-second ECharts clock widget with optional timezone support and zero SQL.",
        type: "gauge_clock",
        sql: "",
        compute: { engine: "auto", hostId: null, database: "" },
        mapping: { timezone: "" },
        layout: { x: 6, y: 0, w: 3, h: 4, colSpan: 1, rowSpan: 1 },
      },
      {
        id: "demo-03-countdown",
        title: "Next Benchmark Cycle (countdown)",
        description: "Countdown & Alert — live ticking timer computed from SQL remaining seconds with optional browser notification.",
        type: "countdown",
        sql: "SELECT 3600 AS remaining_sec, 'Next Benchmark Snapshot' AS label",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {
          remainingSecondsField: "remaining_sec",
          activeMessage: "Next run in {time}",
          completedMessage: "Benchmark cycle ready!",
          enableNotification: false,
          enableSound: false,
        },
        layout: { x: 9, y: 0, w: 3, h: 4, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "remaining_sec", type: "integer" },
            { name: "label", type: "varchar" },
          ],
          [{ remaining_sec: 3600, label: "Next Benchmark Snapshot" }]
        ),
      },
      {
        id: "demo-04-kpi-latency",
        title: "Livy UI Cold-Start Latency (kpi)",
        description: "KPI Card — highlights a primary metric and comparison delta vs competing BI tools.",
        type: "kpi",
        sql: "SELECT 180 AS cold_start_ms, '-92% vs legacy BI (4,200 ms)' AS delta",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { valueField: "cold_start_ms", deltaField: "delta", format: "number" },
        layout: { x: 0, y: 4, w: 3, h: 3, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "cold_start_ms", type: "integer" },
            { name: "delta", type: "varchar" },
          ],
          [{ cold_start_ms: 180, delta: "-92% vs legacy BI (4,200 ms)" }]
        ),
      },
      {
        id: "demo-05-stat-throughput",
        title: "In-Browser Throughput (stat)",
        description: "Grafana-style Stat Card — displays a numeric metric with threshold-driven color coding.",
        type: "stat",
        sql: "SELECT 1850000 AS rows_per_sec, '+3.4x faster than REST-backed BI' AS delta",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {
          valueField: "rows_per_sec",
          deltaField: "delta",
          suffix: " rows/s",
          colorMode: "value",
          thresholds: [
            { value: 500000, color: "amber" },
            { value: 1200000, color: "emerald" },
          ],
        },
        layout: { x: 3, y: 4, w: 3, h: 3, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "rows_per_sec", type: "integer" },
            { name: "delta", type: "varchar" },
          ],
          [{ rows_per_sec: 1850000, delta: "+3.4x faster than REST-backed BI" }]
        ),
      },
      {
        id: "demo-06-gauge-cache",
        title: "DuckDB-WASM Cache Hit % (gauge)",
        description: "Radial Gauge — shows a single percentage/score along a 0–100 radial arc.",
        type: "gauge",
        sql: "SELECT 94.6 AS cache_hit_pct",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { valueField: "cache_hit_pct", min: 0, max: 100, suffix: "%" },
        layout: { x: 6, y: 4, w: 3, h: 3, colSpan: 1, rowSpan: 1 },
        cachedResult: cached([{ name: "cache_hit_pct", type: "double" }], [{ cache_hit_pct: 94.6 }]),
      },
      {
        id: "demo-07-grade-score",
        title: "Overall Benchmark Score (grade_gauge)",
        description: "Grade / Stage Gauge — maps a 0–100 score into qualitative performance bands.",
        type: "grade_gauge",
        sql: "SELECT 96 AS score",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { valueField: "score", min: 0, max: 100, suffix: "" },
        layout: { x: 9, y: 4, w: 3, h: 3, colSpan: 1, rowSpan: 1 },
        cachedResult: cached([{ name: "score", type: "integer" }], [{ score: 96 }]),
      },
      {
        id: "demo-08-bar-latency",
        title: "Query Latency: Livy UI vs Competitors (bar)",
        description: "Bar Chart — compares grouped metrics across categories (lower ms is faster).",
        type: "bar",
        sql: "SELECT * FROM (VALUES ('Cold Start', 180, 2400, 1950), ('100k Agg', 42, 680, 510), ('1M Filter', 115, 1820, 1490), ('Join + Sort', 165, 2950, 2210)) AS t(workload, livy_ui_ms, superset_ms, metabase_ms)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "workload", yFields: ["livy_ui_ms", "superset_ms", "metabase_ms"] },
        layout: { x: 0, y: 7, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "workload", type: "varchar" },
            { name: "livy_ui_ms", type: "integer" },
            { name: "superset_ms", type: "integer" },
            { name: "metabase_ms", type: "integer" },
          ],
          [
            { workload: "Cold Start", livy_ui_ms: 180, superset_ms: 2400, metabase_ms: 1950 },
            { workload: "100k Agg", livy_ui_ms: 42, superset_ms: 680, metabase_ms: 510 },
            { workload: "1M Filter", livy_ui_ms: 115, superset_ms: 1820, metabase_ms: 1490 },
            { workload: "Join + Sort", livy_ui_ms: 165, superset_ms: 2950, metabase_ms: 2210 },
          ]
        ),
      },
      {
        id: "demo-09-stacked-bar-ram",
        title: "Infrastructure Footprint MB (stacked_bar)",
        description: "Stacked Bar Chart — breaks down total resource overhead into Browser, Server, and Proxy layers.",
        type: "stacked_bar",
        sql: "SELECT * FROM (VALUES ('Livy UI', 140, 0, 15), ('Superset', 180, 1450, 120), ('Metabase', 160, 1200, 95), ('Looker', 210, 1800, 140)) AS t(platform, browser_mb, server_mb, network_mb)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "platform", yFields: ["browser_mb", "server_mb", "network_mb"] },
        layout: { x: 6, y: 7, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "platform", type: "varchar" },
            { name: "browser_mb", type: "integer" },
            { name: "server_mb", type: "integer" },
            { name: "network_mb", type: "integer" },
          ],
          [
            { platform: "Livy UI", browser_mb: 140, server_mb: 0, network_mb: 15 },
            { platform: "Superset", browser_mb: 180, server_mb: 1450, network_mb: 120 },
            { platform: "Metabase", browser_mb: 160, server_mb: 1200, network_mb: 95 },
            { platform: "Looker", browser_mb: 210, server_mb: 1800, network_mb: 140 },
          ]
        ),
      },
      {
        id: "demo-10-hbar-features",
        title: "Feature Completeness Score (horizontal_bar)",
        description: "Horizontal Bar Chart — ranks platforms by composite capability score (out of 100).",
        type: "horizontal_bar",
        sql: "SELECT * FROM (VALUES ('Livy UI', 96), ('Grafana', 84), ('Superset', 81), ('Metabase', 78), ('Redash', 71)) AS t(platform, score)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "platform", yFields: ["score"] },
        layout: { x: 0, y: 12, w: 4, h: 5, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "platform", type: "varchar" },
            { name: "score", type: "integer" },
          ],
          [
            { platform: "Livy UI", score: 96 },
            { platform: "Grafana", score: 84 },
            { platform: "Superset", score: 81 },
            { platform: "Metabase", score: 78 },
            { platform: "Redash", score: 71 },
          ]
        ),
      },
      {
        id: "demo-11-ring-engines",
        title: "Engine Efficiency Share (ring_gauge)",
        description: "Ring Gauge (Multi-Metric) — compares multiple metrics on concentric radial rings.",
        type: "ring_gauge",
        sql: "SELECT * FROM (VALUES ('DuckDB-WASM', 97.4), ('Apache Doris', 92.8), ('Spark Livy', 86.5)) AS t(engine, efficiency)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "engine", yFields: ["efficiency"] },
        layout: { x: 4, y: 12, w: 4, h: 5, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "engine", type: "varchar" },
            { name: "efficiency", type: "double" },
          ],
          [
            { engine: "DuckDB-WASM", efficiency: 97.4 },
            { engine: "Apache Doris", efficiency: 92.8 },
            { engine: "Spark Livy", efficiency: 86.5 },
          ]
        ),
      },
      {
        id: "demo-12-pie-share",
        title: "Workload Distribution by Engine (pie)",
        description: "Donut / Pie Chart — shows proportional share across compute engines.",
        type: "pie",
        sql: "SELECT * FROM (VALUES ('DuckDB-WASM', 62), ('Apache Doris', 24), ('Spark SQL', 14)) AS t(engine, pct)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "engine", yFields: ["pct"] },
        layout: { x: 8, y: 12, w: 4, h: 5, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "engine", type: "varchar" },
            { name: "pct", type: "integer" },
          ],
          [
            { engine: "DuckDB-WASM", pct: 62 },
            { engine: "Apache Doris", pct: 24 },
            { engine: "Spark SQL", pct: 14 },
          ]
        ),
      },
      {
        id: "demo-13-line-concurrency",
        title: "P95 Latency vs Concurrency (line)",
        description: "Line Chart — tracks latency trends across increasing concurrent dashboard users.",
        type: "line",
        sql: "SELECT * FROM (VALUES ('1 User', 38, 410, 360), ('10 Users', 44, 690, 580), ('50 Users', 52, 1340, 1120), ('100 Users', 61, 2450, 1980), ('250 Users', 78, 4120, 3540)) AS t(concurrency, livy_ui_ms, superset_ms, metabase_ms)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "concurrency", yFields: ["livy_ui_ms", "superset_ms", "metabase_ms"] },
        layout: { x: 0, y: 17, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "concurrency", type: "varchar" },
            { name: "livy_ui_ms", type: "integer" },
            { name: "superset_ms", type: "integer" },
            { name: "metabase_ms", type: "integer" },
          ],
          [
            { concurrency: "1 User", livy_ui_ms: 38, superset_ms: 410, metabase_ms: 360 },
            { concurrency: "10 Users", livy_ui_ms: 44, superset_ms: 690, metabase_ms: 580 },
            { concurrency: "50 Users", livy_ui_ms: 52, superset_ms: 1340, metabase_ms: 1120 },
            { concurrency: "100 Users", livy_ui_ms: 61, superset_ms: 2450, metabase_ms: 1980 },
            { concurrency: "250 Users", livy_ui_ms: 78, superset_ms: 4120, metabase_ms: 3540 },
          ]
        ),
      },
      {
        id: "demo-14-area-rows",
        title: "Rows Processed Per Second (area)",
        description: "Area Chart — emphasizes volume and throughput trends over benchmark iterations.",
        type: "area",
        sql: "SELECT * FROM (VALUES ('Run 1', 420, 140), ('Run 2', 890, 260), ('Run 3', 1350, 390), ('Run 4', 1680, 480), ('Run 5', 1850, 520)) AS t(step, livy_k_rows, competitor_k_rows)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "step", yFields: ["livy_k_rows", "competitor_k_rows"] },
        layout: { x: 6, y: 17, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "step", type: "varchar" },
            { name: "livy_k_rows", type: "integer" },
            { name: "competitor_k_rows", type: "integer" },
          ],
          [
            { step: "Run 1", livy_k_rows: 420, competitor_k_rows: 140 },
            { step: "Run 2", livy_k_rows: 890, competitor_k_rows: 260 },
            { step: "Run 3", livy_k_rows: 1350, competitor_k_rows: 390 },
            { step: "Run 4", livy_k_rows: 1680, competitor_k_rows: 480 },
            { step: "Run 5", livy_k_rows: 1850, competitor_k_rows: 520 },
          ]
        ),
      },
      {
        id: "demo-15-radar",
        title: "Multi-Axis Capability Radar (radar)",
        description: "Radar Chart — compares Speed, Zero-Setup, Lineage, AI Copilot, and Visuals across platforms.",
        type: "radar",
        sql: "SELECT * FROM (VALUES ('Speed', 98, 72), ('Zero-Setup', 99, 55), ('AST Lineage', 95, 40), ('AI Copilot', 94, 52), ('28+ Visuals', 96, 80)) AS t(dimension, livy_ui, competitor_avg)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "dimension", yFields: ["livy_ui", "competitor_avg"] },
        layout: { x: 0, y: 22, w: 4, h: 5, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "dimension", type: "varchar" },
            { name: "livy_ui", type: "integer" },
            { name: "competitor_avg", type: "integer" },
          ],
          [
            { dimension: "Speed", livy_ui: 98, competitor_avg: 72 },
            { dimension: "Zero-Setup", livy_ui: 99, competitor_avg: 55 },
            { dimension: "AST Lineage", livy_ui: 95, competitor_avg: 40 },
            { dimension: "AI Copilot", livy_ui: 94, competitor_avg: 52 },
            { dimension: "28+ Visuals", livy_ui: 96, competitor_avg: 80 },
          ]
        ),
      },
      {
        id: "demo-16-funnel",
        title: "Self-Service Analytics Funnel (funnel)",
        description: "Funnel Chart — visualizes stage-by-stage drop-off from Raw File Upload to Published Insight.",
        type: "funnel",
        sql: "SELECT * FROM (VALUES ('1. Open Browser', 1000), ('2. Drop CSV/XLSX', 940), ('3. Auto-Infer Schema', 910), ('4. AI Build Widgets', 870), ('5. Share Dashboard', 820)) AS t(stage, users)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "stage", yFields: ["users"] },
        layout: { x: 4, y: 22, w: 4, h: 5, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "stage", type: "varchar" },
            { name: "users", type: "integer" },
          ],
          [
            { stage: "1. Open Browser", users: 1000 },
            { stage: "2. Drop CSV/XLSX", users: 940 },
            { stage: "3. Auto-Infer Schema", users: 910 },
            { stage: "4. AI Build Widgets", users: 870 },
            { stage: "5. Share Dashboard", users: 820 },
          ]
        ),
      },
      {
        id: "demo-17-treemap",
        title: "Livy UI Suite Footprint (treemap)",
        description: "Treemap — displays proportional area blocks by feature module.",
        type: "treemap",
        sql: "SELECT * FROM (VALUES ('DuckDB-WASM Engine', 35), ('28+ Chart Widgets', 25), ('AST SQL Lineage', 18), ('AI Copilot & Self-Heal', 14), ('SQL Studio & Diff', 8)) AS t(module, weight)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "module", yFields: ["weight"] },
        layout: { x: 8, y: 22, w: 4, h: 5, colSpan: 1, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "module", type: "varchar" },
            { name: "weight", type: "integer" },
          ],
          [
            { module: "DuckDB-WASM Engine", weight: 35 },
            { module: "28+ Chart Widgets", weight: 25 },
            { module: "AST SQL Lineage", weight: 18 },
            { module: "AI Copilot & Self-Heal", weight: 14 },
            { module: "SQL Studio & Diff", weight: 8 },
          ]
        ),
      },
      {
        id: "demo-18-heatmap",
        title: "Latency Matrix: Engine x Complexity (heatmap)",
        description: "Matrix Heatmap — color-codes 2D grid cells (Engine vs Query Type) by execution ms.",
        type: "heatmap",
        sql: "SELECT * FROM (VALUES ('DuckDB-WASM', 'Scan', 18), ('DuckDB-WASM', 'GroupBy', 42), ('DuckDB-WASM', 'Join', 95), ('Apache Doris', 'Scan', 65), ('Apache Doris', 'GroupBy', 110), ('Apache Doris', 'Join', 185), ('Spark Livy', 'Scan', 320), ('Spark Livy', 'GroupBy', 540), ('Spark Livy', 'Join', 890)) AS t(engine, query_type, ms)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "query_type", yField: "engine", valueField: "ms" },
        layout: { x: 0, y: 27, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "engine", type: "varchar" },
            { name: "query_type", type: "varchar" },
            { name: "ms", type: "integer" },
          ],
          [
            { engine: "DuckDB-WASM", query_type: "Scan", ms: 18 },
            { engine: "DuckDB-WASM", query_type: "GroupBy", ms: 42 },
            { engine: "DuckDB-WASM", query_type: "Join", ms: 95 },
            { engine: "Apache Doris", query_type: "Scan", ms: 65 },
            { engine: "Apache Doris", query_type: "GroupBy", ms: 110 },
            { engine: "Apache Doris", query_type: "Join", ms: 185 },
            { engine: "Spark Livy", query_type: "Scan", ms: 320 },
            { engine: "Spark Livy", query_type: "GroupBy", ms: 540 },
            { engine: "Spark Livy", query_type: "Join", ms: 890 },
          ]
        ),
      },
      {
        id: "demo-19-calendar",
        title: "Daily Benchmark Runs (calendar)",
        description: "Calendar Heatmap — plots daily activity intensity across a calendar grid.",
        type: "calendar",
        sql: "SELECT * FROM (VALUES ('2026-12-01', 12), ('2026-12-03', 19), ('2026-12-05', 28), ('2026-12-08', 35), ('2026-12-10', 22), ('2026-12-12', 41), ('2026-12-15', 47), ('2026-12-18', 54)) AS t(run_date, runs)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "run_date", valueField: "runs" },
        layout: { x: 6, y: 27, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "run_date", type: "varchar" },
            { name: "runs", type: "integer" },
          ],
          [
            { run_date: "2026-12-01", runs: 12 },
            { run_date: "2026-12-03", runs: 19 },
            { run_date: "2026-12-05", runs: 28 },
            { run_date: "2026-12-08", runs: 35 },
            { run_date: "2026-12-10", runs: 22 },
            { run_date: "2026-12-12", runs: 41 },
            { run_date: "2026-12-15", runs: 47 },
            { run_date: "2026-12-18", runs: 54 },
          ]
        ),
      },
      {
        id: "demo-20-scatter",
        title: "Payload Size vs Render Time (scatter)",
        description: "Scatter Plot — correlates two numeric axes (row count vs render ms).",
        type: "scatter",
        sql: "SELECT * FROM (VALUES (10, 8), (50, 14), (100, 19), (250, 29), (500, 41), (1000, 62)) AS t(k_rows, render_ms)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "k_rows", yField: "render_ms" },
        layout: { x: 0, y: 32, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "k_rows", type: "integer" },
            { name: "render_ms", type: "integer" },
          ],
          [
            { k_rows: 10, render_ms: 8 },
            { k_rows: 50, render_ms: 14 },
            { k_rows: 100, render_ms: 19 },
            { k_rows: 250, render_ms: 29 },
            { k_rows: 500, render_ms: 41 },
            { k_rows: 1000, render_ms: 62 },
          ]
        ),
      },
      {
        id: "demo-21-bubble",
        title: "Cost vs Speed vs Capability (bubble)",
        description: "Bubble Scatter — encodes a third metric as bubble size alongside X and Y.",
        type: "bubble",
        sql: "SELECT * FROM (VALUES ('Livy UI', 5, 96, 98), ('Grafana', 35, 84, 78), ('Superset', 45, 81, 74), ('Metabase', 55, 78, 70), ('Looker', 90, 82, 68)) AS t(platform, setup_cost, feature_score, speed_score)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "setup_cost", yField: "feature_score", sizeField: "speed_score", labelField: "platform" },
        layout: { x: 6, y: 32, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "platform", type: "varchar" },
            { name: "setup_cost", type: "integer" },
            { name: "feature_score", type: "integer" },
            { name: "speed_score", type: "integer" },
          ],
          [
            { platform: "Livy UI", setup_cost: 5, feature_score: 96, speed_score: 98 },
            { platform: "Grafana", setup_cost: 35, feature_score: 84, speed_score: 78 },
            { platform: "Superset", setup_cost: 45, feature_score: 81, speed_score: 74 },
            { platform: "Metabase", setup_cost: 55, feature_score: 78, speed_score: 70 },
            { platform: "Looker", setup_cost: 90, feature_score: 82, speed_score: 68 },
          ]
        ),
      },
      {
        id: "demo-22-sankey",
        title: "Data-to-Widget Flow (sankey)",
        description: "Sankey Flow — traces weighted flows from Source -> Engine -> Visualization.",
        type: "sankey",
        sql: "SELECT * FROM (VALUES ('CSV / Excel', 'DuckDB-WASM', 55), ('Parquet URL', 'DuckDB-WASM', 25), ('Lakehouse', 'Spark Livy', 20), ('OLAP', 'Apache Doris', 30), ('DuckDB-WASM', 'Charts & Tables', 80), ('Spark Livy', 'Charts & Tables', 20), ('Apache Doris', 'Charts & Tables', 30)) AS t(source, target, value)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "source", yField: "target", valueField: "value" },
        layout: { x: 0, y: 37, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "source", type: "varchar" },
            { name: "target", type: "varchar" },
            { name: "value", type: "integer" },
          ],
          [
            { source: "CSV / Excel", target: "DuckDB-WASM", value: 55 },
            { source: "Parquet URL", target: "DuckDB-WASM", value: 25 },
            { source: "Lakehouse", target: "Spark Livy", value: 20 },
            { source: "OLAP", target: "Apache Doris", value: 30 },
            { source: "DuckDB-WASM", target: "Charts & Tables", value: 80 },
            { source: "Spark Livy", target: "Charts & Tables", value: 20 },
            { source: "Apache Doris", target: "Charts & Tables", value: 30 },
          ]
        ),
      },
      {
        id: "demo-23-graph",
        title: "Livy UI Engine Topology (graph)",
        description: "Network Graph — renders connected nodes and weighted relationships.",
        type: "graph",
        sql: "SELECT * FROM (VALUES ('Livy UI', 'DuckDB-WASM', 10), ('Livy UI', 'Apache Doris', 8), ('Livy UI', 'Spark Livy', 7), ('Livy UI', 'AI Copilot', 9), ('DuckDB-WASM', 'OPFS Storage', 6)) AS t(src, dst, weight)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "src", yField: "dst", valueField: "weight" },
        layout: { x: 6, y: 37, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "src", type: "varchar" },
            { name: "dst", type: "varchar" },
            { name: "weight", type: "integer" },
          ],
          [
            { src: "Livy UI", dst: "DuckDB-WASM", weight: 10 },
            { src: "Livy UI", dst: "Apache Doris", weight: 8 },
            { src: "Livy UI", dst: "Spark Livy", weight: 7 },
            { src: "Livy UI", dst: "AI Copilot", weight: 9 },
            { src: "DuckDB-WASM", dst: "OPFS Storage", weight: 6 },
          ]
        ),
      },
      {
        id: "demo-24-tree",
        title: "Widget Taxonomy (tree)",
        description: "Tree Hierarchy — displays parent -> child hierarchy in an interactive collapsible tree.",
        type: "tree",
        sql: "SELECT * FROM (VALUES ('Widgets', 'KPI & Gauges', 6), ('Widgets', 'Charts', 12), ('Widgets', 'Hierarchy & Flow', 4), ('Widgets', 'Interactive', 4), ('KPI & Gauges', 'KPI / Stat / Clock', 3), ('Charts', 'Bar / Line / Pie / Heatmap', 12)) AS t(parent, child, val)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "parent", yField: "child", valueField: "val" },
        layout: { x: 0, y: 43, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "parent", type: "varchar" },
            { name: "child", type: "varchar" },
            { name: "val", type: "integer" },
          ],
          [
            { parent: "Widgets", child: "KPI & Gauges", val: 6 },
            { parent: "Widgets", child: "Charts", val: 12 },
            { parent: "Widgets", child: "Hierarchy & Flow", val: 4 },
            { parent: "Widgets", child: "Interactive", val: 4 },
            { parent: "KPI & Gauges", child: "KPI / Stat / Clock", val: 3 },
            { parent: "Charts", child: "Bar / Line / Pie / Heatmap", val: 12 },
          ]
        ),
      },
      {
        id: "demo-25-radial-tree",
        title: "Ecosystem Radial Map (radial_tree)",
        description: "Radial Tree — circular hierarchical layout ideal for compact architecture maps.",
        type: "radial_tree",
        sql: "SELECT * FROM (VALUES ('Livy UI', 'Compute', 3), ('Livy UI', 'Visuals', 28), ('Livy UI', 'Governance', 4), ('Compute', 'DuckDB', 1), ('Compute', 'Doris', 1), ('Compute', 'Spark', 1), ('Governance', 'AST Lineage', 1)) AS t(parent, child, val)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "parent", yField: "child", valueField: "val" },
        layout: { x: 6, y: 43, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "parent", type: "varchar" },
            { name: "child", type: "varchar" },
            { name: "val", type: "integer" },
          ],
          [
            { parent: "Livy UI", child: "Compute", val: 3 },
            { parent: "Livy UI", child: "Visuals", val: 28 },
            { parent: "Livy UI", child: "Governance", val: 4 },
            { parent: "Compute", child: "DuckDB", val: 1 },
            { parent: "Compute", child: "Doris", val: 1 },
            { parent: "Compute", child: "Spark", val: 1 },
            { parent: "Governance", child: "AST Lineage", val: 1 },
          ]
        ),
      },
      {
        id: "demo-26-form",
        title: "Interactive Controls Showcase (form)",
        description: "Custom Form — demonstrates Select, Multi-Select, Radio Buttons, Toggle Switch, Range Slider, and Action Button.",
        type: "form",
        sql: "",
        compute: { engine: "auto", hostId: null, database: "" },
        formConfig: {
          mode: "parameters",
          submitLabel: "Apply Demo Params",
          resetLabel: "Reset",
          autoRunDashboard: true,
          columns: "2",
          buttonAlign: "right",
          showReset: true,
          fields: [
            {
              name: "engine",
              label: "Compute Engine",
              inputType: "radio",
              defaultValue: "DuckDB-WASM",
              options: ["DuckDB-WASM", "Apache Doris", "Spark Livy"],
              colSpan: "full",
            },
            {
              name: "competitor",
              label: "Compare Against",
              inputType: "multiselect",
              defaultValue: "Superset",
              options: ["Superset", "Metabase", "Grafana", "Looker"],
            },
            {
              name: "limit",
              label: "Table Page Size",
              inputType: "select",
              defaultValue: "100",
              options: ["15", "25", "50", "100"],
            },
            {
              name: "commit_page",
              label: "GitHub Commit Page (100/pg)",
              inputType: "number",
              defaultValue: "1",
            },
            {
              name: "live_mode",
              label: "Live Benchmark Mode",
              inputType: "toggle",
              defaultValue: "true",
            },
            {
              name: "sample_pct",
              label: "Sample %",
              inputType: "range",
              defaultValue: "100",
              options: ["10", "100", "10"],
            },
          ],
        },
        mapping: {},
        layout: { x: 0, y: 49, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
      },
      {
        id: "demo-27-file-upload",
        title: "Drop CSV / Excel to Query (file_upload)",
        description: "File Upload (DuckDB) — drag and drop any .csv, .xlsx, or .parquet file to load it directly into in-browser DuckDB.",
        type: "file_upload",
        sql: "",
        compute: { engine: "auto", hostId: null, database: "" },
        fileUploadConfig: {
          targetTable: "",
          targetParam: "",
          acceptedExtensions: ".xlsx,.xls,.csv,.tsv,.parquet,.json,.ndjson,.jsonl,.duckdb,.db",
          helperText: "Drop any CSV, Excel, or Parquet file to create a live DuckDB table in-browser.",
          autoRunDashboard: true,
        },
        mapping: {},
        layout: { x: 6, y: 49, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
      },
      {
        id: "demo-28-table",
        title: "Widget & Competitor Benchmark Ledger (table)",
        description: "Data Table — supports title-bar Regex filtering, column sorting, resizing, wrapping, and dashboard limit pagination.",
        type: "table",
        sql: "SELECT * FROM (VALUES ('kpi / stat', 'Headline metrics & thresholds', 'Instant (<10ms)', 'Yes'), ('bar / stacked_bar / horizontal_bar', 'Categorical & grouped comparisons', '42 ms @ 100k', 'Yes'), ('line / area', 'Time-series & concurrency trends', '44 ms', 'Yes'), ('pie / treemap / funnel', 'Composition & pipeline stages', '35 ms', 'Yes'), ('gauge / ring_gauge / grade_gauge / gauge_clock', 'KPI targets & live analog clock', '16 ms', 'Yes'), ('radar / heatmap / calendar', 'Multi-axis & matrix density', '38 ms', 'Yes'), ('scatter / bubble', '2D/3D numeric correlation', '29 ms', 'Yes'), ('graph / sankey / tree / radial_tree', 'Topology, flow & hierarchies', '48 ms', 'Yes'), ('form / file_upload / markdown', 'Interactive controls, DuckDB upload & docs', 'Zero SQL', 'Yes'), ('table', 'Virtualized regex-filterable ledger', '1.8M rows/s', 'Yes')) AS t(widget_type, use_case, livy_ui_benchmark, table_free_demo)",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {},
        layout: { x: 0, y: 55, w: 12, h: 7, colSpan: 4, rowSpan: 2 },
        cachedResult: cached(
          [
            { name: "widget_type", type: "varchar" },
            { name: "use_case", type: "varchar" },
            { name: "livy_ui_benchmark", type: "varchar" },
            { name: "table_free_demo", type: "varchar" },
          ],
          [
            { widget_type: "kpi / stat", use_case: "Headline metrics & thresholds", livy_ui_benchmark: "Instant (<10ms)", table_free_demo: "Yes" },
            { widget_type: "bar / stacked_bar / horizontal_bar", use_case: "Categorical & grouped comparisons", livy_ui_benchmark: "42 ms @ 100k", table_free_demo: "Yes" },
            { widget_type: "line / area", use_case: "Time-series & concurrency trends", livy_ui_benchmark: "44 ms", table_free_demo: "Yes" },
            { widget_type: "pie / treemap / funnel", use_case: "Composition & pipeline stages", livy_ui_benchmark: "35 ms", table_free_demo: "Yes" },
            { widget_type: "gauge / ring_gauge / grade_gauge / gauge_clock", use_case: "KPI targets & live analog clock", livy_ui_benchmark: "16 ms", table_free_demo: "Yes" },
            { widget_type: "radar / heatmap / calendar", use_case: "Multi-axis & matrix density", livy_ui_benchmark: "38 ms", table_free_demo: "Yes" },
            { widget_type: "scatter / bubble", use_case: "2D/3D numeric correlation", livy_ui_benchmark: "29 ms", table_free_demo: "Yes" },
            { widget_type: "graph / sankey / tree / radial_tree", use_case: "Topology, flow & hierarchies", livy_ui_benchmark: "48 ms", table_free_demo: "Yes" },
            { widget_type: "form / file_upload / markdown", use_case: "Interactive controls, DuckDB upload & docs", livy_ui_benchmark: "Zero SQL", table_free_demo: "Yes" },
            { widget_type: "table", use_case: "Virtualized regex-filterable ledger", livy_ui_benchmark: "1.8M rows/s", table_free_demo: "Yes" },
          ]
        ),
      },
      {
        id: "demo-29-github-versions",
        title: "GitHub Repo Stats (ErVijayRaghuwanshi/livy-ui)",
        description: "Live GitHub public API stats (stars, forks, open issues, watchers) via DuckDB read_json_auto without authentication.",
        type: "bar",
        sql: "WITH repo AS (SELECT stargazers_count, forks_count, open_issues_count, watchers_count FROM read_json_auto('https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui')) SELECT 'Stars' AS metric, CAST(stargazers_count AS BIGINT) AS count FROM repo UNION ALL SELECT 'Forks', CAST(forks_count AS BIGINT) FROM repo UNION ALL SELECT 'Open Issues', CAST(open_issues_count AS BIGINT) FROM repo UNION ALL SELECT 'Watchers', CAST(watchers_count AS BIGINT) FROM repo",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "metric", yFields: ["count"] },
        layout: { x: 0, y: 62, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "metric", type: "varchar" },
            { name: "count", type: "bigint" },
          ],
          [
            { metric: "Stars", count: 12 },
            { metric: "Forks", count: 3 },
            { metric: "Open Issues", count: 1 },
            { metric: "Watchers", count: 12 },
          ]
        ),
      },
      {
        id: "demo-30-github-branches",
        title: "GitHub Branches (Live Public API)",
        description: "Live branch breakdown from https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui/branches via DuckDB read_json_auto.",
        type: "pie",
        sql: "SELECT CASE WHEN name LIKE 'feature/%' THEN 'feature/*' WHEN name LIKE 'release/%' THEN 'release/*' WHEN name LIKE 'feat/%' THEN 'feat/*' ELSE 'main / gh-pages' END AS branch_group, COUNT(*) AS count FROM read_json_auto('https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui/branches?per_page=100') GROUP BY branch_group ORDER BY count DESC",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "branch_group", yFields: ["count"] },
        layout: { x: 6, y: 62, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "branch_group", type: "varchar" },
            { name: "count", type: "integer" },
          ],
          [
            { branch_group: "feature/*", count: 15 },
            { branch_group: "release/*", count: 2 },
            { branch_group: "feat/*", count: 1 },
            { branch_group: "main / gh-pages", count: 2 },
          ]
        ),
      },
      {
        id: "demo-31-github-commits",
        title: "Recent GitHub Commits (Live Public API)",
        description: "Live recent commits from ErVijayRaghuwanshi/livy-ui (feat/duckdb-and-geojson-idb) via DuckDB read_json_auto.",
        type: "table",
        sql: "SELECT LEFT(CAST(sha AS VARCHAR), 7) AS commit_hash, LEFT(CAST(commit.author.date AS VARCHAR), 10) AS commit_date, CAST(commit.author.name AS VARCHAR) AS author, SPLIT_PART(CAST(commit.message AS VARCHAR), chr(10), 1) AS commit_message FROM read_json_auto('https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui/commits?sha=feat/duckdb-and-geojson-idb&per_page=100&page={{commit_page}}')",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {},
        layout: { x: 0, y: 67, w: 12, h: 7, colSpan: 4, rowSpan: 2 },
        cachedResult: cached(
          [
            { name: "commit_hash", type: "varchar" },
            { name: "commit_date", type: "varchar" },
            { name: "version", type: "varchar" },
            { name: "commit_message", type: "varchar" },
          ],
          [
            { commit_hash: "d625db6", commit_date: "2026-12-18", version: "v6.0.0+", commit_message: "fix(dashboard): persist welcome state on close and fix copilot file_upload & self-heal loop" },
            { commit_hash: "64535ec", commit_date: "2026-12-18", version: "v6.0.0+", commit_message: "feat(dashboard): calendar picker, AI chat in dashboards, Monaco lineage/editor, and DuckDB dialect support" },
            { commit_hash: "a9ce81d", commit_date: "2026-12-17", version: "v6.0.0+", commit_message: "feat(dashboard): add resizable columns and word wrap toggle to MiniDataTable" },
            { commit_hash: "816fe40", commit_date: "2026-12-17", version: "v6.0.0+", commit_message: "fix(duckdb): support dropping DuckDB tables in SchemaExplorer and preserve OPFS storageMode" },
            { commit_hash: "445a03c", commit_date: "2026-12-17", version: "v6.0.0+", commit_message: "feat(dashboard): add httpfs live API pagination dashboard and fix BigInt JSON serialization" },
            { commit_hash: "8814416", commit_date: "2026-12-16", version: "v6.0.0+", commit_message: "feat(dashboard): add office punch analytics dashboard, form/file-upload/stat/countdown widgets" },
            { commit_hash: "9daa74e", commit_date: "2026-12-16", version: "v6.0.0", commit_message: "feat: v6.0.0 - DuckDB-Wasm compute, categorized FileExplorer, ResultTable charts & IDB GeoJSON" },
            { commit_hash: "074fcbf", commit_date: "2026-12-15", version: "v5.x", commit_message: "feat(dashboard): add satellite map view, 2D grid repositioning, 1:1 calendar tiles, ring gauge polish" },
            { commit_hash: "30fb096", commit_date: "2026-12-14", version: "v5.x", commit_message: "feat(dashboard): add tree/gauge widgets, maximize focus view, and showcase dashboards" },
            { commit_hash: "4dc8004", commit_date: "2026-12-13", version: "v5.0.0", commit_message: "chore(release): release v5.0.0 - Interactive SQL BI Dashboards & Data Lineage" },
          ]
        ),
      },
      {
        id: "demo-32-geo-map",
        title: "Global Benchmark Nodes (geo_map)",
        description: "Geo / Map — plots latitude/longitude coordinates and metric intensity on an interactive world/tile map.",
        type: "geo_map",
        sql: "WITH nodes AS (SELECT 77.59::DOUBLE AS lon, 12.97::DOUBLE AS lat, 4800 AS benchmarks, 'Bengaluru' AS region UNION ALL SELECT 72.87::DOUBLE, 19.07::DOUBLE, 4120, 'Mumbai' UNION ALL SELECT (-122.41)::DOUBLE, 37.77::DOUBLE, 3650, 'San Francisco' UNION ALL SELECT (-74.00)::DOUBLE, 40.71::DOUBLE, 3200, 'New York' UNION ALL SELECT (-0.12)::DOUBLE, 51.50::DOUBLE, 2940, 'London' UNION ALL SELECT 13.40::DOUBLE, 52.52::DOUBLE, 2410, 'Berlin' UNION ALL SELECT 103.82::DOUBLE, 1.35::DOUBLE, 2780, 'Singapore' UNION ALL SELECT 139.69::DOUBLE, 35.68::DOUBLE, 2560, 'Tokyo') SELECT lon, lat, benchmarks, region FROM nodes",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "lon", yField: "lat", valueField: "benchmarks", labelField: "region", mapStyle: "satellite" },
        layout: { x: 0, y: 74, w: 12, h: 6, colSpan: 4, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "lon", type: "double" },
            { name: "lat", type: "double" },
            { name: "benchmarks", type: "integer" },
            { name: "region", type: "varchar" },
          ],
          [
            { lon: 77.59, lat: 12.97, benchmarks: 4800, region: "Bengaluru" },
            { lon: 72.87, lat: 19.07, benchmarks: 4120, region: "Mumbai" },
            { lon: -122.41, lat: 37.77, benchmarks: 3650, region: "San Francisco" },
            { lon: -74.0, lat: 40.71, benchmarks: 3200, region: "New York" },
            { lon: -0.12, lat: 51.5, benchmarks: 2940, region: "London" },
            { lon: 13.4, lat: 52.52, benchmarks: 2410, region: "Berlin" },
            { lon: 103.82, lat: 1.35, benchmarks: 2780, region: "Singapore" },
            { lon: 139.69, lat: 35.68, benchmarks: 2560, region: "Tokyo" },
          ]
        ),
      },
      {
        id: "demo-33-release-tree",
        title: "GitHub Release & Tag Tree (Live Public API)",
        description: "Hierarchical tree of all Livy UI git tags (including v5.x–v6.x) grouped by major version via DuckDB read_json_auto.",
        type: "tree",
        sql: "SELECT 'v' || SPLIT_PART(REPLACE(CAST(name AS VARCHAR), 'v', ''), '.', 1) || '.x' AS major_branch, CAST(name AS VARCHAR) AS release_tag, 1 AS releases FROM read_json_auto('https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui/tags?per_page=30')",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { xField: "major_branch", yField: "release_tag", valueField: "releases" },
        layout: { x: 0, y: 80, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "major_branch", type: "varchar" },
            { name: "release_tag", type: "varchar" },
            { name: "releases", type: "integer" },
          ],
          [
            { major_branch: "v6.x", release_tag: "v6.2.0", releases: 1 },
            { major_branch: "v6.x", release_tag: "v6.1.0", releases: 1 },
            { major_branch: "v6.x", release_tag: "v6.0.0", releases: 1 },
            { major_branch: "v5.x", release_tag: "v5.0.0", releases: 1 },
            { major_branch: "v4.x", release_tag: "v4.0.0", releases: 1 },
            { major_branch: "v3.x", release_tag: "v3.0.0", releases: 1 },
            { major_branch: "v2.x", release_tag: "v2.0.0", releases: 1 },
            { major_branch: "v1.x", release_tag: "v1.4.6", releases: 1 },
          ]
        ),
      },
      {
        id: "demo-34-release-notes",
        title: "GitHub Release Notes (Live Public API)",
        description: "Live release tags, publish dates, and full release notes from ErVijayRaghuwanshi/livy-ui via DuckDB read_json_auto (hover release_notes to inspect).",
        type: "table",
        sql: "SELECT CAST(tag_name AS VARCHAR) AS tag_name, LEFT(CAST(published_at AS VARCHAR), 10) AS published_date, CAST(author.login AS VARCHAR) AS author, CAST(body AS VARCHAR) AS release_notes, CAST(html_url AS VARCHAR) AS release_url FROM read_json_auto('https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui/releases?per_page=30') ORDER BY published_at DESC",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {},
        layout: { x: 6, y: 80, w: 6, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "tag_name", type: "varchar" },
            { name: "published_date", type: "varchar" },
            { name: "author", type: "varchar" },
            { name: "release_notes", type: "varchar" },
            { name: "release_url", type: "varchar" },
          ],
          [
            { tag_name: "v4.0.0", published_date: "2026-11-25", author: "ErVijayRaghuwanshi", release_notes: "Client-side browser vector memory & semantic search", release_url: "https://github.com/ErVijayRaghuwanshi/livy-ui/releases/tag/v4.0.0" },
            { tag_name: "v3.0.0", published_date: "2026-11-07", author: "ErVijayRaghuwanshi", release_notes: "Apache Doris manager & SQL dialect support", release_url: "https://github.com/ErVijayRaghuwanshi/livy-ui/releases/tag/v3.0.0" },
            { tag_name: "v2.0.0", published_date: "2026-09-06", author: "ErVijayRaghuwanshi", release_notes: "AI Copilot, Monaco editor & multi-session workbench", release_url: "https://github.com/ErVijayRaghuwanshi/livy-ui/releases/tag/v2.0.0" },
          ]
        ),
      },
      {
        id: "demo-35-text-marquee",
        title: "Animated Text / Ticker (text_marquee)",
        description: "Offline-ready scrolling ticker supporting static text or live SQL rows, neon/dot-matrix/7-segment styles, and pause on hover.",
        type: "text_marquee",
        sql: "",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {
          text: "LIVY UI v6.2.0 • SQL STUDIO + DECLARATIVE BI DASHBOARDS • SPARK, DORIS & DUCKDB-WASM • 100% OFFLINE PWA",
          animation: "scroll_left",
          fontStyle: "dot_matrix",
          fontSize: 20,
          speedSec: 22,
          color: "#34d399",
          bgColor: "#090d16",
          pauseOnHover: true,
        },
        layout: { x: 0, y: 86, w: 8, h: 3, colSpan: 3, rowSpan: 1 },
      },
      {
        id: "demo-36-digital-display",
        title: "7-Segment LED Clock (digital_display)",
        description: "Inline SVG 7-segment LED readout with dimmed ghost segments — supports live clock, static strings, or SQL values.",
        type: "digital_display",
        sql: "",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {
          displayStyle: "seven_segment",
          mode: "clock",
          digitSize: 34,
          color: "#f59e0b",
          bgColor: "#090d16",
          label: "LIVE UTC / LOCAL",
          showGhostSegments: true,
        },
        layout: { x: 8, y: 86, w: 4, h: 3, colSpan: 1, rowSpan: 1 },
      },
      {
        id: "demo-37-profile-card",
        title: "Project Entity Card (profile_card)",
        description: "Rich entity profile card showcasing avatar, tags, bio, and key counters driven declaratively by SQL.",
        type: "profile_card",
        sql: "SELECT 'Livy UI' AS name, '@ErVijayRaghuwanshi/livy-ui' AS handle, 'v6.2.0' AS badge, 'Browser SQL Studio & declarative BI dashboards for Apache Spark, Apache Doris, and DuckDB-Wasm.' AS bio, '[\"SQL Studio\",\"DuckDB-Wasm\",\"Dashboards\",\"Offline PWA\"]' AS tags, 38 AS widget_types, 6 AS major_releases, 100 AS client_side_pct, 'Apache-2.0 / MIT' AS license, 'React + Vite' AS stack",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {
          titleField: "name",
          subtitleField: "handle",
          badgeField: "badge",
          bioField: "bio",
          tagsField: "tags",
          statsFields: [
            { field: "widget_types", label: "Widgets" },
            { field: "major_releases", label: "Major Ver" },
            { field: "client_side_pct", label: "% Local" },
          ],
          metaFields: [
            { field: "stack", label: "Stack" },
            { field: "license", label: "License" },
          ],
        },
        layout: { x: 0, y: 89, w: 5, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "name", type: "varchar" },
            { name: "handle", type: "varchar" },
            { name: "badge", type: "varchar" },
            { name: "bio", type: "varchar" },
            { name: "tags", type: "varchar" },
            { name: "widget_types", type: "integer" },
            { name: "major_releases", type: "integer" },
            { name: "client_side_pct", type: "integer" },
            { name: "license", type: "varchar" },
            { name: "stack", type: "varchar" },
          ],
          [
            {
              name: "Livy UI",
              handle: "@ErVijayRaghuwanshi/livy-ui",
              badge: "v6.2.0",
              bio: "Browser SQL Studio & declarative BI dashboards for Apache Spark, Apache Doris, and DuckDB-Wasm.",
              tags: '["SQL Studio","DuckDB-Wasm","Dashboards","Offline PWA"]',
              widget_types: 38,
              major_releases: 6,
              client_side_pct: 100,
              license: "Open Source",
              stack: "React + Vite",
            },
          ]
        ),
      },
      {
        id: "demo-38-timeline",
        title: "Milestone Timeline (timeline)",
        description: "Chronological event feed showcasing Livy UI's evolution from v1.x through v6.2.0.",
        type: "timeline",
        sql: "SELECT '2026-12-21' AS ts, 'v6.2.0 — Home Launcher & Text Widgets' AS title, 'Workspace Home, 67% smaller initial bundle, unified sidebars, dynamic params, text_marquee & 7-segment display.' AS description, 'ok' AS status, 'release' AS actor UNION ALL SELECT '2026-12-16', 'v6.0.0 — DuckDB-Wasm Compute', 'In-browser DuckDB-Wasm engine, OPFS persistence & IDB GeoJSON maps.', 'info', 'release' UNION ALL SELECT '2026-12-13', 'v5.0.0 — Declarative BI Dashboards', 'Interactive .dashboard.json engine, cross-filtering & SQL data lineage.', 'info', 'release' UNION ALL SELECT '2026-11-25', 'v4.0.0 — Vector Memory', 'Client-side browser vector memory & semantic search.', 'info', 'release' UNION ALL SELECT '2026-11-07', 'v3.0.0 — Apache Doris Support', 'Doris manager, HTTP query API & dialect autocomplete.', 'info', 'release'",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {
          timeField: "ts",
          titleField: "title",
          descriptionField: "description",
          statusField: "status",
          actorField: "actor",
        },
        layout: { x: 5, y: 89, w: 7, h: 6, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "ts", type: "varchar" },
            { name: "title", type: "varchar" },
            { name: "description", type: "varchar" },
            { name: "status", type: "varchar" },
            { name: "actor", type: "varchar" },
          ],
          [
            { ts: "2026-12-21", title: "v6.2.0 — Home Launcher & Text Widgets", description: "Workspace Home, 67% smaller initial bundle, unified sidebars, dynamic params, text_marquee & 7-segment display.", status: "ok", actor: "release" },
            { ts: "2026-12-16", title: "v6.0.0 — DuckDB-Wasm Compute", description: "In-browser DuckDB-Wasm engine, OPFS persistence & IDB GeoJSON maps.", status: "info", actor: "release" },
            { ts: "2026-12-13", title: "v5.0.0 — Declarative BI Dashboards", description: "Interactive .dashboard.json engine, cross-filtering & SQL data lineage.", status: "info", actor: "release" },
            { ts: "2026-11-25", title: "v4.0.0 — Vector Memory", description: "Client-side browser vector memory & semantic search.", status: "info", actor: "release" },
            { ts: "2026-11-07", title: "v3.0.0 — Apache Doris Support", description: "Doris manager, HTTP query API & dialect autocomplete.", status: "info", actor: "release" },
          ]
        ),
      },
      {
        id: "demo-39-json-inspector",
        title: "Declarative Schema Inspector (json_inspector)",
        description: "Collapsible, searchable JSON tree viewer for inspecting nested structs and REST API payloads.",
        type: "json_inspector",
        sql: "SELECT '{\"version\":\"6.2.0\",\"modes\":[\"home\",\"sql\",\"dashboards\"],\"engines\":[\"spark\",\"doris\",\"duckdb\"],\"features\":{\"dynamicParams\":true,\"pagination\":[\"cursor\",\"page\",\"offset\"],\"offlinePwa\":true}}' AS payload",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: { jsonField: "payload" },
        layout: { x: 0, y: 95, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [{ name: "payload", type: "varchar" }],
          [
            {
              payload: '{"version":"6.2.0","modes":["home","sql","dashboards"],"engines":["spark","doris","duckdb"],"features":{"dynamicParams":true,"pagination":["cursor","page","offset"],"offlinePwa":true}}',
            },
          ]
        ),
      },
      {
        id: "demo-40-media-gallery",
        title: "Offline Media Gallery (media_gallery)",
        description: "Visual card grid supporting images, thumbnails, badges, and external links — shown here with zero-network inline SVG data URIs.",
        type: "media_gallery",
        sql: "SELECT 'data:image/svg+xml;utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 180%22%3E%3Crect width=%22320%22 height=%22180%22 fill=%22%230f172a%22/%3E%3Ctext x=%22160%22 y=%2298%22 font-family=%22monospace%22 font-size=%2224%22 fill=%22%2360a5fa%22 text-anchor=%22middle%22%3ESQL STUDIO%3C/text%3E%3C/svg%3E' AS image_url, 'SQL Studio' AS title, 'Spark, Doris & DuckDB' AS subtitle, 'IDE' AS badge, 'https://github.com/ErVijayRaghuwanshi/livy-ui' AS link UNION ALL SELECT 'data:image/svg+xml;utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 180%22%3E%3Crect width=%22320%22 height=%22180%22 fill=%22%23111827%22/%3E%3Ctext x=%22160%22 y=%2298%22 font-family=%22monospace%22 font-size=%2222%22 fill=%22%2334d399%22 text-anchor=%22middle%22%3EDASHBOARDS%3C/text%3E%3C/svg%3E', 'BI Dashboards', 'Declarative .dashboard.json', 'BI', 'https://github.com/ErVijayRaghuwanshi/livy-ui'",
        compute: { engine: "duckdb", hostId: null, database: "" },
        mapping: {
          imageField: "image_url",
          titleField: "title",
          subtitleField: "subtitle",
          badgeField: "badge",
          linkField: "link",
        },
        layout: { x: 6, y: 95, w: 6, h: 5, colSpan: 2, rowSpan: 1 },
        cachedResult: cached(
          [
            { name: "image_url", type: "varchar" },
            { name: "title", type: "varchar" },
            { name: "subtitle", type: "varchar" },
            { name: "badge", type: "varchar" },
            { name: "link", type: "varchar" },
          ],
          [
            {
              image_url: "data:image/svg+xml;utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 180%22%3E%3Crect width=%22320%22 height=%22180%22 fill=%22%230f172a%22/%3E%3Ctext x=%22160%22 y=%2298%22 font-family=%22monospace%22 font-size=%2224%22 fill=%22%2360a5fa%22 text-anchor=%22middle%22%3ESQL STUDIO%3C/text%3E%3C/svg%3E",
              title: "SQL Studio",
              subtitle: "Spark, Doris & DuckDB",
              badge: "IDE",
              link: "https://github.com/ErVijayRaghuwanshi/livy-ui",
            },
            {
              image_url: "data:image/svg+xml;utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 180%22%3E%3Crect width=%22320%22 height=%22180%22 fill=%22%23111827%22/%3E%3Ctext x=%22160%22 y=%2298%22 font-family=%22monospace%22 font-size=%2222%22 fill=%22%2334d399%22 text-anchor=%22middle%22%3EDASHBOARDS%3C/text%3E%3C/svg%3E",
              title: "BI Dashboards",
              subtitle: "Declarative .dashboard.json",
              badge: "BI",
              link: "https://github.com/ErVijayRaghuwanshi/livy-ui",
            },
          ]
        ),
      },
    ],
  };
}

export function serializeBenchmarkDemoDashboard() {
  return serializeDashboardContent(createBenchmarkDemoDashboard());
}
