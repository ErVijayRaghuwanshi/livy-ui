export function getLanguageForFile(fileName = "") {
  const lower = (fileName || "").toLowerCase();
  if (lower.endsWith(".sql") || lower.endsWith(".sparksql") || lower.endsWith(".hql") || lower.endsWith(".dorisql")) return "sql";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "markdown";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".sh") || lower.endsWith(".bash")) return "shell";
  if (!lower || lower.startsWith("untitled") || !lower.includes(".")) return "sql";
  return "plaintext";
}

export function isSqlFileName(fileName = "") {
  return getLanguageForFile(fileName) === "sql";
}
