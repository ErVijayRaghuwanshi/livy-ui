import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { fetchOllamaModels, checkOllamaHealth } from "../services/ai/ollamaClient";
import {
  AI_PROVIDERS,
  GEMINI_MODELS,
  OPENAI_MODELS,
  fetchGeminiModels,
  fetchOpenAiModels,
  getProviderConfig,
} from "../services/ai/llmProvider";
import { runAgentConversation } from "../services/ai/agentRunner";
import { executeSubAgentTool } from "../services/ai/subAgentTools";
import { getComputeStatus } from "../services/ai/computeStatus";
import { upsertMessageVector, searchMemory, clearMemory } from "../services/ai/vectorStore";
import { generateEmbedding, SEMANTIC_EMBEDDING_MODEL } from "../services/ai/embeddingClient";
import { useSqlFiles } from "./SqlFilesContext";
import { useLivy } from "./LivyContext";
import { useSchema } from "./SchemaContext";
import { useSettings } from "./SettingsContext";
import { v4 as uuidv4 } from "uuid";

const AiContext = createContext(null);
const STORAGE_KEY_CHAT_HISTORY = "livy_ai_chat_history";

function createWelcomeMessage(activeEngine = "doris", activeDatabase = "") {
  const engineLabel =
    activeEngine === "duckdb"
      ? "DuckDB (In-Browser)"
      : activeEngine === "doris"
      ? "Apache Doris"
      : "Apache Spark";
  const dbText = activeDatabase ? ` in \`${activeDatabase}\`` : "";
  return {
    id: "welcome",
    role: "assistant",
    content: `Hello! I'm your **Livy UI Copilot** for **${engineLabel}**${dbText}.\n\nAsk me to explore schemas, write or optimize SQL queries, build **Dashboards** (\`.dashboard.json\`), or run queries directly in your workbench. Use \`@\` to attach files, datasets, tables, or cluster context.`,
    timestamp: new Date().toISOString(),
  };
}

export function AiProvider({ children, editorRef }) {
  const { settings, updateSetting } = useSettings();
  const sqlFiles = useSqlFiles();
  const livyContext = useLivy();
  const schemaContext = useSchema();

  // Active provider
  const provider = settings["ai.provider"] || "ollama";
  const agentMode = settings["ai.agentMode"] || "action";
  const hostUrl = settings["ai.hostUrl"] || "http://localhost:11434";
  const geminiApiKey = settings["ai.geminiApiKey"] || "";
  const openaiApiKey = settings["ai.openaiApiKey"] || "";
  const customUrl = settings["ai.customUrl"] || "http://localhost:8000/v1";
  const customModel = (settings["ai.customModel"] || "").trim();
  const customApiKey = settings["ai.customApiKey"] || "";
  const ollamaThinking = settings["ai.ollamaThinking"] || "disabled";
  const setOllamaThinking = (val) => updateSetting("ai.ollamaThinking", val);
  const memoryMode = settings["ai.memoryMode"] || "hybrid-vector";
  const semanticEmbeddings = Boolean(settings["ai.semanticEmbeddings"]);

  // Dynamic model lists per provider
  const [ollamaModels, setOllamaModels] = useState([]);
  const [geminiModels, setGeminiModels] = useState(GEMINI_MODELS);
  const [openaiModels, setOpenaiModels] = useState(OPENAI_MODELS);

  const [isOllamaOnline, setIsOllamaOnline] = useState(false);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  // Attached context chips (@file, @table, @editor, @result, @cluster)
  const [attachedContexts, setAttachedContexts] = useState([]);
  const dismissedFileIdRef = useRef(null);
  const [workspaceCtx, setWorkspaceCtx] = useState(() => {
    try {
      return {
        workspaceMode: localStorage.getItem("livy-workspace-mode") || "sql",
        selectedDashboardId: localStorage.getItem("livy-selected-dashboard-id") || null,
        showDashboardWelcome: localStorage.getItem("livy-dashboards-show-welcome") === "true",
      };
    } catch {
      return { workspaceMode: "sql", selectedDashboardId: null, showDashboardWelcome: false };
    }
  });

  useEffect(() => {
    const onWorkspaceChanged = (e) => {
      if (e?.detail) {
        setWorkspaceCtx((prev) => ({
          ...prev,
          workspaceMode: e.detail.workspaceMode || "sql",
          selectedDashboardId: e.detail.selectedDashboardId || null,
        }));
      }
    };
    const onWelcomeChanged = (e) => {
      if (e?.detail && typeof e.detail.showWelcome === "boolean") {
        setWorkspaceCtx((prev) => ({
          ...prev,
          showDashboardWelcome: e.detail.showWelcome,
        }));
      }
    };
    window.addEventListener("livy-workspace-context-changed", onWorkspaceChanged);
    window.addEventListener("livy-dashboard-welcome-changed", onWelcomeChanged);
    return () => {
      window.removeEventListener("livy-workspace-context-changed", onWorkspaceChanged);
      window.removeEventListener("livy-dashboard-welcome-changed", onWelcomeChanged);
    };
  }, []);

  // Auto-attach currently active editor file or active dashboard JSON (VS Code Copilot behavior).
  // On the Dashboards Welcome screen (or Dashboards mode with no dashboard selected), clear any
  // auto-attached SQL tab so unrelated editor context is never dragged into dashboard prompts.
  useEffect(() => {
    const inDashboardsMode = workspaceCtx.workspaceMode === "dashboards";
    const activeDashboard =
      inDashboardsMode && !workspaceCtx.showDashboardWelcome && workspaceCtx.selectedDashboardId
        ? (sqlFiles?.files || []).find((f) => f.id === workspaceCtx.selectedDashboardId)
        : null;

    if (inDashboardsMode && !activeDashboard) {
      setAttachedContexts((prev) => {
        const next = prev.filter((c) => !c.isAutoAttached);
        return next.length === prev.length ? prev : next;
      });
      return;
    }

    const active = inDashboardsMode ? activeDashboard : sqlFiles?.activeFile;
    if (!active || !active.id || active.id === "settings" || active.isSpecial) {
      return;
    }

    // Reset dismissed ref if active file changed to a different file
    if (dismissedFileIdRef.current && dismissedFileIdRef.current !== active.id) {
      dismissedFileIdRef.current = null;
    }

    if (dismissedFileIdRef.current === active.id) {
      return;
    }

    const fileCtxId = `file_${active.id}`;

    setAttachedContexts((prev) => {
      // If this file is already attached, no-op
      if (prev.some((c) => c.id === fileCtxId || c.fileId === active.id)) {
        return prev;
      }
      // Replace any previous auto-attached file with the current active file
      const filtered = prev.filter((c) => !c.isAutoAttached);
      return [
        {
          id: fileCtxId,
          fileId: active.id,
          type: "file",
          label: active.name,
          name: active.name,
          isAutoAttached: true,
        },
        ...filtered,
      ];
    });
  }, [
    sqlFiles?.activeFile?.id,
    sqlFiles?.activeFile?.name,
    sqlFiles?.files,
    workspaceCtx.workspaceMode,
    workspaceCtx.selectedDashboardId,
    workspaceCtx.showDashboardWelcome,
  ]);

  useEffect(() => {
    const onOpenWithContext = (e) => {
      const ctx = e?.detail?.context;
      if (!ctx?.id) return;
      setAttachedContexts((prev) => {
        if (prev.some((c) => c.id === ctx.id)) return prev;
        return [...prev, ctx];
      });
    };
    window.addEventListener("livy-open-copilot-with-context", onOpenWithContext);
    return () => window.removeEventListener("livy-open-copilot-with-context", onOpenWithContext);
  }, []);

  const addAttachedContext = useCallback((item) => {
    if (!item || !item.id) return;
    setAttachedContexts((prev) => {
      if (prev.some((c) => c.id === item.id)) return prev;
      return [...prev, item];
    });
  }, []);

  const removeAttachedContext = useCallback((id) => {
    setAttachedContexts((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target?.fileId) {
        dismissedFileIdRef.current = target.fileId;
      }
      return prev.filter((c) => c.id !== id);
    });
  }, []);

  const clearAttachedContexts = useCallback(() => {
    setAttachedContexts([]);
  }, []);

  const setAgentMode = useCallback(
    (mode) => {
      updateSetting("ai.agentMode", mode);
    },
    [updateSetting]
  );

  // Active model depending on provider
  const activeModel =
    provider === "gemini"
      ? settings["ai.geminiModel"] || "gemini-3.8-flash"
      : provider === "openai"
      ? settings["ai.openaiModel"] || "gpt-4o-mini"
      : provider === "custom"
      ? customModel || "default"
      : settings["ai.defaultModel"] || "nemotron-3-nano:4b";

  // Resolved list of models
  const availableModels =
    provider === "gemini"
      ? geminiModels.map((m) => ({ name: m.id || m.name, model: m.id || m.model, displayName: m.name, supportsTools: m.supportsTools ?? true }))
      : provider === "openai"
      ? openaiModels.map((m) => ({ name: m.id || m.name, model: m.id || m.model, displayName: m.name, supportsTools: m.supportsTools ?? true }))
      : provider === "custom"
      ? [{ name: customModel || "default", model: customModel || "default", displayName: customModel || "default", supportsTools: true }]
      : ollamaModels;

  // Status indicator
  const isOnline =
    provider === "gemini"
      ? Boolean(geminiApiKey.trim())
      : provider === "openai"
      ? Boolean(openaiApiKey.trim())
      : provider === "custom"
      ? true
      : isOllamaOnline;

  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CHAT_HISTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const nonWelcome = parsed.filter((m) => m && m.id !== "welcome");
          if (nonWelcome.length > 0) return nonWelcome;
        }
      }
    } catch {}
    const initialEngine = livyContext?.isDuckDB
      ? "duckdb"
      : livyContext?.isDoris
      ? "doris"
      : (sqlFiles?.activeFile?.engine || (sqlFiles?.dorisMode ? "doris" : "spark"));
    const initialDb = livyContext?.isDuckDB
      ? (livyContext?.activeHost?.database || schemaContext?.databases?.[0] || "default")
      : livyContext?.isDoris
      ? (livyContext?.activeHost?.database || settings["doris.defaultDatabase"] || schemaContext?.databases?.[0] || "")
      : (livyContext?.activeHost?.database || schemaContext?.databases?.[0] || "default");
    return [createWelcomeMessage(initialEngine, initialDb)];
  });

  const [isStreaming, setIsStreaming] = useState(false);
  const [isWarmingUp, setIsWarmingUp] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const [activeTool, setActiveTool] = useState(null);

  const abortControllerRef = useRef(null);

  // Persist chat messages to localStorage (last 30 turns)
  useEffect(() => {
    try {
      const toSave = messages.slice(-30);
      localStorage.setItem(STORAGE_KEY_CHAT_HISTORY, JSON.stringify(toSave));
    } catch {}
  }, [messages]);

  // Determine active engine (duckdb, doris, or spark) and active database
  const activeEngine = livyContext?.isDuckDB
    ? "duckdb"
    : livyContext?.isDoris
    ? "doris"
    : (sqlFiles?.activeFile?.engine || (sqlFiles?.dorisMode ? "doris" : "spark"));

  const activeDatabase = livyContext?.isDuckDB
    ? (livyContext?.activeHost?.database || schemaContext?.databases?.[0] || "main")
    : livyContext?.isDoris
    ? (livyContext?.activeHost?.database || settings["doris.defaultDatabase"] || schemaContext?.databases?.[0] || "")
    : (livyContext?.activeHost?.database || schemaContext?.databases?.[0] || "default");

  // Fetch models dynamically depending on selected provider
  const refreshModels = useCallback(async () => {
    setIsCheckingHealth(true);

    if (provider === "ollama") {
      const health = await checkOllamaHealth(hostUrl);
      setIsOllamaOnline(health.ok);
      if (health.ok) {
        const { models } = await fetchOllamaModels(hostUrl);
        setOllamaModels(models);
        if (models.length > 0) {
          const current = settings["ai.defaultModel"];
          const exists = models.some((m) => m.model === current || m.name === current || m.id === current);
          if (!exists) {
            updateSetting("ai.defaultModel", models[0].model || models[0].id || models[0].name);
          }
        }
      } else {
        setOllamaModels([]);
      }
    } else if (provider === "gemini") {
      if (geminiApiKey.trim()) {
        const res = await fetchGeminiModels(geminiApiKey);
        if (res.ok && res.models.length > 0) {
          setGeminiModels(res.models);
          const current = settings["ai.geminiModel"];
          const exists = res.models.some((m) => m.id === current || m.name === current);
          if (!exists || current === "gemini-2.0-flash") {
            const first = res.models[0].id;
            updateSetting("ai.geminiModel", first);
          }
        }
      }
    } else if (provider === "openai") {
      if (openaiApiKey.trim()) {
        const res = await fetchOpenAiModels(openaiApiKey);
        if (res.ok && res.models.length > 0) {
          setOpenaiModels(res.models);
          const current = settings["ai.openaiModel"];
          const exists = res.models.some((m) => m.id === current || m.name === current);
          if (!exists) {
            updateSetting("ai.openaiModel", res.models[0].id);
          }
        }
      }
    }

    setIsCheckingHealth(false);
  }, [provider, hostUrl, geminiApiKey, openaiApiKey, settings, updateSetting]);

  // Models are fetched lazily when AiChatPanel or AiSettingsManager mounts
  // (avoids calling /api/tags, Gemini, or OpenAI model endpoints when AI Chat is unused).

  // Set provider helper
  const setProvider = useCallback(
    (newProvider) => {
      updateSetting("ai.provider", newProvider);
    },
    [updateSetting]
  );

  // Set model helper
  const setModel = useCallback(
    (modelName) => {
      if (provider === "gemini") {
        updateSetting("ai.geminiModel", modelName);
      } else if (provider === "openai") {
        updateSetting("ai.openaiModel", modelName);
      } else if (provider === "custom") {
        updateSetting("ai.customModel", modelName);
      } else {
        updateSetting("ai.defaultModel", modelName);
      }
    },
    [provider, updateSetting]
  );

  // Stop active streaming generation
  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setActiveTool(null);
  }, []);

  // Clear chat history
  const clearChat = useCallback(() => {
    stopGeneration();
    dismissedFileIdRef.current = null;
    setAttachedContexts((prev) => prev.filter((c) => c.isAutoAttached));
    setMessages([createWelcomeMessage(activeEngine, activeDatabase)]);
    try {
      localStorage.removeItem(STORAGE_KEY_CHAT_HISTORY);
    } catch {}
    clearMemory().catch(() => {});
    setStreamingContent("");
    setStreamingReasoning("");
    setActiveTool(null);
    setIsWarmingUp(false);
  }, [stopGeneration, activeEngine, activeDatabase]);

  // Resolves attached context chips into formatted prompt text
  const resolveContextPayload = useCallback((contextsToResolve) => {
    if (!contextsToResolve || contextsToResolve.length === 0) return "";
    const sections = [];

    for (const ctx of contextsToResolve) {
      if (ctx.type === "file") {
        const file = (sqlFiles?.files || []).find(
          (f) => f.id === ctx.id || f.id === ctx.fileId || f.name === ctx.name || f.name === ctx.label
        );
        if (file && file.content) {
          const content = file.content.length > 3500 ? file.content.slice(0, 3500) + "\n...[truncated]" : file.content;
          sections.push(`### Pinned File: ${file.name}\n\`\`\`sql\n${content}\n\`\`\``);
        }
      } else if (ctx.type === "datafile") {
        const tbl = ctx.tableName ? ` (DuckDB table: \`${ctx.tableName}\`)` : "";
        sections.push(
          `### Pinned Dataset: ${ctx.name}${tbl}\nFormat: ${ctx.format || "csv"}`
        );
      } else if (ctx.type === "table") {
        const tableName = ctx.name || ctx.label;
        const activeDb =
          livyContext?.activeHost?.database ||
          schemaContext?.databases?.[0] ||
          (livyContext?.isDuckDB ? "default" : livyContext?.isDoris ? "" : "default");
        const tableSchema = schemaContext?.columns?.[`${activeDb}.${tableName}`] || schemaContext?.schemas?.[activeDb]?.[tableName];
        if (Array.isArray(tableSchema) && tableSchema.length > 0) {
          const cols = tableSchema.map((c) => `${c.name || c.COLUMN_NAME} (${c.type || c.DATA_TYPE})`).join(", ");
          sections.push(`### Pinned Table: ${tableName} (Database: ${activeDb})\nColumns: ${cols}`);
        } else {
          sections.push(`### Pinned Table: ${tableName} (Database: ${activeDb})`);
        }
      } else if (ctx.type === "editor") {
        const editorText = editorRef?.current?.getSelection?.() || sqlFiles?.activeFile?.content || "";
        if (editorText) {
          const content = editorText.length > 3500 ? editorText.slice(0, 3500) + "\n...[truncated]" : editorText;
          sections.push(`### Pinned Active Editor / Selection (${sqlFiles?.activeFile?.name || "Editor"}):\n\`\`\`sql\n${content}\n\`\`\``);
        }
      } else if (ctx.type === "result") {
        const activeRes = sqlFiles?.activeResult;
        if (activeRes) {
          if (activeRes.status === "error") {
            sections.push(`### Pinned Query Error:\n${activeRes.error || "Execution failed"}`);
          } else {
            const rows = activeRes.data?.["application/json"]?.data || [];
            const sample = rows.slice(0, 5);
            sections.push(`### Pinned Query Results (${rows.length} rows):\n\`\`\`json\n${JSON.stringify(sample, null, 2)}\n\`\`\``);
          }
        }
      } else if (ctx.type === "inspector" && ctx.content) {
        sections.push(String(ctx.content));
      } else if (ctx.type === "cluster") {
        const activeDb =
          livyContext?.activeHost?.database ||
          schemaContext?.databases?.[0] ||
          (livyContext?.isDuckDB ? "default" : livyContext?.isDoris ? "" : "default");
        sections.push(
          `### Pinned Cluster Context:\nEngine: ${activeEngine}\nDatabase: ${activeDb || "N/A"}\nHost: ${livyContext?.activeHost?.url || (activeEngine === "duckdb" ? "in-browser://duckdb-wasm" : "N/A")}`
        );
      }
    }

    return sections.join("\n\n");
  }, [sqlFiles, schemaContext, livyContext, editorRef, activeEngine]);

  // Send a message and trigger the agent loop
  const sendMessage = useCallback(
    async (text, overrideContexts = null, options = {}) => {
      const userText = String(text || "").trim();
      if (!userText || isStreaming) return;
      const excludeMessageId = options?.excludeMessageId || null;

      const currentContexts = overrideContexts || attachedContexts;
      const pinnedContext = resolveContextPayload(currentContexts);
      if (!overrideContexts) {
        // Retain the active editor file context for follow-up turns (VS Code behavior)
        setAttachedContexts((prev) =>
          prev.filter((c) => c.isAutoAttached && c.fileId === sqlFiles?.activeFile?.id)
        );
      }

      const userMessage = {
        id: uuidv4(),
        role: "user",
        content: userText,
        contextBadges: currentContexts.map((c) => ({
          id: c.id,
          type: c.type,
          label: c.label || c.name,
        })),
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, userMessage]);
      setIsStreaming(true);
      setIsWarmingUp(false);
      setStreamingContent("");
      setStreamingReasoning("");
      setActiveTool(null);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Check if selected model supports tools
      const currentModelObj = availableModels.find(
        (m) => m.name === activeModel || m.model === activeModel || m.id === activeModel
      );
      const supportsTools = currentModelObj?.supportsTools ?? true;

      // Check compute reachability live (shared helper)
      const { isComputeOffline, offlineReason } = getComputeStatus({
        activeEngine,
        livyContext,
      });

      // Build context bridge
      const runnerContext = {
        sqlFiles,
        livyContext,
        schemaContext,
        editorRef,
        activeEngine,
        agentMode,
        pinnedContext,
        isComputeOffline,
        offlineReason,
      };

      // Hybrid Vector Memory or Anchor + Sliding Window Conversation History
      const validRawMessages = messages.filter(
        (m) => m.id !== "welcome" && m.id !== excludeMessageId && !m.isError && m.content
      );
      const validHistory = validRawMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      let historyPayload = [];
      const MAX_HISTORY = 16;

      if (memoryMode === "hybrid-vector" && validRawMessages.length > 8) {
        const anchorHead = validRawMessages.slice(0, 2);
        const recentTail = validRawMessages.slice(-6);
        const excludeIds = new Set([...anchorHead, ...recentTail].map((m) => m.id));

        let retrievedDocs = [];
        try {
          const queryEmbedding = semanticEmbeddings
            ? await generateEmbedding(userText, true)
            : null;
          retrievedDocs = await searchMemory(userText, {
            topK: 4,
            excludeIds,
            queryEmbedding,
            embeddingModel: semanticEmbeddings ? SEMANTIC_EMBEDDING_MODEL : null,
          });
        } catch {
          retrievedDocs = [];
        }

        const toMsg = (m) => ({ role: m.role, content: m.content });
        if (retrievedDocs.length > 0) {
          const retrievedContext = retrievedDocs
            .map((d) => `[Turn ${d.turnIndex + 1} - ${d.role}]: ${String(d.content).slice(0, 600)}`)
            .join("\n---\n");
          historyPayload = [
            ...anchorHead.map(toMsg),
            {
              role: "system",
              content: `[Relevant Earlier Conversation Context retrieved from browser memory]:\n${retrievedContext}`,
            },
            ...recentTail.map(toMsg),
          ];
        } else {
          const omittedCount = validRawMessages.length - anchorHead.length - recentTail.length;
          historyPayload = [
            ...anchorHead.map(toMsg),
            {
              role: "system",
              content: `[Note: ${omittedCount} intermediate conversation messages omitted for brevity. First conversation turn and recent context are preserved.]`,
            },
            ...recentTail.map(toMsg),
          ];
        }
      } else if (validHistory.length <= MAX_HISTORY) {
        historyPayload = validHistory;
      } else {
        const anchorHead = validHistory.slice(0, 2);
        const recentTail = validHistory.slice(-(MAX_HISTORY - 3));
        const omittedCount = validHistory.length - 2 - recentTail.length;
        const bridgeNotice = {
          role: "system",
          content: `[Note: ${omittedCount} intermediate conversation messages omitted for brevity. First conversation turn (genesis) and recent context are preserved above and below.]`,
        };
        historyPayload = [...anchorHead, bridgeNotice, ...recentTail];
      }

      let accumulatedText = "";
      let accumulatedReasoning = "";

      try {
        const result = await runAgentConversation({
          provider,
          hostUrl,
          geminiApiKey,
          openaiApiKey,
          customUrl,
          customApiKey,
          model: activeModel,
          prompt: userText,
          supportsTools,
          history: historyPayload,
          context: runnerContext,
          ollamaThinking,
          onChunk: (chunk) => {
            accumulatedText += chunk;
            setStreamingContent((prev) => prev + chunk);
          },
          onReasoningChunk: (rChunk) => {
            accumulatedReasoning += rChunk;
            setStreamingReasoning((prev) => prev + rChunk);
          },
          onToolCall: (toolCallInfo) => {
            setActiveTool(toolCallInfo);
          },
          onWarmingUp: (status) => {
            setIsWarmingUp(status);
          },
          signal: controller.signal,
        });

        const assistantMessage = {
          id: uuidv4(),
          role: "assistant",
          content: result.content || accumulatedText,
          reasoning: result.reasoning || accumulatedReasoning,
          toolResults: result.toolResults,
          actionCards: result.actionCards,
          timestamp: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantMessage]);

        // Index completed turn into browser IndexedDB vector store asynchronously (zero streaming latency)
        const turnBaseIndex = validRawMessages.length;
        (async () => {
          try {
            const [uEmb, aEmb] = semanticEmbeddings
              ? await Promise.all([
                  generateEmbedding(userMessage.content, true),
                  generateEmbedding(assistantMessage.content, true),
                ])
              : [null, null];
            await upsertMessageVector({
              id: userMessage.id,
              turnIndex: turnBaseIndex,
              role: "user",
              content: userMessage.content,
              timestamp: userMessage.timestamp,
              embedding: uEmb,
              embeddingModel: uEmb ? SEMANTIC_EMBEDDING_MODEL : null,
            });
            if (assistantMessage.content) {
              await upsertMessageVector({
                id: assistantMessage.id,
                turnIndex: turnBaseIndex + 1,
                role: "assistant",
                content: assistantMessage.content,
                timestamp: assistantMessage.timestamp,
                embedding: aEmb,
                embeddingModel: aEmb ? SEMANTIC_EMBEDDING_MODEL : null,
              });
            }
          } catch {
            // Non-fatal background indexing error
          }
        })();
      } catch (err) {
        if (err.name === "AbortError") {
          console.log("[AiContext] User aborted generation");
          if (accumulatedText.trim()) {
            setMessages((prev) => [
              ...prev,
              {
                id: uuidv4(),
                role: "assistant",
                content: `${accumulatedText}\n\n*(Generation stopped)*`,
                reasoning: accumulatedReasoning,
                timestamp: new Date().toISOString(),
              },
            ]);
          }
        } else {
          console.error("[AiContext] Agent error:", err);
          let helpHint = "";
          if (provider === "gemini") {
            helpHint = "Please make sure your Google GenAI API key is valid in Copilot settings.";
          } else if (provider === "ollama") {
            helpHint = `Please verify Ollama is running at ${hostUrl} and model '${activeModel}' is installed.`;
          }

          const errorMessage = {
            id: uuidv4(),
            role: "assistant",
            content: `⚠️ **Agent Error (${provider.toUpperCase()})**: ${err.message}\n\n${helpHint}`,
            isError: true,
            timestamp: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, errorMessage]);
        }
      } finally {
        setIsStreaming(false);
        setIsWarmingUp(false);
        setActiveTool(null);
        abortControllerRef.current = null;
      }
    },
    [
      isStreaming,
      availableModels,
      activeModel,
      messages,
      sqlFiles,
      livyContext,
      schemaContext,
      editorRef,
      activeEngine,
      agentMode,
      attachedContexts,
      resolveContextPayload,
      provider,
      hostUrl,
      geminiApiKey,
      openaiApiKey,
      customUrl,
      customApiKey,
      ollamaThinking,
      memoryMode,
      semanticEmbeddings,
    ]
  );

  // 1-Click retry for failed messages
  const retryLastMessage = useCallback(
    (failedMessageId) => {
      let promptToRetry = "";
      if (failedMessageId) {
        const idx = messages.findIndex((m) => m.id === failedMessageId);
        if (idx > 0 && messages[idx - 1]?.role === "user") {
          promptToRetry = messages[idx - 1].content;
          setMessages((prev) => prev.filter((m) => m.id !== failedMessageId));
        }
      }
      if (!promptToRetry) {
        const lastUser = [...messages].reverse().find((m) => m.role === "user");
        promptToRetry = lastUser?.content || "";
      }
      if (promptToRetry) {
        sendMessage(promptToRetry, null, { excludeMessageId: failedMessageId });
      }
    },
    [messages, sendMessage]
  );

  // Execute action card from chat UI
  const handleActionCard = useCallback(
    (actionType, sql, cardIndex, messageId) => {
      if (!sql) return;

      switch (actionType) {
        case "run": {
          if (editorRef?.current?.runSql) {
            editorRef.current.runSql(sql);
          } else {
            // Direct execution fallback when no editor is mounted (e.g. Welcome Screen active)
            executeSubAgentTool(
              "run_query",
              { sql },
              {
                sqlFiles,
                livyContext,
                schemaContext,
                editorRef,
                activeEngine,
              }
            );
          }
          break;
        }
        case "new_tab": {
          // Check if an existing open tab already contains this exact query
          const existingFile = (sqlFiles?.files || []).find(
            (f) => f.content && f.content.trim() === sql.trim()
          );

          if (existingFile) {
            sqlFiles.setActiveTab?.(existingFile.id);
            sqlFiles.openFile?.(existingFile.id);
          } else {
            const name = `Query_${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.sql`;
            sqlFiles?.addFile({ name, content: sql });
          }

          // Mark action card as opened in message state for persistence
          if (messageId != null && cardIndex != null) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      openedCards: {
                        ...(m.openedCards || {}),
                        [cardIndex]: true,
                      },
                    }
                  : m
              )
            );
          }
          break;
        }
        case "insert": {
          if (editorRef?.current?.insertText) {
            editorRef.current.insertText(sql);
          } else if (sqlFiles?.activeTabId) {
            const current = sqlFiles.activeFile?.content || "";
            sqlFiles.updateContent(
              sqlFiles.activeTabId,
              current ? `${current}\n\n${sql}` : sql
            );
          }
          break;
        }
        default:
          break;
      }
    },
    [editorRef, sqlFiles, livyContext, schemaContext, activeEngine]
  );

  const providerLabel =
    provider === "gemini"
      ? "Google GenAI (Gemini)"
      : provider === "openai"
      ? "OpenAI"
      : provider === "custom"
      ? "Custom API"
      : "Local Ollama";

  const activeModelObj = availableModels.find(
    (m) => m.name === activeModel || m.model === activeModel || m.id === activeModel
  );
  const activeModelLabel = activeModelObj?.displayName || activeModelObj?.name || activeModel || "Default Model";

  const value = {
    provider,
    providerLabel,
    setProvider,
    hostUrl,
    setHostUrl: (url) => updateSetting("ai.hostUrl", url),
    geminiApiKey,
    openaiApiKey,
    setGeminiApiKey: (key) => updateSetting("ai.geminiApiKey", key),
    setOpenaiApiKey: (key) => updateSetting("ai.openaiApiKey", key),
    activeModel,
    activeModelLabel,
    setActiveModel: setModel,
    availableModels,
    isOnline,
    isCheckingHealth,
    refreshModels,
    messages,
    activeEngine,
    activeDatabase,
    agentMode,
    setAgentMode,
    attachedContexts,
    addAttachedContext,
    removeAttachedContext,
    clearAttachedContexts,
    isStreaming,
    isWarmingUp,
    streamingContent,
    streamingReasoning,
    activeTool,
    ollamaThinking,
    setOllamaThinking,
    sendMessage,
    retryLastMessage,
    stopGeneration,
    clearChat,
    handleActionCard,
  };

  return <AiContext.Provider value={value}>{children}</AiContext.Provider>;
}

export function useAi() {
  const ctx = useContext(AiContext);
  if (!ctx) throw new Error("useAi must be used within AiProvider");
  return ctx;
}
