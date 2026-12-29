import { SPARK_FUNCTIONS_DATA } from "./spark-functions-data";
import { DORIS_FUNCTIONS_DATA } from "./doris-functions-data";
import { DORIS_DATA_TYPES } from "./doris-data-types-data";
import { POSTGRES_FUNCTIONS_DATA, POSTGRES_SQL_KEYWORDS, DUCKDB_SQL_SNIPPETS } from "./postgres-functions-data";

const sparkFunctionsMap = new Map(
  SPARK_FUNCTIONS_DATA.filter((f) => /^[a-z_]/i.test(f.name)).map((fn) => [
    fn.name.toLowerCase(),
    fn,
  ])
);
const dorisFunctionsMap = new Map(
  DORIS_FUNCTIONS_DATA.filter((f) => /^[a-z_]/i.test(f.name)).map((fn) => [
    fn.name.toLowerCase(),
    fn,
  ])
);
const dorisDataTypesMap = new Map(
  DORIS_DATA_TYPES.map((dt) => [dt.name.toLowerCase(), dt])
);
const postgresFunctionsMap = new Map(
  POSTGRES_FUNCTIONS_DATA.filter((f) => /^[a-z_]/i.test(f.name)).map((fn) => [
    fn.name.toLowerCase(),
    fn,
  ])
);

let dialectOverride = null; // "duckdb" | "doris" | "spark" | null
let standaloneRegistered = false;

export function setSqlDialectOverride(dialect) {
  dialectOverride = dialect ? String(dialect).toLowerCase() : null;
}

export function getSqlDialectOverride() {
  return dialectOverride;
}

export function buildSqlHoverResult(monaco, model, position, dialect = "spark") {
  const word = model.getWordAtPosition(position);
  if (!word) return null;
  const term = word.word.toLowerCase();
  const range = new monaco.Range(
    position.lineNumber,
    word.startColumn,
    position.lineNumber,
    word.endColumn
  );

  if (dialect === "doris" || dialect === "mysql") {
    const fnMatch = dorisFunctionsMap.get(term);
    if (fnMatch) {
      return {
        range,
        contents: [
          { value: `**${fnMatch.name}** — *Doris ${fnMatch.category} Function*` },
          { value: `\`\`\`sql\n${fnMatch.usage}\n\`\`\`` },
          { value: fnMatch.description },
          ...(fnMatch.example
            ? [{ value: `*Example:*\n\`\`\`sql\n${fnMatch.example}\n\`\`\`` }]
            : []),
        ],
      };
    }
    const dtMatch = dorisDataTypesMap.get(term);
    if (dtMatch) {
      return {
        range,
        contents: [
          { value: `**${dtMatch.name}** — *Doris ${dtMatch.category} Data Type*` },
          { value: `\`\`\`sql\n${dtMatch.syntax}\n\`\`\`` },
          { value: `**Size:** ${dtMatch.size} | **Range:** ${dtMatch.range}\n\n${dtMatch.description}` },
          { value: `*Example:*\n\`\`\`sql\n${dtMatch.example}\n\`\`\`` },
        ],
      };
    }
    return null;
  }

  if (dialect === "duckdb" || dialect === "postgresql" || dialect === "postgres") {
    const pgMatch = postgresFunctionsMap.get(term);
    if (pgMatch) {
      return {
        range,
        contents: [
          { value: `**${pgMatch.name}** — *PostgreSQL / DuckDB ${pgMatch.category} Function*` },
          { value: `\`\`\`sql\n${pgMatch.usage}\n\`\`\`` },
          { value: pgMatch.description },
          ...(pgMatch.example
            ? [{ value: `*Example:*\n\`\`\`sql\n${pgMatch.example}\n\`\`\`` }]
            : []),
        ],
      };
    }
    return null;
  }

  const match = sparkFunctionsMap.get(term);
  if (match) {
    return {
      range,
      contents: [
        { value: `**${match.name}** — *Spark ${match.category}*` },
        { value: `\`\`\`sql\n${match.usage}\n\`\`\`` },
        { value: match.description },
      ],
    };
  }
  return null;
}

/**
 * Registers lightweight standalone SQL hover + completion providers when
 * Monaco is mounted outside SqlEditor (e.g., WidgetEditorModal or DataLineageView).
 */
export function ensureStandaloneSqlProviders(monaco) {
  if (standaloneRegistered || typeof window === "undefined") return;
  if (window.__livySqlProvidersRegistered) {
    standaloneRegistered = true;
    return;
  }
  standaloneRegistered = true;
  window.__livyStandaloneSqlProvidersRegistered = true;

  monaco.languages.registerHoverProvider("sql", {
    provideHover: (model, position) => {
      // If SqlEditor's provider is active, it already handles hover using dialectOverride
      if (window.__livySqlProvidersRegistered) return null;
      return buildSqlHoverResult(monaco, model, position, dialectOverride || "duckdb");
    },
  });

  monaco.languages.registerCompletionItemProvider("sql", {
    provideCompletionItems: (model, position) => {
      if (window.__livySqlProvidersRegistered) return { suggestions: [] };
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const dialect = dialectOverride || "duckdb";
      if (dialect === "duckdb" || dialect === "postgresql" || dialect === "postgres") {
        return {
          suggestions: [
            ...POSTGRES_SQL_KEYWORDS.map((kw) => ({
              label: kw,
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: kw,
              detail: "PostgreSQL / DuckDB Keyword",
              range,
            })),
            ...POSTGRES_FUNCTIONS_DATA.map((fn) => ({
              label: fn.name,
              kind: monaco.languages.CompletionItemKind.Function,
              insertText: `${fn.name}($0)`,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              detail: `[DuckDB / Postgres ${fn.category}] ${fn.usage}`,
              documentation: { value: `**${fn.name}**\n\n\`${fn.usage}\`\n\n${fn.description}` },
              range,
            })),
            ...DUCKDB_SQL_SNIPPETS.map((snip) => ({
              label: snip.label,
              kind: monaco.languages.CompletionItemKind.Snippet,
              insertText: snip.insertText,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              detail: `🦆 DuckDB SQL Template`,
              documentation: { value: `**${snip.label}**\n\n${snip.description}` },
              range,
            })),
          ],
        };
      }
      return { suggestions: [] };
    },
  });
}
