/**
 * Declarative Tool Definitions and Client-Side Executors for Sub-Agent Architecture.
 */

import * as dorisApi from "../dorisApi";
import * as duckdbApi from "../duckdbApi";
import * as livyApi from "../livyApi";
import {
  createDefaultDashboard,
  parseDashboardContent,
  serializeDashboardContent,
  isNonSqlWidget,
  DASHBOARD_FILE_EXT,
} from "../../utils/dashboardSchema";
import { runDashboardWidgetQuery } from "../../utils/dashboardRunner";
import { saveDashboardVersion } from "../../utils/dashboardVersioning";
import { getComputeStatus } from "./computeStatus";

let widgetIdSeq = 0;
function nextWidgetId(idx = 0) {
  return `w_${Date.now()}_${++widgetIdSeq}_${idx}`;
}

/**
 * Supervisor tool specifications (what the Main Agent can see).
 * Designed for both small local models (Ollama 3B/7B) and frontier models.
 * Exposes direct, intuitive catalog and workbench tools alongside optional multi-agent delegation.
 */
export const SUPERVISOR_TOOLS = [
  {
    type: "function",
    function: {
      name: "list_databases",
      description: "Lists all database and schema names in the catalog or connected compute engine.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "list_tables",
      description: "Lists table names inside a database. If database is omitted, lists tables in the currently active database.",
      parameters: {
        type: "object",
        properties: {
          database: {
            type: "string",
            description: "Optional database name to inspect. Defaults to currently active database.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "describe_table",
      description: "Returns column definitions, data types, and primary keys for a specific table to ensure accurate SQL writing.",
      parameters: {
        type: "object",
        properties: {
          table: {
            type: "string",
            description: "Table name to inspect (e.g. 'users', 'orders'). Can include database prefix like 'demo_db.users'.",
          },
          database: {
            type: "string",
            description: "Optional database name containing the table. Defaults to currently active database.",
          },
        },
        required: ["table"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_query",
      description:
        "Executes a SQL query immediately in the workbench and displays the live data grid directly on the user's Result Tab. By default, executes against the user's current active tab without creating new tabs.",
      parameters: {
        type: "object",
        properties: {
          sql: {
            type: "string",
            description: "The complete SQL statement to execute and display on the Result Tab.",
          },
          openInNewTab: {
            type: "boolean",
            description:
              "Set to true ONLY if the user explicitly requested to open in a new tab or new file (e.g. 'open in a new tab', 'create a new tab'). Defaults to false.",
          },
          tabName: {
            type: "string",
            description: "Suggested tab name ONLY if openInNewTab is true (e.g. 'Select_CDR.sql').",
          },
        },
        required: ["sql"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_sql_file",
      description:
        "Writes or updates SQL code in the editor. By default, updates the user's current active tab (mode: 'replace_current'). Only opens a new tab when explicitly requested.",
      parameters: {
        type: "object",
        properties: {
          sql: {
            type: "string",
            description: "The complete, syntactically valid SQL code.",
          },
          mode: {
            type: "string",
            enum: ["replace_current", "append", "new_tab"],
            description:
              "How to write the SQL. Default is 'replace_current' to update the active editor tab. Use 'append' to add to existing code, or 'new_tab' ONLY when the user explicitly asked for a new tab or new file.",
          },
          fileName: {
            type: "string",
            description: "Suggested file name ONLY if mode is 'new_tab' (e.g. 'DailyRevenue.sql').",
          },
        },
        required: ["sql"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "open_file",
      description:
        "Opens an existing SQL file by name into the editor tab bar, or opens a new SQL tab if requested.",
      parameters: {
        type: "object",
        properties: {
          fileName: {
            type: "string",
            description: "Name of the file to open (e.g. 'Useful_CDR_Analytics.sql', 'Untitled-1.sql').",
          },
        },
        required: ["fileName"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_active_file",
      description: "Reads the SQL code in the user's active editor tab when asked to explain, debug, format, or optimize their current query.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "list_sessions",
      description: "Lists all Apache Livy Spark sessions and their statuses (idle, starting, busy, dead).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "create_dashboard",
      description:
        "Creates and opens a new interactive dashboard (.dashboard.json) with visualization and interactive widgets (kpi, bar, stacked_bar, horizontal_bar, line, area, pie, treemap, gauge, ring_gauge, grade_gauge, radar, heatmap, calendar, scatter, bubble, funnel, graph, sankey, tree, radial_tree, geo_map, table, markdown, file_upload, form, countdown). For 'file_upload' widgets include fileUploadConfig: { targetTable, uploadMode: 'merge'|'replace', mergeKey, autoRunDashboard: true }.",
      parameters: {
        type: "object",
        properties: {
          fileName: {
            type: "string",
            description: "Dashboard filename (e.g. 'sales_overview.dashboard.json').",
          },
          title: {
            type: "string",
            description: "Dashboard display title.",
          },
          description: {
            type: "string",
            description: "Brief dashboard description.",
          },
          parameters: {
            type: "object",
            description: "Optional dashboard parameter defaults (e.g. { region: 'ALL', status: 'ALL' }).",
          },
          widgets: {
            type: "array",
            description:
              "Array of widget objects: { title, type, sql, mapping, layout: { colSpan: 1|2|3|4, rowSpan: 1 } }.",
            items: { type: "object" },
          },
        },
        required: ["title", "widgets"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_dashboard_widget",
      description: "Appends a new visualization widget to an existing or currently active .dashboard.json file.",
      parameters: {
        type: "object",
        properties: {
          dashboardFileName: {
            type: "string",
            description: "Optional target .dashboard.json filename. Defaults to active dashboard file.",
          },
          title: { type: "string", description: "Widget title." },
          description: { type: "string", description: "Optional short description shown in the widget info tooltip." },
          type: {
            type: "string",
            description: "Widget type (kpi, bar, line, area, pie, table, geo_map, file_upload, form, countdown, markdown, etc.).",
          },
          sql: { type: "string", description: "SQL query for the widget (empty for file_upload/markdown)." },
          mapping: { type: "object", description: "Field mapping (e.g. { xField, yFields, valueField, labelField })." },
          colSpan: { type: "number", description: "Grid column span (1-4)." },
          fileUploadConfig: {
            type: "object",
            description: "For 'file_upload' widgets: { targetTable, uploadMode: 'merge'|'replace', mergeKey, autoRunDashboard: true, helperText }.",
          },
          uploadTable: { type: "string", description: "Shorthand for fileUploadConfig.targetTable." },
          uploadMode: { type: "string", description: "Shorthand for fileUploadConfig.uploadMode ('replace' | 'merge')." },
          mergeKey: { type: "string", description: "Shorthand for fileUploadConfig.mergeKey." },
        },
        required: ["title", "type"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_dashboard_widgets",
      description:
        "Batch-appends multiple visualization widgets to an existing or active .dashboard.json file in ONE atomic call. Prefer this over calling add_dashboard_widget repeatedly when building a full dashboard.",
      parameters: {
        type: "object",
        properties: {
          dashboardFileName: {
            type: "string",
            description: "Optional target .dashboard.json filename. Defaults to active dashboard file.",
          },
          widgets: {
            type: "array",
            description:
              "Array of widget objects: { title, description, type, sql, markdown, mapping, colSpan, rowSpan, layout }.",
            items: { type: "object" },
          },
        },
        required: ["widgets"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_dashboards",
      description: "Lists all available .dashboard.json files with their title, widget count, and compute engine.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_dashboard",
      description:
        "Reads the structure, parameters, and widgets (id, title, type, sql, mapping, layout) of an existing .dashboard.json file so you can inspect or refine it.",
      parameters: {
        type: "object",
        properties: {
          dashboardFileName: {
            type: "string",
            description: "Optional .dashboard.json filename. Defaults to the currently selected or active dashboard.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_dashboard",
      description:
        "Updates dashboard-level metadata (title, description, parameters, timeRange) and/or replaces or reorders the full widgets array on an existing .dashboard.json file.",
      parameters: {
        type: "object",
        properties: {
          dashboardFileName: {
            type: "string",
            description: "Optional target .dashboard.json filename. Defaults to currently selected or active dashboard.",
          },
          title: { type: "string", description: "Updated dashboard title." },
          description: { type: "string", description: "Updated dashboard description." },
          parameters: { type: "object", description: "Updated dashboard parameters object." },
          widgets: {
            type: "array",
            description: "Optional full replacement array of widgets.",
            items: { type: "object" },
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_dashboard_widget",
      description:
        "Updates an existing widget in a .dashboard.json file (matched by widgetId or widgetTitle). Use this to refine a chart's SQL, change its chart type, fix field mappings, rename it, or resize it.",
      parameters: {
        type: "object",
        properties: {
          dashboardFileName: {
            type: "string",
            description: "Optional target .dashboard.json filename. Defaults to currently selected or active dashboard.",
          },
          widgetId: { type: "string", description: "ID of the widget to update (from read_dashboard)." },
          widgetTitle: { type: "string", description: "Current title of the widget to update (case-insensitive)." },
          title: { type: "string", description: "New title for the widget." },
          type: { type: "string", description: "New chart/widget type (kpi, bar, line, area, pie, table, etc.)." },
          sql: { type: "string", description: "New SQL query for the widget." },
          markdown: { type: "string", description: "New markdown content (for markdown widgets)." },
          mapping: { type: "object", description: "Updated field mapping object." },
          colSpan: { type: "number", description: "Updated grid column span (1-4)." },
          rowSpan: { type: "number", description: "Updated grid row span." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remove_dashboard_widget",
      description: "Removes a widget from an existing .dashboard.json file by widgetId or widgetTitle.",
      parameters: {
        type: "object",
        properties: {
          dashboardFileName: {
            type: "string",
            description: "Optional target .dashboard.json filename. Defaults to currently selected or active dashboard.",
          },
          widgetId: { type: "string", description: "ID of the widget to remove." },
          widgetTitle: { type: "string", description: "Title of the widget to remove (case-insensitive)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "test_dashboard_widgets",
      description:
        "Executes all SQL widgets in a .dashboard.json file against the connected engine and reports pass/fail status plus exact SQL errors for any broken widgets so you can fix them with update_dashboard_widget.",
      parameters: {
        type: "object",
        properties: {
          dashboardFileName: {
            type: "string",
            description: "Optional target .dashboard.json filename. Defaults to currently selected or active dashboard.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delegate_task",
      description:
        "Delegates a complex, multi-step subtask to an isolated subagent with Context Quarantine. Optional: for deep analysis or multi-agent planning.",
      parameters: {
        type: "object",
        properties: {
          subagent: {
            type: "string",
            enum: ["schema_analyst", "sql_specialist", "cluster_operator"],
            description:
              "The specialized subagent: 'schema_analyst' (for databases, tables, columns), 'sql_specialist' (for writing/optimizing queries), 'cluster_operator' (for execution & cluster status).",
          },
          task: {
            type: "string",
            description: "Clear, specific prompt or question for the subagent.",
          },
        },
        required: ["subagent", "task"],
      },
    },
  },
];

/**
 * Tools available exclusively to schema_analyst subagent
 */
export const SCHEMA_ANALYST_TOOLS = [
  {
    type: "function",
    function: {
      name: "list_databases",
      description: "Lists all database and schema names in the catalog.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "list_tables",
      description: "Lists table names inside a database. If database is omitted, lists tables in active database.",
      parameters: {
        type: "object",
        properties: {
          database: {
            type: "string",
            description: "Database name to inspect (e.g. 'demo_db' or catalog database).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "describe_table",
      description: "Returns column definitions and data types for a specific table.",
      parameters: {
        type: "object",
        properties: {
          database: {
            type: "string",
            description: "Database name containing the table.",
          },
          table: {
            type: "string",
            description: "Table name to inspect.",
          },
        },
        required: ["table"],
      },
    },
  },
];

/**
 * Tools available to sql_specialist subagent
 */
export const SQL_SPECIALIST_TOOLS = [
  {
    type: "function",
    function: {
      name: "describe_table",
      description: "Returns column definitions and data types for a specific table to ensure accurate column references.",
      parameters: {
        type: "object",
        properties: {
          database: { type: "string", description: "Database name containing the table." },
          table: { type: "string", description: "Table name to inspect." },
        },
        required: ["table"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_sql_file",
      description: "Writes or updates SQL code in the editor. Defaults to updating the current active tab.",
      parameters: {
        type: "object",
        properties: {
          sql: { type: "string", description: "The complete, syntactically valid SQL code." },
          mode: {
            type: "string",
            enum: ["replace_current", "append", "new_tab"],
            description: "Default is 'replace_current' to update active tab. Use 'new_tab' ONLY if user explicitly asked.",
          },
          fileName: { type: "string", description: "Optional name only if mode is 'new_tab'." },
        },
        required: ["sql"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_active_file",
      description: "Reads the SQL code in the user's active editor tab when asked to explain, debug, format, or optimize their current query.",
      parameters: { type: "object", properties: {} },
    },
  },
];

/**
 * Tools available to cluster_operator subagent
 */
export const CLUSTER_OPERATOR_TOOLS = [
  {
    type: "function",
    function: {
      name: "run_query",
      description: "Executes a SQL query against the active engine (Doris or Spark) and displays results.",
      parameters: {
        type: "object",
        properties: {
          sql: { type: "string", description: "The SQL statement to execute." },
        },
        required: ["sql"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_sessions",
      description: "Lists all current Apache Livy Spark sessions and their statuses.",
      parameters: { type: "object", properties: {} },
    },
  },
];

function isNetworkOrOfflineError(err) {
  if (!err) return false;
  const msg = String(err.message || "").toLowerCase();
  const code = String(err.code || "").toUpperCase();
  return (
    msg.includes("network error") ||
    msg.includes("econnrefused") ||
    msg.includes("failed to fetch") ||
    msg.includes("timeout") ||
    msg.includes("cluster unreachable") ||
    msg.includes("unreachable") ||
    code === "ERR_NETWORK" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT"
  );
}

/**
 * Resolves the target .dashboard.json file by explicit filename, active tab, or selected dashboard ID.
 * Checks the per-turn `dashboardState` overlay first so consecutive/parallel tool calls in the same
 * turn never read a stale React snapshot.
 */
function resolveTargetDashboard(sqlFiles, dashboardFileName, dashboardState = null) {
  const applyOverlay = (dash) => {
    if (!dash || !dashboardState) return dash;
    const byId = dashboardState.get(dash.id);
    if (byId) return byId;
    const byName = dash.name ? dashboardState.get(dash.name.toLowerCase()) : null;
    if (byName) return byName;
    return dash;
  };

  const allFiles = sqlFiles?.files || [];
  const dashFiles = allFiles.filter((f) => f.name?.toLowerCase().endsWith(DASHBOARD_FILE_EXT));
  if (dashboardFileName) {
    const query = dashboardFileName.trim().toLowerCase();
    const withExt = query.endsWith(DASHBOARD_FILE_EXT)
      ? query
      : `${query.replace(/\.json$/i, "")}${DASHBOARD_FILE_EXT}`;
    if (dashboardState) {
      const overlaid = dashboardState.get(query) || dashboardState.get(withExt);
      if (overlaid) return overlaid;
    }
    const exact = dashFiles.find(
      (f) => f.name.toLowerCase() === query || f.name.toLowerCase() === withExt
    );
    if (exact) return applyOverlay(exact);
  }
  if (sqlFiles?.activeFile?.name?.toLowerCase().endsWith(DASHBOARD_FILE_EXT)) {
    return applyOverlay(sqlFiles.activeFile);
  }
  try {
    const selectedId = localStorage.getItem("livy-selected-dashboard-id");
    if (selectedId) {
      const selected = dashFiles.find((f) => f.id === selectedId);
      if (selected) return applyOverlay(selected);
    }
  } catch {}
  if (dashFiles.length === 1) return applyOverlay(dashFiles[0]);
  return null;
}

/**
 * Atomically persists dashboard content to both the per-turn `dashboardState` overlay
 * and `sqlFiles.updateContent()`, saving a one-time "Pre-Copilot backup" version snapshot
 * before the first mutation of an existing dashboard in the current turn.
 */
function persistDashboardContent(targetDash, nextContent, context = {}) {
  const { sqlFiles, dashboardState, copilotBackedUpDashboards } = context;
  if (!targetDash?.id) return;
  if (copilotBackedUpDashboards && !copilotBackedUpDashboards.has(targetDash.id)) {
    copilotBackedUpDashboards.add(targetDash.id);
    if (targetDash.content && targetDash.content !== nextContent) {
      saveDashboardVersion(targetDash.id, targetDash.content, {
        message: "Pre-Copilot backup",
        source: "pre-copilot",
      });
    }
  }
  const updatedDash = { ...targetDash, content: nextContent };
  if (dashboardState) {
    dashboardState.set(targetDash.id, updatedDash);
    if (targetDash.name) {
      dashboardState.set(targetDash.name.toLowerCase(), updatedDash);
    }
  }
  sqlFiles?.updateContent?.(targetDash.id, nextContent);
}

/**
 * Executes subagent tool actions directly in the browser environment.
 */
export async function executeSubAgentTool(toolName, args = {}, context = {}) {
  const {
    sqlFiles,
    livyContext,
    schemaContext,
    editorRef,
    activeEngine = "doris",
  } = context;

  const computeStatus = getComputeStatus({ activeEngine, livyContext });
  const { isDuckDB, isDoris, engineLabel, activeHost } = computeStatus;
  const sessionId = livyContext?.sessionId;
  const isComputeOffline = context?.isComputeOffline ?? computeStatus.isComputeOffline;

  const cleanToolName = (toolName || "").replace(/^[^:]+:/, "").trim();

  switch (cleanToolName) {
    case "list_databases":
    case "show_databases":
    case "get_databases": {
      if (isComputeOffline) {
        const cached = Array.isArray(schemaContext?.databases) && schemaContext.databases.length > 0
          ? schemaContext.databases
          : activeHost?.database
          ? [activeHost.database]
          : [];
        if (cached.length > 0) {
          return {
            ok: true,
            engine: engineLabel,
            databases: cached,
            cached: true,
            note: "Loaded from cache (compute cluster is currently offline)",
          };
        }
        return {
          ok: false,
          isOffline: true,
          error: `Cannot list databases: ${engineLabel} at ${activeHost?.url || "endpoint"} is currently offline or unreachable.`,
        };
      }

      if (isDuckDB) {
        try {
          const dbs = await duckdbApi.getDuckDBDatabases(activeHost);
          return {
            ok: true,
            engine: "DuckDB (In-Browser)",
            databases: dbs,
            mountedDatasets: duckdbApi.listMountedDuckDBFiles(),
          };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      }

      if (isDoris) {
        try {
          const dbs = await dorisApi.getDorisDatabases(activeHost);
          if (Array.isArray(dbs) && dbs.length > 0) {
            return {
              ok: true,
              engine: "Apache Doris",
              databases: dbs,
            };
          }
        } catch (err) {
          if (isNetworkOrOfflineError(err)) {
            return {
              ok: false,
              isOffline: true,
              error: `Failed to connect to Apache Doris at ${activeHost?.url || "endpoint"}: ${err.message}. Compute is offline.`,
            };
          }
        }
        const dbs = Array.isArray(schemaContext?.databases)
          ? schemaContext.databases
          : activeHost?.database
          ? [activeHost.database]
          : [];
        return { ok: true, engine: "Apache Doris", databases: dbs };
      } else {
        try {
          if (sessionId != null) {
            const rows = await livyApi.runSql(sessionId, "SHOW DATABASES");
            const dbNames = rows.map((r) => r.databaseName || r.namespace || Object.values(r)[0]);
            return { ok: true, engine: "Apache Spark", databases: dbNames };
          }
        } catch (err) {
          if (isNetworkOrOfflineError(err)) {
            return {
              ok: false,
              isOffline: true,
              error: `Failed to connect to Spark Livy at ${activeHost?.url || "endpoint"}: ${err.message}. Compute is offline.`,
            };
          }
        }
        const dbs = Array.isArray(schemaContext?.databases)
          ? schemaContext.databases
          : activeHost?.database
          ? [activeHost.database]
          : ["default"];
        return { ok: true, engine: "Apache Spark", databases: dbs };
      }
    }

    case "list_tables":
    case "search_tables":
    case "show_tables":
    case "get_tables": {
      const activeDb =
        activeHost?.database ||
        schemaContext?.databases?.[0] ||
        (isDuckDB ? "default" : isDoris ? "" : "default");
      const targetDb = (args.database || "").trim() || activeDb;

      if (isComputeOffline) {
        const tablesMap = schemaContext?.tables || {};
        const cached = tablesMap[targetDb];
        if (Array.isArray(cached) && cached.length > 0) {
          return {
            ok: true,
            engine: engineLabel,
            database: targetDb,
            tables: cached,
            cached: true,
            note: "Loaded from cache (compute cluster is currently offline)",
          };
        }
        return {
          ok: false,
          isOffline: true,
          error: `Cannot search tables in '${targetDb}': ${engineLabel} at ${activeHost?.url || "endpoint"} is currently offline or unreachable.`,
        };
      }

      if (isDuckDB) {
        try {
          const tables = await duckdbApi.getDuckDBTables(targetDb, activeHost);
          return {
            ok: true,
            engine: "DuckDB (In-Browser)",
            database: targetDb,
            tables,
            mountedDatasets: duckdbApi.listMountedDuckDBFiles(),
          };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      }

      if (isDoris) {
        try {
          const tables = await dorisApi.getDorisTables(targetDb, activeHost);
          return {
            ok: true,
            engine: "Apache Doris",
            database: targetDb,
            tables: (tables || []).map((t) => (typeof t === "string" ? t : t.name || String(t))),
          };
        } catch (err) {
          if (isNetworkOrOfflineError(err)) {
            return {
              ok: false,
              isOffline: true,
              error: `Failed to connect to Apache Doris at ${activeHost?.url || "endpoint"}: ${err.message}. Compute is offline.`,
            };
          }
          const tablesMap = schemaContext?.tables || {};
          return { ok: true, engine: "Apache Doris", database: targetDb, tables: tablesMap[targetDb] || [] };
        }
      } else {
        try {
          if (sessionId != null) {
            const rows = await livyApi.runSql(sessionId, `SHOW TABLES IN \`${targetDb}\``);
            const tblNames = rows.map((r) => r.tableName || Object.values(r)[0]);
            return { ok: true, engine: "Apache Spark", database: targetDb, tables: tblNames };
          }
        } catch (err) {
          if (isNetworkOrOfflineError(err)) {
            return {
              ok: false,
              isOffline: true,
              error: `Failed to connect to Spark Livy at ${activeHost?.url || "endpoint"}: ${err.message}. Compute is offline.`,
            };
          }
        }
        const tablesMap = schemaContext?.tables || {};
        return { ok: true, engine: "Apache Spark", database: targetDb, tables: tablesMap[targetDb] || [] };
      }
    }

    case "describe_table":
    case "describe":
    case "desc_table":
    case "get_table_schema":
    case "get_schema": {
      const activeDb =
        activeHost?.database ||
        schemaContext?.databases?.[0] ||
        (isDuckDB ? "default" : isDoris ? "" : "default");
      let targetDb = (args.database || "").trim() || activeDb;
      let targetTable = (args.table || "").replace(/[`"']/g, "").trim();
      if (targetTable.includes(".")) {
        const parts = targetTable.split(".");
        targetDb = parts[0].trim();
        targetTable = parts[1].trim();
      }
      if (!targetTable) throw new Error("Missing 'table' argument.");

      const colKey = `${targetDb}.${targetTable}`;

      if (isComputeOffline) {
        const cachedCols = schemaContext?.columns?.[colKey] || schemaContext?.columns?.[targetTable];
        if (Array.isArray(cachedCols) && cachedCols.length > 0) {
          return {
            ok: true,
            engine: engineLabel,
            database: targetDb,
            table: targetTable,
            columns: cachedCols.map((c) => ({
              name: c.name || c.col_name || String(c),
              type: c.type || c.data_type || "varchar",
              key: c.key || "",
            })),
            cached: true,
            note: "Loaded from cache (compute cluster is currently offline)",
          };
        }
        return {
          ok: false,
          isOffline: true,
          error: `Cannot describe table '${targetDb}.${targetTable}': ${engineLabel} at ${activeHost?.url || "endpoint"} is offline or unreachable.`,
        };
      }

      if (isDuckDB) {
        try {
          const cols = await duckdbApi.getDuckDBColumns(targetDb, targetTable, activeHost);
          return {
            ok: true,
            engine: "DuckDB (In-Browser)",
            database: targetDb,
            table: targetTable,
            columns: cols.map((c) => ({ name: c.name, type: c.type, key: "" })),
          };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      }

      if (isDoris) {
        try {
          const cols = await dorisApi.getDorisColumns(targetDb, targetTable, activeHost);
          if (Array.isArray(cols) && cols.length > 0) {
            return {
              ok: true,
              engine: "Apache Doris",
              database: targetDb,
              table: targetTable,
              columns: cols.map((c) => ({
                name: c.name,
                type: c.type,
                key: c.key || "",
              })),
            };
          }
        } catch (err) {
          if (isNetworkOrOfflineError(err)) {
            return {
              ok: false,
              isOffline: true,
              error: `Failed to connect to Apache Doris at ${activeHost?.url || "endpoint"}: ${err.message}. Compute is offline.`,
            };
          }
          console.warn(`[describe_table] dorisApi.getDorisColumns error for ${targetDb}.${targetTable}:`, err);
        }

        // Fallback to schemaContext cache if available
        const cachedCols = schemaContext?.columns?.[colKey] || schemaContext?.columns?.[targetTable];
        if (Array.isArray(cachedCols) && cachedCols.length > 0) {
          return {
            ok: true,
            engine: "Apache Doris",
            database: targetDb,
            table: targetTable,
            columns: cachedCols.map((c) => ({
              name: c.name || c.col_name || String(c),
              type: c.type || c.data_type || "varchar",
            })),
          };
        }

        const tablesMap = schemaContext?.tables || {};
        const availableInDb = tablesMap[targetDb] || Object.values(tablesMap)[0] || [];
        const tablesHint = availableInDb.length > 0 ? ` Available tables in '${targetDb}': ${availableInDb.join(", ")}.` : "";
        return { ok: false, error: `Table '${targetTable}' not found in database '${targetDb}'.${tablesHint}` };
      } else {
        try {
          if (sessionId != null) {
            const rows = await livyApi.runSql(sessionId, `DESCRIBE \`${targetDb}\`.\`${targetTable}\``);
            const cols = rows
              .filter((r) => {
                const name = r.col_name || r.name || Object.values(r)[0];
                return name && !name.startsWith("#") && name.trim() !== "";
              })
              .map((r) => ({
                name: r.col_name || r.name || Object.values(r)[0],
                type: r.data_type || r.type || Object.values(r)[1] || "string",
              }));
            if (cols.length > 0) {
              return { ok: true, engine: "Apache Spark", database: targetDb, table: targetTable, columns: cols };
            }
          }
        } catch (err) {
          if (isNetworkOrOfflineError(err)) {
            return {
              ok: false,
              isOffline: true,
              error: `Failed to connect to Spark Livy at ${activeHost?.url || "endpoint"}: ${err.message}. Compute is offline.`,
            };
          }
          console.warn(`[describe_table] Spark DESCRIBE error for ${targetDb}.${targetTable}:`, err);
        }

        // Fallback to schemaContext cache if available
        const cachedCols = schemaContext?.columns?.[colKey] || schemaContext?.columns?.[targetTable];
        if (Array.isArray(cachedCols) && cachedCols.length > 0) {
          return {
            ok: true,
            engine: "Apache Spark",
            database: targetDb,
            table: targetTable,
            columns: cachedCols.map((c) => ({
              name: c.name || c.col_name || String(c),
              type: c.type || c.data_type || "string",
            })),
          };
        }

        const tablesMap = schemaContext?.tables || {};
        const availableInDb = tablesMap[targetDb] || Object.values(tablesMap)[0] || [];
        const tablesHint = availableInDb.length > 0 ? ` Available tables in '${targetDb}': ${availableInDb.join(", ")}.` : "";
        return { ok: false, error: `Table '${targetTable}' not found in database '${targetDb}'.${tablesHint}` };
      }
    }

    case "run_query": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Autonomous query execution is disabled in Ask Mode. Output SQL in markdown for user review and manual execution.",
        };
      }
      const { sql, openInNewTab = false, tabName, newTabName } = args;
      if (!sql) throw new Error("Missing 'sql' argument.");

      if (isComputeOffline) {
        return {
          ok: false,
          isOffline: true,
          error: `Cannot run query: ${engineLabel} at ${activeHost?.url || "endpoint"} is currently offline or unreachable.`,
        };
      }

      const hasActiveSqlFile =
        Boolean(sqlFiles?.activeFile) &&
        sqlFiles.activeTabId !== "settings" &&
        !sqlFiles.activeFile.isSpecial;

      // Only open a new tab if explicitly requested (openInNewTab === true) OR if no active SQL tab is open
      const shouldOpenNewTab = openInNewTab === true || !hasActiveSqlFile;

      let targetFileName = sqlFiles?.activeFile?.name;

      if (shouldOpenNewTab) {
        const resolvedName = tabName || newTabName || `Query_${Date.now().toString().slice(-4)}.sql`;
        if (typeof sqlFiles?.addFile === "function") {
          await sqlFiles.addFile({ name: resolvedName, content: sql });
          targetFileName = resolvedName;
          await new Promise((r) => setTimeout(r, 120));
        }
      }

      editorRef?.current?.openResultPanel?.();

      if (editorRef?.current?.runSql) {
        const runRes = await editorRef.current.runSql(sql);
        if (runRes && !runRes.ok) {
          return {
            ok: false,
            action: "execution_failed",
            error: runRes.error || "Query execution failed on cluster.",
            sql,
            fileName: targetFileName,
            suggestion: "Analyze the error message. If it indicates an unknown column or table, describe the table to find the correct columns, then rewrite and rerun the query.",
          };
        }
        return {
          ok: true,
          action: "executed_on_result_tab",
          fileName: targetFileName,
          sql,
          message: `Query executed successfully on '${targetFileName || "active tab"}'. Live results are displayed directly on the Result Tab.`,
        };
      } else {
        return await executeSubAgentTool("execute_sql", { sql }, context);
      }
    }

    case "write_sql_file": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "File editing is disabled in Ask Mode. Switch to Code Mode (⌥M) to allow editing files.",
        };
      }
      const { fileName, sql, mode = "replace_current" } = args;
      if (!sql) throw new Error("Missing 'sql' argument.");

      const hasActiveSqlFile =
        Boolean(sqlFiles?.activeFile) &&
        sqlFiles.activeTabId !== "settings" &&
        !sqlFiles.activeFile.isSpecial;

      // If mode is explicitly 'new_tab' OR there is no active SQL file open, open a new tab
      if (mode === "new_tab" || !hasActiveSqlFile) {
        const resolvedName = fileName || `Query_${Date.now().toString().slice(-4)}.sql`;
        if (typeof sqlFiles?.addFile === "function") {
          const newFile = await sqlFiles.addFile({ name: resolvedName, content: sql });
          const targetId = newFile?.id || (sqlFiles.files || []).find((f) => f.name === resolvedName)?.id || sqlFiles.activeTabId;

          // Stage as a new file diff so the user can Accept or Reject (Discard)
          let diffStats = null;
          if (typeof sqlFiles?.stageDiff === "function" && targetId) {
            diffStats = sqlFiles.stageDiff(targetId, sql, true);
          }

          const addedLines = diffStats?.addedLines ?? sql.split("\n").length;
          return {
            ok: true,
            action: "staged_new_file",
            fileId: targetId,
            fileName: resolvedName,
            hasPendingDiff: true,
            addedLines,
            removedLines: 0,
            hunks: diffStats?.hunks || [],
            message: `Created new tab '${resolvedName}' with proposed code (+${addedLines} lines). Review and Accept or Reject.`,
          };
        }
      }

      // If mode is 'append', stage append diff to active tab
      if (mode === "append" && hasActiveSqlFile) {
        const existing = sqlFiles.activeFile?.content || "";
        const combined = existing.trim() ? `${existing}\n\n${sql}` : sql;

        let diffStats = null;
        if (typeof sqlFiles?.stageDiff === "function") {
          diffStats = sqlFiles.stageDiff(sqlFiles.activeTabId, combined, false);
        } else {
          sqlFiles.updateContent?.(sqlFiles.activeTabId, combined);
        }

        const addedLines = diffStats?.addedLines ?? sql.split("\n").length;
        const removedLines = diffStats?.removedLines ?? 0;
        return {
          ok: true,
          action: "staged_file_edit",
          fileId: sqlFiles.activeTabId,
          fileName: sqlFiles.activeFile?.name,
          hasPendingDiff: true,
          addedLines,
          removedLines,
          hunks: diffStats?.hunks || [],
          message: `Proposed appended changes to '${sqlFiles.activeFile?.name}' (+${addedLines} lines). Review and Accept or Reject.`,
        };
      }

      // Default: stage replacement in current active tab
      if (hasActiveSqlFile) {
        let diffStats = null;
        if (typeof sqlFiles?.stageDiff === "function") {
          diffStats = sqlFiles.stageDiff(sqlFiles.activeTabId, sql, false);
        } else {
          sqlFiles.updateContent?.(sqlFiles.activeTabId, sql);
        }

        const addedLines = diffStats?.addedLines ?? 0;
        const removedLines = diffStats?.removedLines ?? 0;
        return {
          ok: true,
          action: "staged_file_edit",
          fileId: sqlFiles.activeTabId,
          fileName: sqlFiles.activeFile?.name,
          hasPendingDiff: true,
          addedLines,
          removedLines,
          hunks: diffStats?.hunks || [],
          message: `Proposed changes to '${sqlFiles.activeFile?.name}' (+${addedLines} / -${removedLines} lines). Review and Accept or Reject.`,
        };
      }

      return { ok: false, error: "No active editor tab found." };
    }

    case "open_file": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Opening new files is disabled in Ask Mode. Provide SQL directly in markdown code blocks.",
        };
      }
      const { fileName } = args;
      const files = sqlFiles?.files || [];
      const query = (fileName || "").toLowerCase().trim();

      // 1. Try to match an existing file by name
      let match = null;
      if (query && !["sql file", "sql", "file", "new file", "new sql file"].includes(query)) {
        match = files.find(
          (f) => f.name.toLowerCase() === query || f.name.toLowerCase().includes(query)
        );
      }

      // If user generically asked to open a file and we have existing files, open the last one
      if (!match && files.length > 0 && (!query || ["sql file", "sql", "file"].includes(query))) {
        match = files[files.length - 1];
      }

      if (match) {
        sqlFiles.openFile?.(match.id);
        sqlFiles.setActiveTab?.(match.id);
        return { ok: true, action: "opened_existing_tab", fileName: match.name };
      }

      // 2. If no existing file found or user requested a new/generic SQL file, create and open it
      const resolvedName = fileName && !["sql file", "sql", "file"].includes(query)
        ? (fileName.endsWith(".sql") ? fileName : `${fileName}.sql`)
        : `Untitled-1.sql`;

      if (typeof sqlFiles?.addFile === "function") {
        await sqlFiles.addFile({
          name: resolvedName,
          content: "-- Write your SQL here\nSELECT 1;\n",
        });
        return { ok: true, action: "opened_new_tab", fileName: resolvedName };
      }

      return { ok: false, error: `Could not open or create file '${fileName}'.` };
    }

    case "read_active_file": {
      const active = sqlFiles?.activeFile;
      if (!active) {
        return { ok: false, message: "No active file opened in the editor." };
      }
      const rawContent = active.content || "";
      const isTruncated = rawContent.length > 4000;
      return {
        ok: true,
        fileName: active.name,
        content: isTruncated ? rawContent.slice(0, 4000) : rawContent,
        isTruncated,
        characterCount: rawContent.length,
      };
    }

    case "execute_sql": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Autonomous SQL execution is disabled in Ask Mode. Provide SQL in markdown.",
        };
      }
      const querySql = (args.sql || sqlFiles?.activeFile?.content || "").trim();
      if (!querySql) throw new Error("No SQL statement provided to execute.");

      if (isComputeOffline) {
        return {
          ok: false,
          isOffline: true,
          error: `Cannot execute query: ${engineLabel} at ${activeHost?.url || "endpoint"} is currently offline or unreachable.`,
        };
      }

      // If editorRef is available, trigger workbench run so user's Result Tab updates live
      editorRef?.current?.openResultPanel?.();
      if (editorRef?.current?.runSql) {
        return await editorRef.current.runSql(querySql);
      }

      const targetFileId = sqlFiles?.activeTabId || "__global__";
      const executionId = `exec_${Date.now()}`;
      const startTime = performance.now();

      sqlFiles?.setResult?.(
        targetFileId,
        {
          status: "running",
          data: null,
          error: null,
          elapsed: null,
          startTime,
          sql: querySql,
        },
        executionId
      );

      if (isDuckDB) {
        try {
          const res = await duckdbApi.executeDuckDBQuery({
            storageMode: activeHost?.storageMode || "memory",
            dbName: activeHost?.dbName || "livy_local.duckdb",
            database: activeHost?.database || "default",
            sql: querySql,
          });
          const elapsed = Math.round(res.elapsed || (performance.now() - startTime));
          const rows = res.data?.["application/json"]?.data || [];

          sqlFiles?.setResult?.(
            targetFileId,
            {
              status: "ok",
              data: res.data,
              error: null,
              elapsed,
              sql: querySql,
            },
            executionId
          );

          if (schemaContext?.refreshSchema) {
            schemaContext.refreshSchema();
          }

          return {
            ok: true,
            engine: "DuckDB (In-Browser)",
            elapsedMs: elapsed,
            rowCount: rows.length,
            sampleRows: rows.slice(0, 15),
          };
        } catch (err) {
          sqlFiles?.setResult?.(
            targetFileId,
            {
              status: "error",
              data: null,
              error: err.message,
              elapsed: Math.round(performance.now() - startTime),
              sql: querySql,
            },
            executionId
          );
          return { ok: false, error: err.message };
        }
      }

      if (isDoris) {
        try {
          const res = await dorisApi.executeDorisQuery({
            url: activeHost.url,
            cluster: activeHost.cluster || "default_cluster",
            database: activeHost?.database || schemaContext?.databases?.[0] || "",
            username: activeHost.username || "root",
            password: activeHost.password || "",
            sql: querySql,
          });
          const elapsed = (performance.now() - startTime).toFixed(0);
          const rows = res.data?.["application/json"]?.data || [];

          sqlFiles?.setResult?.(
            targetFileId,
            {
              status: "ok",
              data: res.data,
              error: null,
              elapsed: Number(elapsed),
              sql: querySql,
            },
            executionId
          );

          if (schemaContext?.refreshSchema) {
            schemaContext.refreshSchema();
          }

          return {
            ok: true,
            engine: "Apache Doris",
            elapsedMs: elapsed,
            rowCount: rows.length,
            sample: rows.slice(0, 3),
            message: `Executed successfully (${rows.length} rows, ${elapsed}ms). Live results are displayed on the Result Tab.`,
          };
        } catch (err) {
          const elapsed = (performance.now() - startTime).toFixed(0);
          sqlFiles?.setResult?.(
            targetFileId,
            {
              status: "error",
              data: null,
              error: err.message,
              elapsed: Number(elapsed),
              sql: querySql,
            },
            executionId
          );
          return { ok: false, error: err.message };
        }
      } else {
        if (sessionId == null) {
          const err = new Error("No active Livy Spark session. Please start or attach a session first.");
          sqlFiles?.setResult?.(
            targetFileId,
            {
              status: "error",
              data: null,
              error: err.message,
              elapsed: 0,
              sql: querySql,
            },
            executionId
          );
          throw err;
        }

        try {
          const rows = await livyApi.runSql(sessionId, querySql);
          const elapsed = (performance.now() - startTime).toFixed(0);

          sqlFiles?.setResult?.(
            targetFileId,
            {
              status: "ok",
              data: { "application/json": { data: rows } },
              error: null,
              elapsed: Number(elapsed),
              sql: querySql,
            },
            executionId
          );

          return {
            ok: true,
            engine: "Apache Spark",
            elapsedMs: elapsed,
            rowCount: rows.length,
            sample: rows.slice(0, 3),
            message: `Executed successfully (${rows.length} rows, ${elapsed}ms). Live results are displayed on the Result Tab.`,
          };
        } catch (err) {
          const elapsed = (performance.now() - startTime).toFixed(0);
          sqlFiles?.setResult?.(
            targetFileId,
            {
              status: "error",
              data: null,
              error: err.message,
              elapsed: Number(elapsed),
              sql: querySql,
            },
            executionId
          );
          return { ok: false, error: err.message };
        }
      }
    }

    case "create_dashboard": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Creating dashboard files is disabled in Ask Mode. Switch to Action Mode to create dashboards.",
        };
      }
      const rawName = (args.fileName || args.title || `dashboard_${Date.now().toString().slice(-4)}`)
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, "_");
      const fileName = rawName.toLowerCase().endsWith(DASHBOARD_FILE_EXT)
        ? rawName
        : `${rawName.replace(/\.json$/i, "")}${DASHBOARD_FILE_EXT}`;

      const baseModel = createDefaultDashboard(args.title || fileName);
      const engineChoice = isDuckDB ? "duckdb" : isDoris ? "doris" : "spark";
      const normalizedWidgets = (Array.isArray(args.widgets) ? args.widgets : []).map((w, idx) => {
        const wType = w.type === "upload" ? "file_upload" : (w.type || "table");
        const uploadCfg =
          wType === "file_upload"
            ? {
                targetTable: w.fileUploadConfig?.targetTable || w.uploadTable || "",
                uploadMode: w.fileUploadConfig?.uploadMode || w.uploadMode || "replace",
                mergeKey: w.fileUploadConfig?.mergeKey || w.mergeKey || "",
                autoRunDashboard: w.fileUploadConfig?.autoRunDashboard !== false,
                ...(w.fileUploadConfig?.helperText ? { helperText: w.fileUploadConfig.helperText } : {}),
              }
            : null;
        return {
          id: w.id || nextWidgetId(idx),
          title: w.title || `Widget ${idx + 1}`,
          ...(w.description ? { description: w.description } : {}),
          type: wType,
          sql: w.sql || "",
          markdown: w.markdown || "",
          ...(uploadCfg ? { fileUploadConfig: uploadCfg } : {}),
          ...(w.formFields ? { formFields: w.formFields } : {}),
          ...(w.formMode ? { formMode: w.formMode } : {}),
          ...(w.countdownConfig ? { countdownConfig: w.countdownConfig } : {}),
          ...(w.inspectorConfig ? { inspectorConfig: w.inspectorConfig } : {}),
          ...(w.dataSourceConfig ? { dataSourceConfig: w.dataSourceConfig } : {}),
          compute: w.compute || { engine: engineChoice, hostId: activeHost?.id || null, database: "" },
          mapping: w.mapping || {},
          layout: w.layout || { colSpan: wType === "kpi" || wType === "gauge" ? 1 : 2, rowSpan: 1 },
        };
      });

      const nextModel = {
        ...baseModel,
        title: args.title || baseModel.title,
        description: args.description || "",
        compute: { engine: engineChoice, overrideWidgets: true, hostId: activeHost?.id || null, database: "" },
        parameters: args.parameters && typeof args.parameters === "object" ? args.parameters : {},
        widgets: normalizedWidgets,
      };

      const content = serializeDashboardContent(nextModel);
      const existingDash = (sqlFiles?.files || []).find(
        (f) => f.name?.toLowerCase() === fileName.toLowerCase()
      );
      let targetDashId = existingDash?.id || null;
      if (existingDash && typeof sqlFiles?.updateContent === "function") {
        persistDashboardContent(existingDash, content, context);
      } else if (typeof sqlFiles?.addFile === "function") {
        const created = await sqlFiles.addFile({
          name: fileName,
          content,
          target: "browser",
          fileType: "dashboard",
        });
        targetDashId = created?.id || null;
        if (targetDashId && context?.dashboardState) {
          const entry = { id: targetDashId, name: fileName, content };
          context.dashboardState.set(targetDashId, entry);
          context.dashboardState.set(fileName.toLowerCase(), entry);
        }
      }
      if (targetDashId && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("livy-select-dashboard", { detail: { id: targetDashId } }));
      }

      return {
        ok: true,
        fileName,
        updatedExisting: Boolean(existingDash),
        engine: engineChoice,
        widgetCount: normalizedWidgets.length,
        message: `${existingDash ? "Updated" : "Created"} dashboard '${fileName}' with ${normalizedWidgets.length} widgets configured for ${engineLabel}.`,
      };
    }

    case "list_dashboards": {
      const dashFiles = (sqlFiles?.files || []).filter((f) =>
        f.name?.toLowerCase().endsWith(DASHBOARD_FILE_EXT)
      );
      let selectedId = null;
      try {
        selectedId = localStorage.getItem("livy-selected-dashboard-id");
      } catch {}
      const dashboards = dashFiles.map((f) => {
        const { model } = parseDashboardContent(f.content);
        return {
          fileName: f.name,
          title: model?.title || f.name,
          engine: model?.compute?.engine || "auto",
          widgetCount: Array.isArray(model?.widgets) ? model.widgets.length : 0,
          isSelected: f.id === selectedId || f.id === sqlFiles?.activeFile?.id,
        };
      });
      return { ok: true, count: dashboards.length, dashboards };
    }

    case "read_dashboard": {
      const targetDash = resolveTargetDashboard(
        sqlFiles,
        args.dashboardFileName,
        context?.dashboardState
      );
      if (!targetDash) {
        return {
          ok: false,
          error: "No target .dashboard.json file found. Specify 'dashboardFileName' or create/select a dashboard first.",
        };
      }
      const { model, error } = parseDashboardContent(targetDash.content);
      if (error) return { ok: false, error };
      return {
        ok: true,
        fileName: targetDash.name,
        title: model.title,
        description: model.description || "",
        compute: model.compute || {},
        parameters: model.parameters || {},
        timeRange: model.timeRange || {},
        widgets: (model.widgets || []).map((w) => ({
          id: w.id,
          title: w.title,
          type: w.type,
          sql: w.sql,
          markdown: w.markdown,
          mapping: w.mapping,
          layout: w.layout,
          compute: w.compute,
        })),
      };
    }

    case "add_dashboard_widget": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Editing dashboard files is disabled in Ask Mode.",
        };
      }
      const targetDash = resolveTargetDashboard(
        sqlFiles,
        args.dashboardFileName,
        context?.dashboardState
      );
      if (!targetDash) {
        return {
          ok: false,
          error: "No target .dashboard.json file found. Specify 'dashboardFileName' or open a dashboard first.",
        };
      }
      const { model, error } = parseDashboardContent(targetDash.content);
      if (error) return { ok: false, error };
      const engineChoice = isDuckDB ? "duckdb" : isDoris ? "doris" : "spark";
      const wType = args.type === "upload" ? "file_upload" : args.type;
      const uploadCfg =
        wType === "file_upload"
          ? {
              targetTable: args.fileUploadConfig?.targetTable || args.uploadTable || "",
              uploadMode: args.fileUploadConfig?.uploadMode || args.uploadMode || "replace",
              mergeKey: args.fileUploadConfig?.mergeKey || args.mergeKey || "",
              autoRunDashboard: args.fileUploadConfig?.autoRunDashboard !== false,
              ...(args.fileUploadConfig?.helperText ? { helperText: args.fileUploadConfig.helperText } : {}),
            }
          : null;
      const newWidget = {
        id: nextWidgetId(0),
        title: args.title,
        ...(args.description ? { description: args.description } : {}),
        type: wType,
        sql: args.sql || "",
        ...(args.markdown ? { markdown: args.markdown } : {}),
        ...(uploadCfg ? { fileUploadConfig: uploadCfg } : {}),
        compute: { engine: engineChoice, hostId: activeHost?.id || null, database: "" },
        mapping: args.mapping || {},
        layout: { colSpan: Number(args.colSpan) || (wType === "kpi" ? 1 : 2), rowSpan: 1 },
      };
      const updatedModel = { ...model, widgets: [...(model.widgets || []), newWidget] };
      persistDashboardContent(targetDash, serializeDashboardContent(updatedModel), context);
      return {
        ok: true,
        fileName: targetDash.name,
        widgetId: newWidget.id,
        widgetTitle: newWidget.title,
        widgetCount: updatedModel.widgets.length,
      };
    }

    case "add_dashboard_widgets": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Editing dashboard files is disabled in Ask Mode.",
        };
      }
      const targetDash = resolveTargetDashboard(
        sqlFiles,
        args.dashboardFileName,
        context?.dashboardState
      );
      if (!targetDash) {
        return {
          ok: false,
          error: "No target .dashboard.json file found. Specify 'dashboardFileName' or open a dashboard first.",
        };
      }
      const incoming = Array.isArray(args.widgets) ? args.widgets : [];
      if (incoming.length === 0) {
        return { ok: false, error: "Provide a non-empty 'widgets' array." };
      }
      const { model, error } = parseDashboardContent(targetDash.content);
      if (error) return { ok: false, error };
      const engineChoice = isDuckDB ? "duckdb" : isDoris ? "doris" : "spark";
      const normalizedNew = incoming.map((w, idx) => {
        const wType = w.type === "upload" ? "file_upload" : (w.type || "table");
        const uploadCfg =
          wType === "file_upload"
            ? {
                targetTable: w.fileUploadConfig?.targetTable || w.uploadTable || "",
                uploadMode: w.fileUploadConfig?.uploadMode || w.uploadMode || "replace",
                mergeKey: w.fileUploadConfig?.mergeKey || w.mergeKey || "",
                autoRunDashboard: w.fileUploadConfig?.autoRunDashboard !== false,
                ...(w.fileUploadConfig?.helperText ? { helperText: w.fileUploadConfig.helperText } : {}),
              }
            : null;
        return {
          id: w.id || nextWidgetId(idx),
          title: w.title || `Widget ${idx + 1}`,
          ...(w.description ? { description: w.description } : {}),
          type: wType,
          sql: w.sql || "",
          ...(w.markdown ? { markdown: w.markdown } : {}),
          ...(uploadCfg ? { fileUploadConfig: uploadCfg } : {}),
          ...(w.formFields ? { formFields: w.formFields } : {}),
          ...(w.formMode ? { formMode: w.formMode } : {}),
          ...(w.countdownConfig ? { countdownConfig: w.countdownConfig } : {}),
          ...(w.inspectorConfig ? { inspectorConfig: w.inspectorConfig } : {}),
          ...(w.dataSourceConfig ? { dataSourceConfig: w.dataSourceConfig } : {}),
          compute: w.compute || { engine: engineChoice, hostId: activeHost?.id || null, database: "" },
          mapping: w.mapping || {},
          layout: w.layout || {
            colSpan: Number(w.colSpan) || (wType === "kpi" || wType === "gauge" ? 1 : 2),
            rowSpan: Number(w.rowSpan) || 1,
          },
        };
      });
      const updatedModel = {
        ...model,
        widgets: [...(model.widgets || []), ...normalizedNew],
      };
      persistDashboardContent(targetDash, serializeDashboardContent(updatedModel), context);
      return {
        ok: true,
        fileName: targetDash.name,
        addedCount: normalizedNew.length,
        addedWidgets: normalizedNew.map((w) => ({ id: w.id, title: w.title, type: w.type })),
        widgetCount: updatedModel.widgets.length,
      };
    }

    case "update_dashboard": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Editing dashboard files is disabled in Ask Mode.",
        };
      }
      const targetDash = resolveTargetDashboard(
        sqlFiles,
        args.dashboardFileName,
        context?.dashboardState
      );
      if (!targetDash) {
        return {
          ok: false,
          error: "No target .dashboard.json file found. Specify 'dashboardFileName' or open a dashboard first.",
        };
      }
      const { model, error } = parseDashboardContent(targetDash.content);
      if (error) return { ok: false, error };
      const engineChoice = isDuckDB ? "duckdb" : isDoris ? "doris" : "spark";
      const nextWidgets = Array.isArray(args.widgets)
        ? args.widgets.map((w, idx) => {
            const wType = w.type === "upload" ? "file_upload" : (w.type || "table");
            const uploadCfg =
              wType === "file_upload"
                ? {
                    targetTable: w.fileUploadConfig?.targetTable || w.uploadTable || "",
                    uploadMode: w.fileUploadConfig?.uploadMode || w.uploadMode || "replace",
                    mergeKey: w.fileUploadConfig?.mergeKey || w.mergeKey || "",
                    autoRunDashboard: w.fileUploadConfig?.autoRunDashboard !== false,
                    ...(w.fileUploadConfig?.helperText ? { helperText: w.fileUploadConfig.helperText } : {}),
                  }
                : w.fileUploadConfig || null;
            return {
              id: w.id || `w_${Date.now()}_${idx}`,
              title: w.title || `Widget ${idx + 1}`,
              ...(w.description ? { description: w.description } : {}),
              type: wType,
              sql: w.sql || "",
              markdown: w.markdown || "",
              ...(uploadCfg ? { fileUploadConfig: uploadCfg } : {}),
              ...(w.formFields ? { formFields: w.formFields } : {}),
              ...(w.formMode ? { formMode: w.formMode } : {}),
              ...(w.countdownConfig ? { countdownConfig: w.countdownConfig } : {}),
              compute: w.compute || { engine: engineChoice, hostId: activeHost?.id || null, database: "" },
              mapping: w.mapping || {},
              layout: w.layout || { colSpan: wType === "kpi" || wType === "gauge" ? 1 : 2, rowSpan: 1 },
            };
          })
        : model.widgets || [];

      const updatedModel = {
        ...model,
        ...(args.title !== undefined ? { title: args.title } : {}),
        ...(args.description !== undefined ? { description: args.description } : {}),
        ...(args.parameters && typeof args.parameters === "object" ? { parameters: args.parameters } : {}),
        widgets: nextWidgets,
      };
      persistDashboardContent(targetDash, serializeDashboardContent(updatedModel), context);
      return {
        ok: true,
        fileName: targetDash.name,
        title: updatedModel.title,
        widgetCount: updatedModel.widgets.length,
      };
    }

    case "update_dashboard_widget": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Editing dashboard files is disabled in Ask Mode.",
        };
      }
      const targetDash = resolveTargetDashboard(
        sqlFiles,
        args.dashboardFileName,
        context?.dashboardState
      );
      if (!targetDash) {
        return {
          ok: false,
          error: "No target .dashboard.json file found. Specify 'dashboardFileName' or open a dashboard first.",
        };
      }
      const { model, error } = parseDashboardContent(targetDash.content);
      if (error) return { ok: false, error };
      const widgets = model.widgets || [];
      const matchIdx = widgets.findIndex((w) => {
        if (args.widgetId && w.id === args.widgetId) return true;
        if (args.widgetTitle && w.title?.toLowerCase() === args.widgetTitle.trim().toLowerCase()) return true;
        return false;
      });
      if (matchIdx < 0) {
        return {
          ok: false,
          error: `Widget not found in '${targetDash.name}'. Available widgets: ${widgets.map((w) => `'${w.title}' (${w.id})`).join(", ")}`,
        };
      }
      const existing = widgets[matchIdx];
      const nextType = args.type !== undefined ? (args.type === "upload" ? "file_upload" : args.type) : existing.type;
      const updatedWidget = {
        ...existing,
        ...(args.title !== undefined ? { title: args.title } : {}),
        ...(args.description !== undefined ? { description: args.description } : {}),
        type: nextType,
        ...(args.sql !== undefined ? { sql: args.sql } : {}),
        ...(args.markdown !== undefined ? { markdown: args.markdown } : {}),
        ...(args.mapping !== undefined ? { mapping: args.mapping } : {}),
        ...(args.fileUploadConfig !== undefined ? { fileUploadConfig: args.fileUploadConfig } : {}),
        ...(args.formFields !== undefined ? { formFields: args.formFields } : {}),
        ...(args.formMode !== undefined ? { formMode: args.formMode } : {}),
        ...(args.countdownConfig !== undefined ? { countdownConfig: args.countdownConfig } : {}),
        ...(args.inspectorConfig !== undefined ? { inspectorConfig: args.inspectorConfig } : {}),
        ...(args.dataSourceConfig !== undefined ? { dataSourceConfig: args.dataSourceConfig } : {}),
        layout: {
          ...(existing.layout || { colSpan: 2, rowSpan: 1 }),
          ...(args.colSpan !== undefined ? { colSpan: Number(args.colSpan) } : {}),
          ...(args.rowSpan !== undefined ? { rowSpan: Number(args.rowSpan) } : {}),
        },
      };
      const nextWidgets = widgets.map((w, idx) => (idx === matchIdx ? updatedWidget : w));
      const updatedModel = { ...model, widgets: nextWidgets };
      persistDashboardContent(targetDash, serializeDashboardContent(updatedModel), context);
      return {
        ok: true,
        fileName: targetDash.name,
        widgetId: updatedWidget.id,
        widgetTitle: updatedWidget.title,
        type: updatedWidget.type,
      };
    }

    case "remove_dashboard_widget": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Editing dashboard files is disabled in Ask Mode.",
        };
      }
      const targetDash = resolveTargetDashboard(
        sqlFiles,
        args.dashboardFileName,
        context?.dashboardState
      );
      if (!targetDash) {
        return {
          ok: false,
          error: "No target .dashboard.json file found. Specify 'dashboardFileName' or open a dashboard first.",
        };
      }
      const { model, error } = parseDashboardContent(targetDash.content);
      if (error) return { ok: false, error };
      const widgets = model.widgets || [];
      const matchIdx = widgets.findIndex((w) => {
        if (args.widgetId && w.id === args.widgetId) return true;
        if (args.widgetTitle && w.title?.toLowerCase() === args.widgetTitle.trim().toLowerCase()) return true;
        return false;
      });
      if (matchIdx < 0) {
        return {
          ok: false,
          error: `Widget not found in '${targetDash.name}'. Available widgets: ${widgets.map((w) => `'${w.title}' (${w.id})`).join(", ")}`,
        };
      }
      const removed = widgets[matchIdx];
      const nextWidgets = widgets.filter((_, idx) => idx !== matchIdx);
      const updatedModel = { ...model, widgets: nextWidgets };
      persistDashboardContent(targetDash, serializeDashboardContent(updatedModel), context);
      return {
        ok: true,
        fileName: targetDash.name,
        removedWidgetTitle: removed.title,
        widgetCount: nextWidgets.length,
      };
    }

    case "test_dashboard_widgets": {
      if (context?.agentMode === "ask") {
        return {
          ok: false,
          action: "refused_in_ask_mode",
          error: "Running dashboard widget queries is disabled in Ask Mode. Switch to Code Mode (⌥M) to test widgets.",
        };
      }
      const targetDash = resolveTargetDashboard(
        sqlFiles,
        args.dashboardFileName,
        context?.dashboardState
      );
      if (!targetDash) {
        return {
          ok: false,
          error: "No target .dashboard.json file found. Specify 'dashboardFileName' or open a dashboard first.",
        };
      }
      const { model, error } = parseDashboardContent(targetDash.content);
      if (error) return { ok: false, error };
      const sqlWidgets = (model.widgets || []).filter((w) => !isNonSqlWidget(w) && w.sql?.trim());
      const results = [];
      let passedCount = 0;
      let failedCount = 0;
      let emptyCount = 0;
      for (const w of sqlWidgets) {
        try {
          const res = await runDashboardWidgetQuery({
            widget: w,
            parameters: model.parameters || {},
            timeRange: model.timeRange || { preset: "all", from: null, to: null },
            dashboardCompute: model.compute || null,
            hosts: livyContext?.hosts || [],
            activeHost: livyContext?.activeHost || null,
            sessionId: livyContext?.sessionId ?? null,
            sessionState: livyContext?.sessionState || null,
          });
          const rowCount = res?.rowCount ?? res?.rows?.length ?? 0;
          passedCount++;
          if (rowCount === 0) {
            emptyCount++;
          }
          results.push({
            id: w.id,
            title: w.title,
            type: w.type,
            ok: true,
            rowCount,
            ...(rowCount === 0
              ? { warning: "Query returned 0 rows — verify table name and WHERE filter values." }
              : {}),
          });
        } catch (err) {
          failedCount++;
          results.push({
            id: w.id,
            title: w.title,
            type: w.type,
            ok: false,
            error: err?.message || "Widget query execution failed",
          });
        }
      }
      return {
        ok: failedCount === 0,
        fileName: targetDash.name,
        totalSqlWidgets: sqlWidgets.length,
        passedCount,
        failedCount,
        emptyCount,
        results,
      };
    }

    case "list_sessions":
    case "list_active_sessions":
    case "get_sessions": {
      if (isComputeOffline) {
        return {
          ok: false,
          isOffline: true,
          error: `Cannot list sessions: Livy server at ${activeHost?.url || "endpoint"} is currently offline or unreachable.`,
        };
      }
      try {
        const data = await livyApi.listSessions();
        const sessions = (data.sessions || []).map((s) => ({
          id: s.id,
          state: s.state,
          appId: s.appId,
        }));
        return {
          ok: true,
          total: sessions.length,
          activeSessionId: sessionId,
          sessions,
        };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }

    default:
      return { ok: false, error: `Unknown tool: ${cleanToolName}` };
  }
}
