/**
 * Client-Side Agent Loop (Supervisor + Multi-Subagent Architecture)
 *
 * Implements Context Quarantine & Token Optimization:
 * - The Supervisor operates with a lean ~250 token prompt.
 * - Specialized sub-tasks ('schema_analyst', 'sql_specialist', 'cluster_operator')
 *   are delegated to isolated subagents.
 * - Huge raw database lists, table dumps, and session grids remain inside
 *   the isolated subagent and never pollute the supervisor's conversation history.
 * - Reduces multi-turn token consumption by 75% to 85%!
 */

import { streamUnifiedChat, applyGeminiThoughtSignature } from "./llmProvider";
import { SUPERVISOR_TOOLS, executeSubAgentTool } from "./subAgentTools";
import { executeSubAgent } from "./subAgentManager";
import { buildSupervisorPrompt } from "./promptTemplates";
import { getComputeStatus } from "./computeStatus";

/**
 * Extracts SQL code blocks from markdown text to generate 1-click Action Cards.
 */
export function extractSqlBlocks(text = "") {
  if (!text) return [];
  const regex = /```(?:sql)?\s*([\s\S]*?)```/gi;
  const blocks = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    const rawSql = match[1].trim();
    if (rawSql.length > 5) {
      blocks.push(rawSql);
    }
  }
  return blocks;
}

/**
 * Deterministic fallback summary used if the LLM hits maxIterations and the
 * synthesis turn returns empty or fails, so the UI never renders a blank bubble.
 */
export function buildFallbackToolSummary(toolResults = []) {
  if (!Array.isArray(toolResults) || toolResults.length === 0) {
    return "Completed processing your request, though no summary text was returned. Please try again if you need more detail.";
  }
  const lines = ["Completed the requested actions:"];
  const counts = new Map();
  let lastDash = null;
  for (const tr of toolResults) {
    const name = tr.name || "tool";
    const ok = tr.result?.ok !== false;
    const key = `${name}:${ok ? "ok" : "fail"}`;
    counts.set(key, (counts.get(key) || 0) + 1);
    if (tr.result?.fileName) lastDash = tr.result.fileName;
  }
  for (const [key, count] of counts.entries()) {
    const [name, status] = key.split(":");
    lines.push(`- \`${name}\` ×${count} (${status === "ok" ? "succeeded" : "failed"})`);
  }
  if (lastDash) {
    lines.push(`\nUpdated dashboard: \`${lastDash}\`.`);
  }
  return lines.join("\n");
}

/**
 * Runs the Supervisor Agent loop in the browser.
 */
export async function runAgentConversation({
  provider = "ollama",
  hostUrl,
  geminiApiKey,
  openaiApiKey,
  customUrl,
  customApiKey,
  model,
  prompt,
  supportsTools = true,
  history = [],
  context = {},
  ollamaThinking = "disabled",
  onChunk,
  onReasoningChunk,
  onToolCall,
  onWarmingUp,
  signal,
}) {
  const {
    sqlFiles,
    livyContext,
    schemaContext,
    activeEngine = "doris",
    agentMode = "action",
    pinnedContext = "",
    isComputeOffline: contextIsOffline,
    offlineReason: contextOfflineReason,
  } = context;

  const modelConfig = {
    provider,
    hostUrl,
    geminiApiKey,
    openaiApiKey,
    customUrl,
    customApiKey,
    model,
    ollamaThinking,
  };

  const computeStatus = getComputeStatus({ activeEngine, livyContext });
  const { isDuckDB, isDoris, activeHost } = computeStatus;
  const isComputeOffline = contextIsOffline ?? computeStatus.isComputeOffline;
  const offlineReason = contextOfflineReason || computeStatus.offlineReason;

  const activeDatabase =
    activeHost?.database ||
    schemaContext?.databases?.[0] ||
    (isDuckDB ? "default" : isDoris ? "" : "default");
  // Lean supervisor prompt with engine, active DB, file, and online/offline status (~150 tokens)
  const systemPrompt = buildSupervisorPrompt({
    activeEngine,
    activeFileName: sqlFiles?.activeFile?.name,
    activeDatabase,
    agentMode,
    pinnedContext,
    isComputeOffline,
    offlineReason,
    activeHost,
  });

  const conversationMessages = [
    { role: "system", content: systemPrompt },
    ...history,
  ];

  // Append user prompt if not already present as final message
  if (
    prompt &&
    (!conversationMessages.length ||
      conversationMessages[conversationMessages.length - 1]?.content !== prompt)
  ) {
    conversationMessages.push({ role: "user", content: prompt });
  }

  let iteration = 0;
  const maxIterations = 14;
  let finalContent = "";
  let finalReasoning = "";
  const allToolResults = [];
  const executedDelegations = new Set();

  // Per-turn atomic dashboard overlay prevents lost-update races when multiple
  // dashboard tools run in the same turn against a frozen React sqlFiles snapshot.
  const turnContext = {
    ...context,
    dashboardState: new Map(),
    copilotBackedUpDashboards: new Set(),
  };

  while (iteration < maxIterations) {
    iteration++;
    if (signal?.aborted) break;

    // Supervisor uses SUPERVISOR_TOOLS (in Ask Mode, filter out mutating tools)
    const availableTools =
      agentMode === "ask"
        ? SUPERVISOR_TOOLS.filter(
            (t) =>
              t.function?.name !== "write_sql_file" &&
              t.function?.name !== "run_query" &&
              t.function?.name !== "open_file" &&
              t.function?.name !== "create_dashboard" &&
              t.function?.name !== "add_dashboard_widget" &&
              t.function?.name !== "add_dashboard_widgets" &&
              t.function?.name !== "update_dashboard" &&
              t.function?.name !== "update_dashboard_widget" &&
              t.function?.name !== "remove_dashboard_widget" &&
              t.function?.name !== "test_dashboard_widgets"
          )
        : SUPERVISOR_TOOLS;

    const toolsToPass = supportsTools ? availableTools : null;

    let turnContent = "";
    let turnReasoning = "";

    let hasReceivedFirstToken = false;
    const warmupTimer = setTimeout(() => {
      if (!hasReceivedFirstToken) {
        onWarmingUp?.(true);
      }
    }, 3500);

    let streamResult;
    try {
      streamResult = await streamUnifiedChat({
        ...modelConfig,
        messages: conversationMessages,
        tools: toolsToPass,
        onChunk: (chunk) => {
          if (!hasReceivedFirstToken) {
            hasReceivedFirstToken = true;
            clearTimeout(warmupTimer);
            onWarmingUp?.(false);
          }
          turnContent += chunk;
          onChunk?.(chunk);
        },
        onReasoningChunk: (rChunk) => {
          if (!hasReceivedFirstToken) {
            hasReceivedFirstToken = true;
            clearTimeout(warmupTimer);
            onWarmingUp?.(false);
          }
          turnReasoning += rChunk;
          onReasoningChunk?.(rChunk);
        },
        signal,
      });
    } finally {
      clearTimeout(warmupTimer);
      onWarmingUp?.(false);
    }

    const { content, reasoning, toolCalls, extraContent } = streamResult;

    finalContent += (finalContent ? "\n" : "") + (content || "");
    finalReasoning += (finalReasoning ? "\n" : "") + (reasoning || "");

    // If no tool calls were made, supervisor is done
    if (!Array.isArray(toolCalls) || toolCalls.length === 0) {
      break;
    }

    // Process tool calls
    const assistantMessageWithTools = {
      role: "assistant",
      content: content || null,
      tool_calls: toolCalls,
    };

    applyGeminiThoughtSignature(assistantMessageWithTools, {
      provider,
      toolCalls,
      extraContent,
    });
    conversationMessages.push(assistantMessageWithTools);

    for (const tc of toolCalls) {
      const toolName = (tc.function?.name || "").replace(/^[^:]+:/, "").trim();
      let args = {};
      let parseError = null;
      try {
        args = JSON.parse(tc.function?.arguments || "{}");
      } catch (e) {
        parseError = e;
        console.warn(`[AgentRunner] Could not parse tool arguments for ${toolName}:`, tc.function?.arguments);
      }

      if (parseError) {
        const errorResult = {
          ok: false,
          error: `Invalid JSON arguments for tool '${toolName}': ${parseError.message}. Please retry with valid JSON.`,
        };
        allToolResults.push({ id: tc.id, name: toolName, args: {}, result: errorResult });
        onToolCall?.({
          id: tc.id,
          name: toolName,
          args: {},
          status: "failed",
          result: errorResult,
        });
        conversationMessages.push({
          role: "tool",
          tool_call_id: tc.id,
          name: tc.function?.name || toolName,
          content: JSON.stringify(errorResult),
        });
        continue;
      }

      let toolResult;

      // 1. SUBAGENT DELEGATION: Runs isolated subagent loop
      if (toolName === "delegate_task") {
        const subagentType = args.subagent || "subagent";
        const taskDescription = args.task || "";
        const delegationKey = `${subagentType}:${taskDescription.trim()}`;

        if (executedDelegations.has(delegationKey)) {
          toolResult = {
            ok: true,
            subagent: subagentType,
            summary: "Subagent has already gathered this information in the current turn.",
          };
        } else if (
          isComputeOffline &&
          (subagentType === "schema_analyst" || subagentType === "cluster_operator")
        ) {
          executedDelegations.add(delegationKey);

          // Fast-fail delegation when compute is offline so subagents don't struggle against a dead server!
          const cachedDbTables = activeDatabase && schemaContext?.tables?.[activeDatabase];
          const cachedTables = Array.isArray(cachedDbTables) && cachedDbTables.length > 0 ? cachedDbTables.join(", ") : null;
          const hostLabel = activeHost.name || (isDuckDB ? "DuckDB (In-Browser)" : isDoris ? "Apache Doris" : "Apache Spark");
          const cachedNote = cachedTables
            ? `Cached tables in ${activeDatabase}: ${cachedTables}. (Note: Compute cluster is currently offline: ${offlineReason}).`
            : `Live cluster inspection was skipped: ${hostLabel} (${activeHost.url || "endpoint"}) is currently offline or unreachable (${offlineReason}). Answer the question conceptually.`;

          toolResult = {
            ok: false,
            subagent: subagentType,
            isOffline: true,
            summary: cachedNote,
          };

          allToolResults.push({ id: tc.id, name: `Subagent [${subagentType}]`, args, result: toolResult });
          conversationMessages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify(toolResult),
          });
          continue;
        } else {
          executedDelegations.add(delegationKey);

          onToolCall?.({
            id: tc.id,
            name: `Subagent [${subagentType}]`,
            args: { task: taskDescription },
            status: "executing",
          });

          try {
            const subResult = await executeSubAgent({
              subagent: subagentType,
              task: taskDescription,
              context: turnContext,
              modelConfig,
              onToolCall,
              signal,
            });

            toolResult = {
              ok: true,
              subagent: subagentType,
              summary: subResult.summary,
            };
          } catch (err) {
            toolResult = { ok: false, error: err.message };
          }

          allToolResults.push({ id: tc.id, name: `Subagent [${subagentType}]`, args, result: toolResult });

          onToolCall?.({
            id: tc.id,
            name: `Subagent [${subagentType}]`,
            args,
            status: toolResult.ok ? "completed" : "failed",
            result: toolResult,
          });
        }
      } else {
        // 2. WORKBENCH TOOLS: write_sql_file, open_file, etc.
        onToolCall?.({
          id: tc.id,
          name: toolName,
          args,
          status: "executing",
        });

        try {
          toolResult = await executeSubAgentTool(toolName, args, turnContext);
        } catch (err) {
          toolResult = { ok: false, error: err.message };
        }

        allToolResults.push({ id: tc.id, name: toolName, args, result: toolResult });

        onToolCall?.({
          id: tc.id,
          name: toolName,
          args,
          status: toolResult?.ok !== false ? "completed" : "failed",
          result: toolResult,
        });
      }

      // Return concise result to supervisor
      conversationMessages.push({
        role: "tool",
        tool_call_id: tc.id,
        name: tc.function?.name || toolName,
        content: JSON.stringify(toolResult),
      });
    }

    // Intermediate separation in UI stream
    onChunk?.("\n\n");
  }

  // If the loop hit maxIterations without producing any final text, run one tool-free synthesis turn
  if (!finalContent.trim() && !signal?.aborted) {
    try {
      const synthResult = await streamUnifiedChat({
        ...modelConfig,
        messages: [
          ...conversationMessages,
          {
            role: "user",
            content:
              "Summarize the results of the tool calls above and clearly respond to the user (or explain next steps).",
          },
        ],
        tools: null,
        onChunk: (chunk) => {
          onChunk?.(chunk);
        },
        onReasoningChunk: (rChunk) => {
          onReasoningChunk?.(rChunk);
        },
        signal,
      });
      if (synthResult?.content?.trim()) {
        finalContent = synthResult.content;
      }
    } catch (err) {
      console.warn("[AgentRunner] Synthesis fallback failed:", err?.message || err);
    }
    if (!finalContent.trim() && allToolResults.length > 0) {
      const fallbackText = buildFallbackToolSummary(allToolResults);
      finalContent = fallbackText;
      onChunk?.(fallbackText);
    }
  }

  // Extract 1-click Action Cards from the final SQL blocks
  const sqlBlocks = extractSqlBlocks(finalContent);

  return {
    content: finalContent,
    reasoning: finalReasoning,
    toolResults: allToolResults,
    actionCards: sqlBlocks,
  };
}
