import { validateSql } from "../services/sqlValidator.js";
import { extractTableReferences, normalizeTableKey } from "./tableCompute.js";
import { DATA_SOURCE_TYPES } from "./constants.js";

function stripComments(sql = "") {
  return String(sql || "")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
}

/**
 * Extract CTE blocks: WITH cte_a AS (...), cte_b AS (...)
 */
function extractCtes(sql = "") {
  const cleaned = stripComments(sql);
  const ctes = [];
  const withMatch = /\bWITH\s+/i.exec(cleaned);
  if (!withMatch) return ctes;

  let idx = withMatch.index + withMatch[0].length;
  const len = cleaned.length;

  while (idx < len) {
    // Skip whitespace & commas
    while (idx < len && /[\s,]/.test(cleaned[idx])) idx++;
    const nameMatch = /^([`"]?[a-zA-Z_][a-zA-Z0-9_]*[`"]?)\s+AS\s*\(/i.exec(
      cleaned.slice(idx)
    );
    if (!nameMatch) break;

    const cteName = nameMatch[1].replace(/[`"]/g, "").trim();
    const bodyStart = idx + nameMatch[0].length;
    let depth = 1;
    let pos = bodyStart;
    let inSingle = false;
    let inDouble = false;

    while (pos < len && depth > 0) {
      const ch = cleaned[pos];
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
      }
      pos++;
    }

    const cteSql = cleaned.slice(bodyStart, Math.max(bodyStart, pos - 1)).trim();
    ctes.push({ name: cteName, sql: cteSql });
    idx = pos;

    // If next non-whitespace char is not comma, WITH block ended
    while (idx < len && /\s/.test(cleaned[idx])) idx++;
    if (cleaned[idx] !== ",") break;
  }

  return ctes;
}

/**
 * Extract top-level SELECT projection expressions and their aliases.
 */
function extractSelectProjections(sql = "") {
  const cleaned = stripComments(sql);
  // Find the last top-level SELECT ... FROM (outer query)
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let lastTopSelect = -1;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (depth === 0 && /^SELECT\b/i.test(cleaned.slice(i, i + 7))) {
        lastTopSelect = i + 6;
      }
    }
  }

  if (lastTopSelect === -1) return [];

  // Scan until top-level FROM / WHERE / LIMIT / ; / end
  depth = 0;
  inSingle = false;
  inDouble = false;
  let selectEnd = cleaned.length;
  for (let i = lastTopSelect; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (
        depth === 0 &&
        (/^\bFROM\b/i.test(cleaned.slice(i)) ||
          /^\bUNION\b/i.test(cleaned.slice(i)) ||
          ch === ";")
      ) {
        selectEnd = i;
        break;
      }
    }
  }

  const selectClause = cleaned.slice(lastTopSelect, selectEnd).trim();
  if (!selectClause) return [];

  // Split by top-level commas
  const items = [];
  let start = 0;
  depth = 0;
  inSingle = false;
  inDouble = false;
  for (let i = 0; i < selectClause.length; i++) {
    const ch = selectClause[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (ch === "," && depth === 0) {
        items.push(selectClause.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  items.push(selectClause.slice(start).trim());

  return items
    .filter(Boolean)
    .slice(0, 20)
    .map((expr) => {
      const asMatch = /^(.*?)\s+\bAS\s+([`"]?[a-zA-Z_][a-zA-Z0-9_]*[`"]?)$/i.exec(expr);
      if (asMatch) {
        return {
          expression: asMatch[1].trim(),
          alias: asMatch[2].replace(/[`"]/g, "").trim(),
        };
      }
      const simpleCol = expr.split(".").pop().replace(/[`"]/g, "").trim();
      return {
        expression: expr,
        alias: simpleCol || expr,
      };
    });
}

/**
 * Parse a single widget's SQL for syntax validity (via dt-sql-parser),
 * CTEs, source tables, and output column projections.
 */
export function parseWidgetLineage(
  widget,
  defaultDatabase = "",
  defaultEngine = "",
  { skipValidation = false } = {}
) {
  const sql = String(widget?.sql || "").trim();
  if (!sql || widget?.type === "markdown") {
    return {
      widgetId: widget?.id,
      valid: true,
      parseError: null,
      ctes: [],
      sourceTables: [],
      projections: [],
    };
  }

  const rawEngine =
    widget?.compute?.engine && widget.compute.engine !== "auto"
      ? widget.compute.engine
      : defaultEngine && defaultEngine !== "auto"
      ? defaultEngine
      : /::\s*[a-zA-Z_]|READ_JSON_AUTO|READ_PARQUET|READ_CSV|STRFTIME|DATE_TRUNC|FILTER\s*\(\s*WHERE/i.test(sql)
      ? "duckdb"
      : "spark";
  const engine =
    rawEngine === DATA_SOURCE_TYPES.DORIS || rawEngine === "doris"
      ? "doris"
      : rawEngine === "duckdb"
      ? "duckdb"
      : "spark";

  let parseError = null;
  if (!skipValidation) {
    try {
      const res = validateSql(sql, engine);
      const errors = res?.errors || [];
      if (errors.length > 0) {
        parseError = `${errors[0].message} (line ${errors[0].startLine})`;
      }
    } catch (err) {
      parseError = err?.message || "SQL parse error";
    }
  }

  const ctes = extractCtes(sql);
  const cteNames = new Set(ctes.map((c) => c.name.toLowerCase()));
  const dbPrefix = String(widget?.compute?.database || defaultDatabase || "").trim().toLowerCase();

  const normalizeWithDb = (ref) => {
    const norm = normalizeTableKey(ref);
    if (!norm) return null;
    if (cteNames.has(norm)) return null;
    if (!norm.includes(".") && dbPrefix) {
      return `${dbPrefix}.${norm}`;
    }
    return norm;
  };

  const cteDetails = ctes.map((c) => {
    const refs = extractTableReferences(c.sql)
      .map((r) => {
        const norm = normalizeTableKey(r);
        if (cteNames.has(norm)) return { kind: "cte", key: norm };
        const full = normalizeWithDb(norm);
        return full ? { kind: "table", key: full } : null;
      })
      .filter(Boolean);
    return {
      name: c.name,
      key: c.name.toLowerCase(),
      sql: c.sql,
      inputs: refs,
      projections: extractSelectProjections(c.sql),
    };
  });

  // References in the full query (filtering out CTE definitions)
  const rawRefs = extractTableReferences(sql);
  const directInputs = [];
  const seenInputs = new Set();

  for (const raw of rawRefs) {
    const norm = normalizeTableKey(raw);
    if (cteNames.has(norm)) {
      const key = `cte:${norm}`;
      if (!seenInputs.has(key)) {
        seenInputs.add(key);
        directInputs.push({ kind: "cte", key: norm });
      }
    } else {
      const full = normalizeWithDb(norm);
      if (full && !seenInputs.has(`tbl:${full}`)) {
        seenInputs.add(`tbl:${full}`);
        directInputs.push({ kind: "table", key: full });
      }
    }
  }

  const allSourceTables = new Set();
  directInputs.forEach((inp) => {
    if (inp.kind === "table") allSourceTables.add(inp.key);
  });
  cteDetails.forEach((c) => {
    c.inputs.forEach((inp) => {
      if (inp.kind === "table") allSourceTables.add(inp.key);
    });
  });

  return {
    widgetId: widget.id,
    valid: !parseError,
    parseError,
    ctes: cteDetails,
    directInputs,
    sourceTables: Array.from(allSourceTables),
    projections: extractSelectProjections(sql),
  };
}

/**
 * Builds a complete, layered DAG for all widgets in a dashboard.
 * Layers:
 *   col 0: Source Tables
 *   col 1: CTEs / Intermediate Transforms
 *   col 2: Dashboard Widgets
 *
 * @param {object} dashboardModel
 * @param {object} [catalog] - Optional { tablesByDb: { db: [tbl] }, columnsByKey: { "db.tbl": [...] } }
 */
export function buildDashboardLineageGraph(dashboardModel, catalog = {}) {
  const widgets = Array.isArray(dashboardModel?.widgets) ? dashboardModel.widgets : [];
  const tablesByDb = catalog?.tablesByDb || {};
  const columnsByKey = catalog?.columnsByKey || {};
  const skipValidation = Boolean(catalog?.skipValidation);

  // Build quick lookup set of known catalog tables
  const knownTables = new Set();
  Object.entries(tablesByDb).forEach(([db, tblList]) => {
    if (Array.isArray(tblList)) {
      tblList.forEach((t) => knownTables.add(`${String(db).toLowerCase()}.${String(t).toLowerCase()}`));
    }
  });

  const nodesMap = new Map();
  const edges = [];
  const edgeSet = new Set();

  const addEdge = (from, to) => {
    const key = `${from}->${to}`;
    if (!edgeSet.has(key)) {
      edgeSet.add(key);
      edges.push({ from, to });
    }
  };

  widgets.forEach((widget) => {
    if (!widget || widget.type === "markdown") return;
    if (widget.type === "form" && widget.formConfig?.mode !== "sql_action") return;
    if (widget.type === "file_upload") {
      const targetTbl = String(widget.fileUploadConfig?.targetTable || "").trim();
      if (!targetTbl) return;
      const tblKey = targetTbl.toLowerCase();
      const tblNodeId = `table:${tblKey}`;
      if (!nodesMap.has(tblNodeId)) {
        const dashDb = String(widget.compute?.database || dashboardModel?.compute?.database || "").toLowerCase();
        const isKnown =
          (dashDb && knownTables.has(`${dashDb}.${tblKey}`)) ||
          Array.from(knownTables).some((kt) => kt.endsWith(`.${tblKey}`));
        nodesMap.set(tblNodeId, {
          id: tblNodeId,
          layer: 0,
          kind: "table",
          title: targetTbl,
          subtitle: isKnown ? "Catalog Table (Upload Target)" : "Upload Target Table",
          verified: isKnown,
        });
      }
      return;
    }
    const parsed = parseWidgetLineage(
      widget,
      dashboardModel?.compute?.database || "",
      dashboardModel?.compute?.engine || "",
      { skipValidation }
    );
    const widgetNodeId = `widget:${widget.id}`;

    nodesMap.set(widgetNodeId, {
      id: widgetNodeId,
      layer: 2,
      kind: "widget",
      widgetType: widget.type,
      title: widget.title || "Untitled Widget",
      subtitle: `${String(widget.type || "table").toUpperCase()} • ${
        widget.compute?.engine && widget.compute.engine !== "auto"
          ? widget.compute.engine.toUpperCase()
          : "AUTO"
      }`,
      sql: widget.sql || "",
      parseError: parsed.parseError,
      projections: parsed.projections,
      sourceTables: parsed.sourceTables,
    });

    // Register source table nodes
    parsed.sourceTables.forEach((tblKey) => {
      const tblNodeId = `table:${tblKey}`;
      if (!nodesMap.has(tblNodeId)) {
        const verified = knownTables.has(tblKey);
        const cols = columnsByKey[tblKey] || [];
        nodesMap.set(tblNodeId, {
          id: tblNodeId,
          layer: 0,
          kind: "table",
          title: tblKey,
          subtitle: verified ? "Catalog Verified" : "Referenced Table",
          verified,
          sql: `-- Source table: ${tblKey}`,
          projections: cols.map((c) => ({
            expression: c.type || c.dataType || "col",
            alias: c.name || c.col_name || String(c),
          })),
        });
      }
    });

    // Register CTE nodes (scoped per widget to avoid name collisions across widgets)
    const cteIdMap = new Map();
    parsed.ctes.forEach((cte) => {
      const cteNodeId = `cte:${widget.id}:${cte.key}`;
      cteIdMap.set(cte.key, cteNodeId);
      nodesMap.set(cteNodeId, {
        id: cteNodeId,
        layer: 1,
        kind: "cte",
        title: cte.name,
        subtitle: `CTE in "${widget.title || "Widget"}"`,
        sql: cte.sql,
        projections: cte.projections,
      });
    });

    // Wire CTE inputs
    parsed.ctes.forEach((cte) => {
      const cteNodeId = cteIdMap.get(cte.key);
      cte.inputs.forEach((inp) => {
        if (inp.kind === "cte" && cteIdMap.has(inp.key)) {
          addEdge(cteIdMap.get(inp.key), cteNodeId);
        } else if (inp.kind === "table") {
          addEdge(`table:${inp.key}`, cteNodeId);
        }
      });
    });

    // Wire widget direct inputs (prefer CTE if widget references a CTE, else direct table)
    const hasCtes = parsed.ctes.length > 0;
    if (hasCtes) {
      // Connect any CTEs referenced by the outer query (or all widget CTEs as fallback)
      const cteTargets = parsed.directInputs.filter((i) => i.kind === "cte" && cteIdMap.has(i.key));
      if (cteTargets.length > 0) {
        cteTargets.forEach((i) => addEdge(cteIdMap.get(i.key), widgetNodeId));
      } else {
        parsed.ctes.forEach((c) => addEdge(cteIdMap.get(c.key), widgetNodeId));
      }
      // Also connect any non-CTE tables referenced directly by the outer query
      parsed.directInputs
        .filter((i) => i.kind === "table")
        .forEach((i) => addEdge(`table:${i.key}`, widgetNodeId));
    } else {
      parsed.sourceTables.forEach((tblKey) => {
        addEdge(`table:${tblKey}`, widgetNodeId);
      });
    }
  });

  const nodes = Array.from(nodesMap.values());
  return {
    nodes,
    edges,
    stats: {
      tableCount: nodes.filter((n) => n.kind === "table").length,
      cteCount: nodes.filter((n) => n.kind === "cte").length,
      widgetCount: nodes.filter((n) => n.kind === "widget").length,
      edgeCount: edges.length,
    },
  };
}
