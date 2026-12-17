/**
 * PostgreSQL & DuckDB SQL Built-in Functions Catalog
 * Used for Monaco Editor hover documentation & autocomplete when DuckDB / PostgreSQL dialect is active.
 */

export const POSTGRES_FUNCTIONS_DATA = [
  // Date / Time
  {
    name: "STRFTIME",
    usage: "STRFTIME(timestamp, format)",
    description: "Formats a date or timestamp according to the specified format string (DuckDB).",
    category: "Date/Time",
    example: "SELECT STRFTIME(CURRENT_TIMESTAMP, '%Y-%m-%d %H:%M');",
  },
  {
    name: "STRPTIME",
    usage: "STRPTIME(text, format)",
    description: "Parses a string into a TIMESTAMP using the given format string (DuckDB).",
    category: "Date/Time",
    example: "SELECT STRPTIME('18/Dec/2026 09:30 AM', '%d/%b/%Y %I:%M %p');",
  },
  {
    name: "TRY_STRPTIME",
    usage: "TRY_STRPTIME(text, format)",
    description: "Parses a string into a TIMESTAMP using the given format, returning NULL if parsing fails instead of throwing an error (DuckDB).",
    category: "Date/Time",
    example: "SELECT TRY_STRPTIME(\"Created\", '%d/%b/%Y %I:%M %p');",
  },
  {
    name: "DATE_TRUNC",
    usage: "DATE_TRUNC('part', timestamp)",
    description: "Truncates a timestamp or date to the specified precision (e.g., 'hour', 'day', 'week', 'month', 'year').",
    category: "Date/Time",
    example: "SELECT DATE_TRUNC('month', created_ts);",
  },
  {
    name: "DATE_PART",
    usage: "DATE_PART('part', timestamp)",
    description: "Extracts a subfield (year, month, day, hour, epoch, dow, etc.) from a date or timestamp.",
    category: "Date/Time",
    example: "SELECT DATE_PART('epoch', resolved_ts - created_ts);",
  },
  {
    name: "EXTRACT",
    usage: "EXTRACT(field FROM timestamp)",
    description: "Extracts a numeric field (EPOCH, YEAR, MONTH, DAY, HOUR, MINUTE, DOW) from a date, timestamp, or interval.",
    category: "Date/Time",
    example: "SELECT EXTRACT(EPOCH FROM (resolved_ts - created_ts)) / 3600.0;",
  },
  {
    name: "DATE_DIFF",
    usage: "DATE_DIFF('part', start_date, end_date)",
    description: "Returns the number of partition boundaries between start_date and end_date (DuckDB).",
    category: "Date/Time",
    example: "SELECT DATE_DIFF('day', created_ts, resolved_ts);",
  },
  {
    name: "AGE",
    usage: "AGE(timestamp1, timestamp2)",
    description: "Subtracts timestamp2 from timestamp1, producing a symbolic INTERVAL result.",
    category: "Date/Time",
    example: "SELECT AGE(CURRENT_TIMESTAMP, created_ts);",
  },
  {
    name: "EPOCH_MS",
    usage: "EPOCH_MS(ms)",
    description: "Converts milliseconds since Unix epoch (1970-01-01) into a TIMESTAMP (DuckDB).",
    category: "Date/Time",
    example: "SELECT EPOCH_MS(1734480000000);",
  },
  {
    name: "TO_TIMESTAMP",
    usage: "TO_TIMESTAMP(epoch_seconds)",
    description: "Converts Unix epoch seconds to a TIMESTAMP WITH TIME ZONE.",
    category: "Date/Time",
    example: "SELECT TO_TIMESTAMP(1734480000);",
  },
  {
    name: "NOW",
    usage: "NOW()",
    description: "Returns the current date and time at the start of the transaction.",
    category: "Date/Time",
    example: "SELECT NOW();",
  },
  {
    name: "CURRENT_DATE",
    usage: "CURRENT_DATE",
    description: "Returns the current date.",
    category: "Date/Time",
    example: "SELECT CURRENT_DATE;",
  },
  {
    name: "CURRENT_TIMESTAMP",
    usage: "CURRENT_TIMESTAMP",
    description: "Returns the current date and time with time zone.",
    category: "Date/Time",
    example: "SELECT CURRENT_TIMESTAMP;",
  },

  // Casting & Conditional
  {
    name: "TRY_CAST",
    usage: "TRY_CAST(expr AS type)",
    description: "Casts an expression to the target data type, returning NULL if the cast fails instead of throwing an error (DuckDB).",
    category: "Conversion",
    example: "SELECT TRY_CAST(\"Story Points\" AS DOUBLE);",
  },
  {
    name: "CAST",
    usage: "CAST(expr AS type)  -- or expr::type",
    description: "Converts a value from one data type to another. PostgreSQL and DuckDB also support shorthand expr::type syntax.",
    category: "Conversion",
    example: "SELECT CAST('42' AS INTEGER), '2026-12-18'::DATE;",
  },
  {
    name: "COALESCE",
    usage: "COALESCE(val1, val2, ...)",
    description: "Returns the first non-NULL argument in the list.",
    category: "Conditional",
    example: "SELECT COALESCE(NULLIF(assignee, ''), 'Unassigned');",
  },
  {
    name: "NULLIF",
    usage: "NULLIF(expr1, expr2)",
    description: "Returns NULL if expr1 equals expr2; otherwise returns expr1.",
    category: "Conditional",
    example: "SELECT NULLIF(TRIM(status), '');",
  },
  {
    name: "GREATEST",
    usage: "GREATEST(val1, val2, ...)",
    description: "Returns the largest non-NULL value among the arguments.",
    category: "Conditional",
    example: "SELECT GREATEST(0, remaining_hrs);",
  },
  {
    name: "LEAST",
    usage: "LEAST(val1, val2, ...)",
    description: "Returns the smallest non-NULL value among the arguments.",
    category: "Conditional",
    example: "SELECT LEAST(100, pct_complete);",
  },

  // Aggregates & Statistical
  {
    name: "COUNT",
    usage: "COUNT(* | expr) [FILTER (WHERE cond)]",
    description: "Counts non-NULL values or total rows. Supports PostgreSQL/DuckDB FILTER (WHERE ...) clauses.",
    category: "Aggregate",
    example: "SELECT COUNT(*) FILTER (WHERE status = 'Done') AS done_cnt FROM issues;",
  },
  {
    name: "SUM",
    usage: "SUM(expr)",
    description: "Computes the sum of all non-NULL values in the group.",
    category: "Aggregate",
    example: "SELECT SUM(story_points) FROM sprint_issues;",
  },
  {
    name: "AVG",
    usage: "AVG(expr)",
    description: "Computes the arithmetic mean of all non-NULL values.",
    category: "Aggregate",
    example: "SELECT ROUND(AVG(cycle_time_hrs), 1) FROM issues;",
  },
  {
    name: "MEDIAN",
    usage: "MEDIAN(expr)",
    description: "Computes the 50th percentile (median) of non-NULL values (DuckDB).",
    category: "Aggregate",
    example: "SELECT MEDIAN(cycle_time_hrs) FROM issues;",
  },
  {
    name: "PERCENTILE_CONT",
    usage: "PERCENTILE_CONT(fraction) WITHIN GROUP (ORDER BY expr)",
    description: "Computes a continuous interpolated percentile (e.g. 0.5 for median, 0.95 for p95).",
    category: "Aggregate",
    example: "SELECT PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms) FROM logs;",
  },
  {
    name: "QUANTILE_CONT",
    usage: "QUANTILE_CONT(expr, pos)",
    description: "Computes a continuous quantile at pos (0..1) in DuckDB.",
    category: "Aggregate",
    example: "SELECT QUANTILE_CONT(latency_ms, 0.95) FROM logs;",
  },
  {
    name: "STRING_AGG",
    usage: "STRING_AGG(expr, delimiter [ORDER BY ...])",
    description: "Concatenates non-NULL string values into a single string separated by delimiter.",
    category: "Aggregate",
    example: "SELECT STRING_AGG(DISTINCT label, ', ' ORDER BY label) FROM tags;",
  },
  {
    name: "ARRAY_AGG",
    usage: "ARRAY_AGG(expr [ORDER BY ...])",
    description: "Collects all input values (including NULLs) into an array/list.",
    category: "Aggregate",
    example: "SELECT ARRAY_AGG(issue_key ORDER BY created_ts) FROM issues;",
  },
  {
    name: "LIST",
    usage: "LIST(expr)",
    description: "Aggregates values into a DuckDB LIST (alias for ARRAY_AGG).",
    category: "Aggregate",
    example: "SELECT team, LIST(issue_key) FROM issues GROUP BY team;",
  },
  {
    name: "ARG_MAX",
    usage: "ARG_MAX(arg, val)",
    description: "Returns the value of arg for the row where val is maximized (DuckDB).",
    category: "Aggregate",
    example: "SELECT ARG_MAX(status, updated_ts) FROM issue_history;",
  },
  {
    name: "ARG_MIN",
    usage: "ARG_MIN(arg, val)",
    description: "Returns the value of arg for the row where val is minimized (DuckDB).",
    category: "Aggregate",
    example: "SELECT ARG_MIN(status, created_ts) FROM issue_history;",
  },

  // Window Functions
  {
    name: "ROW_NUMBER",
    usage: "ROW_NUMBER() OVER (PARTITION BY ... ORDER BY ...)",
    description: "Assigns a unique sequential integer to each row within its partition.",
    category: "Window",
    example: "SELECT *, ROW_NUMBER() OVER (PARTITION BY team ORDER BY created_ts DESC) AS rn FROM issues;",
  },
  {
    name: "RANK",
    usage: "RANK() OVER (PARTITION BY ... ORDER BY ...)",
    description: "Assigns rank with gaps for ties within the partition.",
    category: "Window",
    example: "SELECT assignee, RANK() OVER (ORDER BY points DESC) FROM leaderboard;",
  },
  {
    name: "DENSE_RANK",
    usage: "DENSE_RANK() OVER (PARTITION BY ... ORDER BY ...)",
    description: "Assigns rank without gaps for ties within the partition.",
    category: "Window",
    example: "SELECT assignee, DENSE_RANK() OVER (ORDER BY points DESC) FROM leaderboard;",
  },
  {
    name: "LAG",
    usage: "LAG(expr [, offset [, default]]) OVER (...)",
    description: "Returns the value of expr from a preceding row in the window partition.",
    category: "Window",
    example: "SELECT day, hours, LAG(hours) OVER (ORDER BY day) AS prev_hours FROM punch;",
  },
  {
    name: "LEAD",
    usage: "LEAD(expr [, offset [, default]]) OVER (...)",
    description: "Returns the value of expr from a following row in the window partition.",
    category: "Window",
    example: "SELECT day, LEAD(day) OVER (ORDER BY day) AS next_day FROM punch;",
  },

  // String & Regex
  {
    name: "STRING_SPLIT",
    usage: "STRING_SPLIT(string, separator)",
    description: "Splits a string by separator into a LIST of substrings (DuckDB).",
    category: "String",
    example: "SELECT STRING_SPLIT('a,b,c', ',');",
  },
  {
    name: "SPLIT_PART",
    usage: "SPLIT_PART(string, delimiter, index)",
    description: "Splits string on delimiter and returns the 1-based index field.",
    category: "String",
    example: "SELECT SPLIT_PART('PROJ-123', '-', 1);",
  },
  {
    name: "REGEXP_MATCHES",
    usage: "REGEXP_MATCHES(string, pattern)",
    description: "Returns true if string matches the regular expression pattern (DuckDB).",
    category: "String",
    example: "SELECT * FROM logs WHERE REGEXP_MATCHES(msg, 'ERR-[0-9]+');",
  },
  {
    name: "REGEXP_REPLACE",
    usage: "REGEXP_REPLACE(string, pattern, replacement [, flags])",
    description: "Replaces substrings matching a regular expression pattern.",
    category: "String",
    example: "SELECT REGEXP_REPLACE(phone, '[^0-9]', '', 'g');",
  },
  {
    name: "CONCAT_WS",
    usage: "CONCAT_WS(separator, val1, val2, ...)",
    description: "Concatenates non-NULL arguments using the specified separator.",
    category: "String",
    example: "SELECT CONCAT_WS(' - ', project_key, summary);",
  },
  {
    name: "TRIM",
    usage: "TRIM([chars FROM] string)",
    description: "Removes leading and trailing whitespace (or specified characters).",
    category: "String",
    example: "SELECT TRIM(summary);",
  },
  {
    name: "LOWER",
    usage: "LOWER(string)",
    description: "Converts a string to lowercase.",
    category: "String",
    example: "SELECT LOWER(status);",
  },
  {
    name: "UPPER",
    usage: "UPPER(string)",
    description: "Converts a string to uppercase.",
    category: "String",
    example: "SELECT UPPER(project_key);",
  },

  // Numeric
  {
    name: "ROUND",
    usage: "ROUND(numeric_expr [, scale])",
    description: "Rounds a number to the specified number of decimal places.",
    category: "Numeric",
    example: "SELECT ROUND(100.0 * done / total, 1);",
  },
  {
    name: "FLOOR",
    usage: "FLOOR(x)",
    description: "Rounds x down to the nearest integer.",
    category: "Numeric",
    example: "SELECT FLOOR(hours);",
  },
  {
    name: "CEIL",
    usage: "CEIL(x)",
    description: "Rounds x up to the nearest integer.",
    category: "Numeric",
    example: "SELECT CEIL(hours);",
  },
  {
    name: "ABS",
    usage: "ABS(x)",
    description: "Returns the absolute value of x.",
    category: "Numeric",
    example: "SELECT ABS(variance);",
  },

  // DuckDB Table / HTTPFS / JSON Functions
  {
    name: "READ_JSON_AUTO",
    usage: "READ_JSON_AUTO('path_or_url')",
    description: "Reads a JSON or NDJSON file/URL and automatically infers its schema (DuckDB).",
    category: "Table/IO",
    example: "SELECT * FROM READ_JSON_AUTO('https://dummyjson.com/quotes?limit=30');",
  },
  {
    name: "READ_CSV_AUTO",
    usage: "READ_CSV_AUTO('path_or_url')",
    description: "Reads a CSV file/URL with automatic delimiter and column type detection (DuckDB).",
    category: "Table/IO",
    example: "SELECT * FROM READ_CSV_AUTO('data.csv');",
  },
  {
    name: "READ_PARQUET",
    usage: "READ_PARQUET('path_or_url')",
    description: "Reads one or more Parquet files directly with projection and filter pushdown (DuckDB).",
    category: "Table/IO",
    example: "SELECT * FROM READ_PARQUET('events/*.parquet');",
  },
  {
    name: "UNNEST",
    usage: "UNNEST(list_or_array)",
    description: "Expands a LIST or ARRAY into a set of rows (DuckDB / PostgreSQL).",
    category: "Table/IO",
    example: "SELECT UNNEST(quotes) AS q FROM READ_JSON_AUTO('https://dummyjson.com/quotes');",
  },
  {
    name: "JSON_EXTRACT_STRING",
    usage: "JSON_EXTRACT_STRING(json, path)",
    description: "Extracts a scalar string value from a JSON document at the given JSONPath (DuckDB).",
    category: "JSON",
    example: "SELECT JSON_EXTRACT_STRING(payload, '$.author');",
  },
];

export const POSTGRES_SQL_KEYWORDS = [
  "SELECT", "FROM", "WHERE", "GROUP", "BY", "HAVING", "ORDER", "LIMIT", "OFFSET",
  "WITH", "RECURSIVE", "AS", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "ON",
  "UNION", "ALL", "INTERSECT", "EXCEPT", "DISTINCT", "QUALIFY", "FILTER", "OVER",
  "PARTITION", "WINDOW", "ROWS", "RANGE", "UNBOUNDED", "PRECEDING", "FOLLOWING", "CURRENT", "ROW",
  "CASE", "WHEN", "THEN", "ELSE", "END", "AND", "OR", "NOT", "IN", "EXISTS", "BETWEEN", "LIKE", "ILIKE",
  "IS", "NULL", "TRUE", "FALSE", "ASC", "DESC", "NULLS", "FIRST", "LAST",
  "CREATE", "OR", "REPLACE", "TABLE", "VIEW", "TEMP", "TEMPORARY", "INSERT", "INTO", "VALUES",
  "UPDATE", "SET", "DELETE", "DROP", "ALTER", "SUMMARIZE", "DESCRIBE", "SHOW", "PRAGMA",
  "COPY", "PIVOT", "UNPIVOT", "EXCLUDE", "TRY_CAST", "CAST", "UNNEST",
  "INTEGER", "BIGINT", "DOUBLE", "VARCHAR", "TEXT", "BOOLEAN", "DATE", "TIMESTAMP", "INTERVAL", "NUMERIC",
];

export const DUCKDB_SQL_SNIPPETS = [
  // HTTPS / HTTPFS File Ingestion (Parquet, JSON, CSV)
  {
    label: "duckdb_https_parquet",
    description: "Fetch & query a remote Parquet file over HTTPS using DuckDB httpfs",
    insertText: "SELECT *\nFROM READ_PARQUET('${1:https://example.com/data/events.parquet}')\nLIMIT ${2:100};",
  },
  {
    label: "duckdb_https_json",
    description: "Fetch & query a remote JSON API/file over HTTPS using READ_JSON_AUTO",
    insertText: "SELECT *\nFROM READ_JSON_AUTO('${1:https://dummyjson.com/quotes?limit=30}')\nLIMIT ${2:100};",
  },
  {
    label: "duckdb_https_json_unnest",
    description: "Fetch nested JSON array from HTTPS API and flatten rows with UNNEST",
    insertText: "SELECT\n  q.${1:id},\n  q.${2:author},\n  q.${3:quote}\nFROM (\n  SELECT UNNEST(${4:quotes}) AS q\n  FROM READ_JSON_AUTO('${5:https://dummyjson.com/quotes?limit=30}')\n); ",
  },
  {
    label: "duckdb_https_csv",
    description: "Fetch & query a remote CSV file over HTTPS using READ_CSV_AUTO",
    insertText: "SELECT *\nFROM READ_CSV_AUTO('${1:https://example.com/data/sample.csv}', header = true)\nLIMIT ${2:100};",
  },
  {
    label: "duckdb_create_table_from_https_parquet",
    description: "DDL: Materialize a remote HTTPS Parquet file into a local DuckDB table",
    insertText: "CREATE OR REPLACE TABLE ${1:default}.${2:events} AS\nSELECT *\nFROM READ_PARQUET('${3:https://example.com/data/events.parquet}');",
  },
  {
    label: "duckdb_create_table_from_https_csv",
    description: "DDL: Materialize a remote HTTPS CSV file into a local DuckDB table",
    insertText: "CREATE OR REPLACE TABLE ${1:default}.${2:dataset} AS\nSELECT *\nFROM READ_CSV_AUTO('${3:https://example.com/data/sample.csv}', header = true);",
  },
  {
    label: "duckdb_create_table_from_https_json",
    description: "DDL: Materialize a remote HTTPS JSON endpoint into a local DuckDB table",
    insertText: "CREATE OR REPLACE TABLE ${1:default}.${2:api_data} AS\nSELECT *\nFROM READ_JSON_AUTO('${3:https://dummyjson.com/quotes?limit=30}');",
  },
  // DDL Templates
  {
    label: "duckdb_create_table",
    description: "DDL: Create a DuckDB table with primary key and default timestamp",
    insertText: "CREATE TABLE IF NOT EXISTS ${1:default}.${2:records} (\n  id BIGINT PRIMARY KEY,\n  name VARCHAR NOT NULL,\n  category VARCHAR,\n  amount DOUBLE DEFAULT 0,\n  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n);",
  },
  {
    label: "duckdb_create_view",
    description: "DDL: Create or replace a persistent DuckDB view",
    insertText: "CREATE OR REPLACE VIEW ${1:default}.${2:v_summary} AS\nSELECT *\nFROM ${3:default}.${4:records};",
  },
  {
    label: "duckdb_create_temp_view",
    description: "DDL: Create or replace a session-scoped temporary view in DuckDB",
    insertText: "CREATE OR REPLACE TEMP VIEW ${1:v_temp_summary} AS\nSELECT *\nFROM ${2:default}.${3:records};",
  },
  {
    label: "duckdb_create_temp_table",
    description: "DDL: Create a session-scoped temporary table from a query",
    insertText: "CREATE OR REPLACE TEMP TABLE ${1:tmp_results} AS\nSELECT *\nFROM ${2:default}.${3:records};",
  },
  {
    label: "duckdb_create_materialized_snapshot",
    description: "DDL: Materialize query results into a cached DuckDB table (DuckDB equivalent of a Materialized View)",
    insertText: "-- DuckDB materializes snapshots via CTAS (CREATE OR REPLACE TABLE ... AS)\nCREATE OR REPLACE TABLE ${1:default}.${2:mv_summary} AS\nSELECT *\nFROM ${3:default}.${4:records};",
  },
  {
    label: "duckdb_alter_table_add_col",
    description: "DDL: Add a new column to an existing DuckDB table",
    insertText: "ALTER TABLE ${1:default}.${2:records}\nADD COLUMN IF NOT EXISTS ${3:notes} ${4:VARCHAR};",
  },
  // DML Templates
  {
    label: "duckdb_insert_values",
    description: "DML: Insert rows into a DuckDB table",
    insertText: "INSERT INTO ${1:default}.${2:records} (${3:id, name, amount})\nVALUES\n  (${4:1}, '${5:Sample}', ${6:100.0});",
  },
  {
    label: "duckdb_upsert_on_conflict",
    description: "DML: Upsert rows using INSERT ... ON CONFLICT DO UPDATE",
    insertText: "INSERT INTO ${1:default}.${2:records} (${3:id, name, amount})\nVALUES (${4:1}, '${5:Updated}', ${6:250.0})\nON CONFLICT (${7:id}) DO UPDATE SET\n  name = EXCLUDED.name,\n  amount = EXCLUDED.amount;",
  },
  {
    label: "duckdb_update",
    description: "DML: Update matching rows in a DuckDB table",
    insertText: "UPDATE ${1:default}.${2:records}\nSET ${3:amount} = ${4:0}\nWHERE ${5:id = 1};",
  },
  {
    label: "duckdb_delete",
    description: "DML: Delete matching rows from a DuckDB table",
    insertText: "DELETE FROM ${1:default}.${2:records}\nWHERE ${3:id = 1};",
  },
  {
    label: "duckdb_summarize_table",
    description: "Inspect column stats (min, max, nulls, distinct count) for a table or query",
    insertText: "SUMMARIZE SELECT * FROM ${1:default}.${2:records};",
  },
];

