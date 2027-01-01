import { useState, useEffect } from "react";
import { X, Play, Loader2, CheckCircle2, AlertCircle, History } from "lucide-react";
import Editor from "@monaco-editor/react";
import { format as formatSql } from "sql-formatter";
import { v4 as uuidv4 } from "uuid";
import { WIDGET_TYPES, inferWidgetMapping } from "../../utils/dashboardSchema";
import { runDashboardWidgetQuery } from "../../utils/dashboardRunner";
import { useLivy } from "../../context/LivyContext";
import { listInstalledMaps } from "../../utils/geoMapRegistry";
import GeoMapManagerModal from "./GeoMapManagerModal";
import WidgetTypePicker from "./WidgetTypePicker";
import {
  ensureStandaloneSqlProviders,
  setSqlDialectOverride,
} from "../../utils/sqlLanguageProviders";

function formatWidgetSql(rawSql, engine = "auto") {
  const trimmed = String(rawSql || "").trim();
  if (!trimmed) return rawSql;
  const lang =
    engine === "duckdb"
      ? "duckdb"
      : engine === "doris"
      ? "mysql"
      : engine === "spark"
      ? "spark"
      : "sql";
  try {
    return formatSql(trimmed, {
      language: lang,
      tabWidth: 2,
      keywordCase: "upper",
    });
  } catch {
    try {
      return formatSql(trimmed, {
        language: "sql",
        tabWidth: 2,
        keywordCase: "upper",
      });
    } catch {
      return rawSql;
    }
  }
}

export default function WidgetEditorModal({
  isOpen,
  widget,
  parameters = {},
  timeRange = null,
  onClose,
  onSave,
}) {
  const { hosts, activeHost, sessionId, sessionState } = useLivy();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saveCheckpoint, setSaveCheckpoint] = useState(false);
  const [checkpointMsg, setCheckpointMsg] = useState("");
  const [type, setType] = useState("bar");
  const [sql, setSql] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [engine, setEngine] = useState("auto");

  useEffect(() => {
    if (!isOpen) {
      setSqlDialectOverride(null);
      return;
    }
    const resolved =
      engine && engine !== "auto"
        ? engine
        : activeHost?.type || activeHost?.engine || "duckdb";
    setSqlDialectOverride(resolved);
    return () => setSqlDialectOverride(null);
  }, [isOpen, engine, activeHost?.type, activeHost?.engine]);
  const [database, setDatabase] = useState("");
  const [colSpan, setColSpan] = useState(2);
  const [xField, setXField] = useState("");
  const [yFieldsText, setYFieldsText] = useState("");
  const [valueField, setValueField] = useState("");
  const [deltaField, setDeltaField] = useState("");
  const [yFieldSingle, setYFieldSingle] = useState("");
  const [labelField, setLabelField] = useState("");
  const [edgeLabelField, setEdgeLabelField] = useState("");
  const [sourceImageField, setSourceImageField] = useState("");
  const [targetImageField, setTargetImageField] = useState("");
  const [sourceCategoryField, setSourceCategoryField] = useState("");
  const [targetCategoryField, setTargetCategoryField] = useState("");
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [mapName, setMapName] = useState("");
  const [mapManagerOpen, setMapManagerOpen] = useState(false);
  const [installedMaps, setInstalledMaps] = useState([]);
  const [gaugeMin, setGaugeMin] = useState(0);
  const [gaugeMax, setGaugeMax] = useState(100);
  const [gaugeSuffix, setGaugeSuffix] = useState("%");
  const [clockTimezone, setClockTimezone] = useState("");
  // Text Marquee & Digital Display states
  const [tdText, setTdText] = useState("LIVY UI • LIVE ANALYTICS TICKER");
  const [tdAnimation, setTdAnimation] = useState("scroll_left");
  const [tdFontStyle, setTdFontStyle] = useState("mono");
  const [tdDisplayStyle, setTdDisplayStyle] = useState("seven_segment");
  const [tdDisplayMode, setTdDisplayMode] = useState("clock");
  const [tdSize, setTdSize] = useState(28);
  const [tdSpeedSec, setTdSpeedSec] = useState(18);
  const [tdColor, setTdColor] = useState("#34d399");
  const [tdBgColor, setTdBgColor] = useState("#090d16");
  const [tdLabel, setTdLabel] = useState("");
  const [tdPauseOnHover, setTdPauseOnHover] = useState(true);
  const [tdNeonGlow, setTdNeonGlow] = useState(false);
  const [tdAutoFit, setTdAutoFit] = useState(true);
  const [tdShowGhost, setTdShowGhost] = useState(true);

  // Grafana-style Stat / KPI config
  const [statValueSize, setStatValueSize] = useState("xl");
  const [statAlign, setStatAlign] = useState("left");
  const [statPrefix, setStatPrefix] = useState("");
  const [statSuffix, setStatSuffix] = useState("");
  const [statColorMode, setStatColorMode] = useState("value");
  const [statBaseColor, setStatBaseColor] = useState("default");
  const [statThresholds, setStatThresholds] = useState([]);

  // Countdown widget config
  const [cdTargetField, setCdTargetField] = useState("target_ts");
  const [cdRemainingField, setCdRemainingField] = useState("remaining_sec");
  const [cdActiveMessage, setCdActiveMessage] = useState("After {time} you can leave office");
  const [cdCompletedMessage, setCdCompletedMessage] = useState("Target hours achieved — you can leave office now!");
  const [cdNotifyTitle, setCdNotifyTitle] = useState("");
  const [cdEnableNotification, setCdEnableNotification] = useState(true);
  const [cdEnableSound, setCdEnableSound] = useState(false);

  // Interactive Quiz widget config
  const [quizMode, setQuizMode] = useState("study");
  const [quizPassScore, setQuizPassScore] = useState(72);
  const [quizTimerMinutes, setQuizTimerMinutes] = useState(0);
  const [quizShuffleQuestions, setQuizShuffleQuestions] = useState(false);
  const [quizShuffleOptions, setQuizShuffleOptions] = useState(false);
  const [quizShowExplanation, setQuizShowExplanation] = useState(true);
  const [quizAllowRetry, setQuizAllowRetry] = useState(true);
  const [quizStorageKey, setQuizStorageKey] = useState("");
  const [quizIdField, setQuizIdField] = useState("question_id");
  const [quizDomainField, setQuizDomainField] = useState("domain");
  const [quizDifficultyField, setQuizDifficultyField] = useState("difficulty");
  const [quizQuestionField, setQuizQuestionField] = useState("scenario");
  const [quizOptionsFieldsText, setQuizOptionsFieldsText] = useState("option_a, option_b, option_c, option_d");
  const [quizCorrectField, setQuizCorrectField] = useState("correct_option");
  const [quizExplanationField, setQuizExplanationField] = useState("explanation");
  const [quizTagsField, setQuizTagsField] = useState("services");

  // Custom Form widget config
  const [formMode, setFormMode] = useState("parameters");
  const [formSubmitLabel, setFormSubmitLabel] = useState("Apply Filters");
  const [formResetLabel, setFormResetLabel] = useState("Reset");
  const [formAutoRun, setFormAutoRun] = useState(true);
  const [formColumns, setFormColumns] = useState("auto");
  const [formButtonAlign, setFormButtonAlign] = useState("right");
  const [formShowReset, setFormShowReset] = useState(true);
  const [formFields, setFormFields] = useState([]);

  // File Upload widget config
  const [uploadTargetTable, setUploadTargetTable] = useState("");
  const [uploadTargetParam, setUploadTargetParam] = useState("");
  const [uploadAcceptedExt, setUploadAcceptedExt] = useState(
    ".xlsx,.xls,.csv,.tsv,.parquet,.json,.ndjson,.jsonl,.duckdb,.db,.pcap,.pcapng"
  );
  const [uploadHelperText, setUploadHelperText] = useState("");
  const [uploadAutoRun, setUploadAutoRun] = useState(true);
  const [uploadMode, setUploadMode] = useState("replace");
  const [uploadMergeKey, setUploadMergeKey] = useState("");
  const [uploadParser, setUploadParser] = useState("auto");
  const [uploadParserOptions, setUploadParserOptions] = useState({});
  const [customMappingJson, setCustomMappingJson] = useState("{}");
  const [reelAspectRatio, setReelAspectRatio] = useState("auto");
  const [reelObjectFit, setReelObjectFit] = useState("contain");
  const [searchConfigJson, setSearchConfigJson] = useState("{}");

  // HTTPFS Data Source widget config
  const [httpfsUrl, setHttpfsUrl] = useState("");
  const [httpfsTargetTable, setHttpfsTargetTable] = useState("httpfs_table");
  const [httpfsFormat, setHttpfsFormat] = useState("auto");
  const [httpfsCacheTtlSec, setHttpfsCacheTtlSec] = useState(3600);
  const [httpfsJsonArrayPath, setHttpfsJsonArrayPath] = useState("");
  const [httpfsPaginationMode, setHttpfsPaginationMode] = useState("none");
  const [httpfsPageSize, setHttpfsPageSize] = useState(100);
  const [httpfsMaxPages, setHttpfsMaxPages] = useState(1);
  const [httpfsAutoRun, setHttpfsAutoRun] = useState(true);
  const [inspectorSources, setInspectorSources] = useState("");
  const [inspectorFormat, setInspectorFormat] = useState("auto");
  const [inspectorTargetName, setInspectorTargetName] = useState("dashboard.inspected_data");
  const [inspectorUnionByName, setInspectorUnionByName] = useState(false);
  const [inspectorSampleLimit, setInspectorSampleLimit] = useState(50);
  const [inspectorProfileLimit, setInspectorProfileLimit] = useState(10000);
  const [dataSourceDefaultMode, setDataSourceDefaultMode] = useState("upload");

  const [previewResult, setPreviewResult] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(widget?.title || "New Widget");
    setDescription(widget?.description || "");
    setType(widget?.type || "bar");
    const initialType = widget?.type || "bar";
    const initialEngine = widget?.compute?.engine || "auto";
    const rawSql = widget
      ? String(widget.sql || "")
      : initialType === "text_marquee" || initialType === "digital_display"
      ? ""
      : "SELECT 1 AS category, 100 AS value";
    setSql(rawSql ? formatWidgetSql(rawSql, initialEngine) : rawSql);
    setMarkdown(widget?.markdown || "### Notes\nWrite markdown here.");
    setEngine(widget?.compute?.engine || "auto");
    setDatabase(widget?.compute?.database || "");
    setColSpan(widget?.layout?.colSpan || (widget?.type === "kpi" || widget?.type === "stat" ? 1 : 2));
    setXField(widget?.mapping?.xField || "");
    setYFieldsText(
      Array.isArray(widget?.mapping?.yFields) ? widget.mapping.yFields.join(", ") : ""
    );
    setValueField(widget?.mapping?.valueField || "");
    setDeltaField(widget?.mapping?.deltaField || "");
    setYFieldSingle(widget?.mapping?.yField || "");
    setLabelField(widget?.mapping?.labelField || "");
    setEdgeLabelField(widget?.mapping?.edgeLabelField || "");
    setSourceImageField(widget?.mapping?.sourceImageField || "");
    setTargetImageField(widget?.mapping?.targetImageField || "");
    setSourceCategoryField(widget?.mapping?.sourceCategoryField || "");
    setTargetCategoryField(widget?.mapping?.targetCategoryField || "");
    setShowEdgeLabels(widget?.mapping?.showEdgeLabels !== false);
    setMapName(widget?.mapping?.mapName || "");
    setInstalledMaps(listInstalledMaps());
    setGaugeMin(widget?.mapping?.min ?? 0);
    setGaugeMax(widget?.mapping?.max ?? 100);
    setGaugeSuffix(widget?.mapping?.suffix ?? "%");
    setClockTimezone(widget?.mapping?.timezone || "");
    setTdText(widget?.mapping?.text || "LIVY UI • LIVE ANALYTICS TICKER");
    setTdAnimation(widget?.mapping?.animation || "scroll_left");
    setTdFontStyle(widget?.mapping?.fontStyle || "mono");
    setTdDisplayStyle(widget?.mapping?.displayStyle || "seven_segment");
    setTdDisplayMode(widget?.mapping?.mode || (widget?.sql ? "value" : "clock"));
    setTdSize(widget?.mapping?.fontSize ?? widget?.mapping?.digitSize ?? (widget?.type === "digital_display" ? 40 : 24));
    setTdSpeedSec(widget?.mapping?.speedSec ?? 18);
    setTdColor(widget?.mapping?.color || (widget?.type === "digital_display" ? "#f59e0b" : "#34d399"));
    setTdBgColor(widget?.mapping?.bgColor || "#090d16");
    setTdLabel(widget?.mapping?.label || "");
    setTdPauseOnHover(widget?.mapping?.pauseOnHover !== false);
    setTdNeonGlow(Boolean(widget?.mapping?.neonGlow));
    setTdAutoFit(widget?.mapping?.autoFit !== false);
    setTdShowGhost(widget?.mapping?.showGhostSegments !== false);

    setStatValueSize(widget?.mapping?.valueSize || "xl");
    setStatAlign(widget?.mapping?.align || "left");
    setStatPrefix(widget?.mapping?.prefix || "");
    setStatSuffix(widget?.mapping?.suffix || "");
    setStatColorMode(widget?.mapping?.colorMode || "value");
    setStatBaseColor(widget?.mapping?.baseColor || "default");
    setStatThresholds(
      Array.isArray(widget?.mapping?.thresholds)
        ? widget.mapping.thresholds.map((t) => ({
            value: t.value ?? "",
            color: t.color || "emerald",
          }))
        : []
    );

    setCdTargetField(widget?.mapping?.targetField || "target_ts");
    setCdRemainingField(widget?.mapping?.remainingSecondsField || "remaining_sec");
    setCdActiveMessage(widget?.mapping?.activeMessage || "After {time} you can leave office");
    setCdCompletedMessage(
      widget?.mapping?.completedMessage || "Target hours achieved — you can leave office now!"
    );
    setCdNotifyTitle(widget?.mapping?.notifyTitle || "");
    setCdEnableNotification(widget?.mapping?.enableNotification !== false);
    setCdEnableSound(Boolean(widget?.mapping?.enableSound));

    const qc = widget?.quizConfig || {};
    setQuizMode(qc.mode === "exam" ? "exam" : "study");
    setQuizPassScore(Number.isFinite(Number(qc.passScore)) ? Number(qc.passScore) : 72);
    setQuizTimerMinutes(Math.max(0, Number(qc.timerMinutes) || 0));
    setQuizShuffleQuestions(Boolean(qc.shuffleQuestions));
    setQuizShuffleOptions(Boolean(qc.shuffleOptions));
    setQuizShowExplanation(qc.showExplanationOnSubmit !== false);
    setQuizAllowRetry(qc.allowRetry !== false);
    setQuizStorageKey(qc.storageKey || "");
    setQuizIdField(widget?.mapping?.idField || "question_id");
    setQuizDomainField(widget?.mapping?.domainField || "domain");
    setQuizDifficultyField(widget?.mapping?.difficultyField || "difficulty");
    setQuizQuestionField(widget?.mapping?.questionField || "scenario");
    setQuizOptionsFieldsText(
      Array.isArray(widget?.mapping?.optionsFields) && widget.mapping.optionsFields.length > 0
        ? widget.mapping.optionsFields.join(", ")
        : "option_a, option_b, option_c, option_d"
    );
    setQuizCorrectField(widget?.mapping?.correctField || "correct_option");
    setQuizExplanationField(widget?.mapping?.explanationField || "explanation");
    setQuizTagsField(widget?.mapping?.tagsField || "services");

    const fc = widget?.formConfig || {};
    setFormMode(fc.mode === "sql_action" ? "sql_action" : "parameters");
    setFormSubmitLabel(fc.submitLabel || (fc.mode === "sql_action" ? "Submit" : "Apply Filters"));
    setFormResetLabel(fc.resetLabel || "Reset");
    setFormAutoRun(fc.autoRunDashboard !== false);
    setFormColumns(String(fc.columns || "auto"));
    setFormButtonAlign(fc.buttonAlign || "right");
    setFormShowReset(fc.showReset !== false);
    setFormFields(
      Array.isArray(fc.fields)
        ? fc.fields.map((f) => ({
            name: f.name || "",
            label: f.label || "",
            inputType: f.inputType || "text",
            colSpan: String(f.colSpan || "1"),
            defaultValue: f.defaultValue ?? "",
            optionsText: Array.isArray(f.options)
              ? f.options.map((o) => (typeof o === "object" ? o.value : o)).join(", ")
              : "",
            required: Boolean(f.required),
          }))
        : []
    );

    const uc = widget?.fileUploadConfig || {};
    setUploadTargetTable(uc.targetTable || "");
    setUploadTargetParam(uc.targetParam || "");
    setUploadAcceptedExt(
      uc.acceptedExtensions || ".xlsx,.xls,.csv,.tsv,.parquet,.json,.ndjson,.jsonl,.duckdb,.db"
    );
    setUploadHelperText(uc.helperText || "");
    setUploadAutoRun(uc.autoRunDashboard !== false);
    setUploadMode(
      uc.uploadMode === "merge"
        ? "merge"
        : uc.uploadMode === "append"
          ? "append"
          : "replace"
    );
    setUploadMergeKey(uc.mergeKey || "");
    setUploadParser(uc.parser || "auto");
    setUploadParserOptions(uc.parserOptions && typeof uc.parserOptions === "object" ? uc.parserOptions : {});
    setCustomMappingJson(JSON.stringify(widget?.mapping || {}, null, 2));
    setReelAspectRatio(widget?.mapping?.aspectRatio || "auto");
    setReelObjectFit(widget?.mapping?.objectFit === "cover" ? "cover" : "contain");
    setSearchConfigJson(JSON.stringify(widget?.searchConfig || {}, null, 2));

    const hc = widget?.httpfsConfig || {};
    setHttpfsUrl(hc.url || "");
    setHttpfsTargetTable(hc.targetTable || "httpfs_table");
    setHttpfsFormat(hc.format || "auto");
    setHttpfsCacheTtlSec(Number(hc.cacheTtlSec ?? 3600) || 0);
    setHttpfsJsonArrayPath(hc.jsonArrayPath || "");
    setHttpfsPaginationMode(hc.paginationMode || "none");
    setHttpfsPageSize(Number(hc.pageSize) || 100);
    setHttpfsMaxPages(Number(hc.maxPages) || 1);
    setHttpfsAutoRun(hc.autoRunDashboard !== false);

    const ic = widget?.inspectorConfig || {};
    setInspectorSources(ic.sources || "");
    setInspectorFormat(ic.format || "auto");
    setInspectorTargetName(ic.targetName || "dashboard.inspected_data");
    setInspectorUnionByName(Boolean(ic.unionByName));
    setInspectorSampleLimit(Number(ic.sampleLimit) || 50);
    setInspectorProfileLimit(Number(ic.profileLimit) || 10000);
    setDataSourceDefaultMode(widget?.dataSourceConfig?.defaultMode || "upload");

    setPreviewResult(widget?.cachedResult || null);
    setPreviewError(null);
    setSaveCheckpoint(false);
    setCheckpointMsg("");
  }, [isOpen, widget]);

  if (!isOpen) return null;

  const detectedFields = previewResult?.fields || [];

  const handleRunPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await runDashboardWidgetQuery({
        widget: {
          sql,
          compute: { engine, hostId: widget?.compute?.hostId || null, database: database.trim() },
        },
        parameters,
        timeRange,
        hosts,
        activeHost,
        sessionId,
        sessionState,
      });
      setPreviewResult(res);

      // Auto-populate empty mappings from detected fields
      if (res?.fields?.length > 0) {
        const inferred = inferWidgetMapping(res.fields, type);
        if (type === "kpi") {
          if (!valueField && inferred.valueField) setValueField(inferred.valueField);
          if (!deltaField && inferred.deltaField) setDeltaField(inferred.deltaField);
        } else if (type !== "table" && type !== "markdown") {
          if (!xField && inferred.xField) setXField(inferred.xField);
          if (!yFieldSingle && inferred.yField) setYFieldSingle(inferred.yField);
          if (!valueField && inferred.valueField) setValueField(inferred.valueField);
          if (!labelField && inferred.labelField) setLabelField(inferred.labelField);
          if (!yFieldsText && inferred.yFields?.length) setYFieldsText(inferred.yFields.join(", "));
        }
      }
    } catch (err) {
      setPreviewError(err?.message || "Preview query failed");
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleYFieldChip = (fieldName) => {
    const current = yFieldsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = current.includes(fieldName);
    const next = exists
      ? current.filter((c) => c !== fieldName)
      : [...current, fieldName];
    setYFieldsText(next.join(", "));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const yFields = yFieldsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const nextWidget = {
      ...(widget || {}),
      id: widget?.id || uuidv4(),
      title: title.trim() || "Untitled Widget",
      ...(description.trim() ? { description: description.trim() } : { description: undefined }),
      type,
      sql:
        type === "markdown" ||
        type === "file_upload" ||
        type === "httpfs" ||
        type === "data_inspector" ||
        type === "data_source" ||
        type === "gauge_clock" ||
        (type === "form" && formMode !== "sql_action")
          ? ""
          : sql,
      markdown: type === "markdown" ? markdown : "",
      ...(type === "form"
        ? {
            formConfig: {
              mode: formMode,
              submitLabel: formSubmitLabel.trim() || "Apply",
              resetLabel: formResetLabel.trim() || "Reset",
              autoRunDashboard: formAutoRun,
              columns: formColumns,
              buttonAlign: formButtonAlign,
              showReset: formShowReset,
              fields: formFields
                .filter((f) => f.name.trim())
                .map((f) => ({
                  name: f.name.trim(),
                  label: f.label.trim() || f.name.trim(),
                  inputType: f.inputType || "text",
                  ...(f.colSpan && f.colSpan !== "1" ? { colSpan: f.colSpan } : {}),
                  defaultValue: f.defaultValue ?? "",
                  required: Boolean(f.required),
                  ...(f.inputType === "select" ||
                  f.inputType === "multiselect" ||
                  f.inputType === "radio" ||
                  f.inputType === "range"
                    ? {
                        options: String(f.optionsText || "")
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }
                    : {}),
                })),
            },
          }
        : {}),
      ...(type === "quiz"
        ? {
            quizConfig: {
              ...(widget?.quizConfig || {}),
              mode: quizMode === "exam" ? "exam" : "study",
              passScore: Number.isFinite(Number(quizPassScore)) ? Number(quizPassScore) : 72,
              timerMinutes: Math.max(0, Number(quizTimerMinutes) || 0),
              shuffleQuestions: Boolean(quizShuffleQuestions),
              shuffleOptions: Boolean(quizShuffleOptions),
              showExplanationOnSubmit: Boolean(quizShowExplanation),
              allowRetry: Boolean(quizAllowRetry),
              ...(quizStorageKey.trim() ? { storageKey: quizStorageKey.trim() } : {}),
            },
          }
        : {}),
      ...(type === "httpfs"
        ? {
            httpfsConfig: {
              url: httpfsUrl.trim(),
              targetTable: httpfsTargetTable.trim() || "httpfs_table",
              format: httpfsFormat || "auto",
              cacheTtlSec: Number(httpfsCacheTtlSec) || 0,
              jsonArrayPath: httpfsJsonArrayPath.trim(),
              paginationMode: httpfsPaginationMode || "none",
              pageSize: Math.max(1, Number(httpfsPageSize) || 100),
              maxPages: Math.min(20, Math.max(1, Number(httpfsMaxPages) || 1)),
              autoRunDashboard: httpfsAutoRun,
            },
          }
        : {}),
      ...(type === "data_source"
        ? {
            dataSourceConfig: {
              defaultMode: dataSourceDefaultMode || "upload",
            },
            fileUploadConfig: {
              targetTable: uploadTargetTable.trim(),
              uploadMode: uploadMode || "replace",
              mergeKey: uploadMergeKey.trim(),
              autoRunDashboard: uploadAutoRun,
              ...(uploadHelperText.trim() ? { helperText: uploadHelperText.trim() } : {}),
            },
            httpfsConfig: {
              url: httpfsUrl.trim(),
              targetTable: httpfsTargetTable.trim() || "httpfs_table",
              format: httpfsFormat || "auto",
              cacheTtlSec: Number(httpfsCacheTtlSec) || 0,
              jsonArrayPath: httpfsJsonArrayPath.trim(),
              paginationMode: httpfsPaginationMode || "none",
              pageSize: Math.max(1, Number(httpfsPageSize) || 100),
              maxPages: Math.min(20, Math.max(1, Number(httpfsMaxPages) || 1)),
              autoRunDashboard: httpfsAutoRun,
            },
            inspectorConfig: {
              engine: engine || "auto",
              sources: inspectorSources.trim(),
              format: inspectorFormat || "auto",
              targetName: inspectorTargetName.trim() || "dashboard.inspected_data",
              unionByName: Boolean(inspectorUnionByName),
              sampleLimit: Math.min(500, Math.max(10, Number(inspectorSampleLimit) || 50)),
              profileLimit: Math.max(100, Number(inspectorProfileLimit) || 10000),
            },
          }
        : {}),
      ...(type === "data_inspector"
        ? {
            inspectorConfig: {
              engine: engine || "auto",
              sources: inspectorSources.trim(),
              format: inspectorFormat || "auto",
              targetName: inspectorTargetName.trim() || "dashboard.inspected_data",
              unionByName: Boolean(inspectorUnionByName),
              sampleLimit: Math.min(500, Math.max(10, Number(inspectorSampleLimit) || 50)),
              profileLimit: Math.max(100, Number(inspectorProfileLimit) || 10000),
            },
          }
        : {}),
      ...(type === "debounce_search"
        ? {
            searchConfig: (() => {
              try {
                const parsed = JSON.parse(searchConfigJson || "{}");
                return parsed && typeof parsed === "object" ? parsed : widget?.searchConfig || {};
              } catch {
                return widget?.searchConfig || {};
              }
            })(),
          }
        : {}),
      ...(type === "file_upload"
        ? {
            fileUploadConfig: {
              targetTable: uploadTargetTable.trim(),
              targetParam: uploadTargetParam.trim(),
              acceptedExtensions:
                uploadAcceptedExt.trim() ||
                ".xlsx,.xls,.csv,.tsv,.parquet,.json,.ndjson,.jsonl,.duckdb,.db",
              helperText: uploadHelperText.trim(),
              autoRunDashboard: uploadAutoRun,
              uploadMode,
              mergeKey: uploadMergeKey.trim(),
              parser: uploadParser || "auto",
              ...(uploadParserOptions && Object.keys(uploadParserOptions).length > 0
                ? { parserOptions: uploadParserOptions }
                : {}),
            },
          }
        : {}),
      compute: {
        engine,
        hostId: widget?.compute?.hostId || null,
        database: database.trim(),
      },
      mapping:
        type === "kpi"
          ? { valueField: valueField.trim(), deltaField: deltaField.trim(), format: "number" }
          : type === "stat"
          ? {
              valueField: valueField.trim(),
              deltaField: deltaField.trim(),
              format: "number",
              valueSize: statValueSize,
              align: statAlign,
              prefix: statPrefix,
              suffix: statSuffix,
              colorMode: statColorMode,
              baseColor: statBaseColor,
              thresholds: statThresholds
                .filter((t) => t.value !== "" && t.value !== null && t.value !== undefined)
                .map((t) => ({ value: Number(t.value), color: t.color || "emerald" })),
            }
          : type === "quiz"
          ? {
              idField: quizIdField.trim() || "question_id",
              domainField: quizDomainField.trim() || "domain",
              difficultyField: quizDifficultyField.trim() || "difficulty",
              questionField: quizQuestionField.trim() || "scenario",
              optionsFields: String(quizOptionsFieldsText || "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              correctField: quizCorrectField.trim() || "correct_option",
              explanationField: quizExplanationField.trim() || "explanation",
              tagsField: quizTagsField.trim() || "services",
            }
          : type === "countdown"
          ? {
              targetField: cdTargetField.trim() || "target_ts",
              remainingSecondsField: cdRemainingField.trim() || "remaining_sec",
              activeMessage: cdActiveMessage.trim() || "After {time} you can leave office",
              completedMessage:
                cdCompletedMessage.trim() || "Target hours achieved — you can leave office now!",
              notifyTitle: cdNotifyTitle.trim(),
              enableNotification: cdEnableNotification,
              enableSound: cdEnableSound,
            }
          : type === "gauge_clock"
          ? {
              timezone: clockTimezone.trim(),
            }
          : type === "text_marquee"
          ? {
              text: tdText,
              animation: tdAnimation,
              fontStyle: tdFontStyle,
              fontSize: Number(tdSize) || 24,
              autoFit: tdAutoFit,
              speedSec: Number(tdSpeedSec) || 18,
              color: tdColor,
              bgColor: tdBgColor,
              pauseOnHover: tdPauseOnHover,
              neonGlow: tdNeonGlow,
              textField: valueField.trim() || "text",
              badgeField: labelField.trim(),
            }
          : type === "digital_display"
          ? {
              displayStyle: tdDisplayStyle,
              mode: tdDisplayMode,
              digitSize: Number(tdSize) || 40,
              autoFit: tdAutoFit,
              color: tdColor,
              bgColor: tdBgColor,
              label: tdLabel.trim(),
              timezone: clockTimezone.trim(),
              showGhostSegments: tdShowGhost,
              valueField: valueField.trim() || "val",
              labelField: labelField.trim(),
            }
          : type === "gauge" || type === "grade_gauge"
          ? {
              valueField: valueField.trim(),
              min: Number(gaugeMin) || 0,
              max: Number(gaugeMax) || 100,
              suffix: gaugeSuffix,
            }
          : type === "heatmap" || type === "graph" || type === "sankey" || type === "tree" || type === "radial_tree"
          ? {
              xField: xField.trim(),
              yField: yFieldSingle.trim(),
              valueField: valueField.trim(),
              ...(type === "graph"
                ? {
                    ...(edgeLabelField.trim() ? { edgeLabelField: edgeLabelField.trim() } : {}),
                    ...(sourceImageField.trim() ? { sourceImageField: sourceImageField.trim() } : {}),
                    ...(targetImageField.trim() ? { targetImageField: targetImageField.trim() } : {}),
                    ...(sourceCategoryField.trim() ? { sourceCategoryField: sourceCategoryField.trim() } : {}),
                    ...(targetCategoryField.trim() ? { targetCategoryField: targetCategoryField.trim() } : {}),
                    showEdgeLabels,
                  }
                : {}),
            }
          : type === "calendar"
          ? {
              xField: xField.trim(),
              valueField: valueField.trim(),
            }
          : type === "geo_map" || type === "bubble"
          ? {
              xField: xField.trim(),
              yField: yFieldSingle.trim(),
              valueField: valueField.trim(),
              labelField: labelField.trim(),
              ...(type === "geo_map" && mapName.trim() ? { mapName: mapName.trim() } : {}),
            }
          : type === "profile_card" ||
            type === "media_gallery" ||
            type === "reel_player" ||
            type === "timeline" ||
            type === "json_inspector"
          ? (() => {
              let base = widget?.mapping || {};
              try {
                const parsed = JSON.parse(customMappingJson || "{}");
                if (parsed && typeof parsed === "object") base = parsed;
              } catch {}
              if (type === "reel_player") {
                return {
                  ...base,
                  aspectRatio: reelAspectRatio || "auto",
                  objectFit: reelObjectFit === "cover" ? "cover" : "contain",
                };
              }
              return base;
            })()
          : { xField: xField.trim(), yFields, ...(labelField.trim() ? { labelField: labelField.trim() } : {}) },
      layout: {
        ...(widget?.layout || {}),
        colSpan: Number(colSpan) || 2,
        rowSpan: widget?.layout?.rowSpan || 1,
        ...(widget?.layout && Number(colSpan) && Number(colSpan) !== Number(widget.layout.colSpan)
          ? { w: Math.min(12, Math.max(1, Number(colSpan) * 3)) }
          : {}),
      },
      ...(previewResult ? { cachedResult: previewResult } : {}),
    };
    onSave(nextWidget, {
      saveVersion: Boolean(saveCheckpoint),
      versionMessage: checkpointMsg.trim(),
    });
  };

  const selectedYList = yFieldsText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-(--color-border)">
          <h2 className="text-sm font-semibold text-(--color-text-primary)">
            {widget?.id ? "Edit Dashboard Widget" : "Add Dashboard Widget"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 flex flex-col gap-1 text-(--color-text-secondary)">
              Widget Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                required
              />
            </label>
            <label className="sm:col-span-3 flex flex-col gap-1 text-(--color-text-secondary)">
              Description (shown on hover over i icon)
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional widget description..."
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              />
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Widget Type
              <WidgetTypePicker value={type} onChange={(nextType) => setType(nextType)} />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Compute Engine
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              >
                <option value="auto">Auto (Dashboard / Dialect)</option>
                <option value="spark">⚡ Apache Spark (Livy)</option>
                <option value="doris">🐬 Apache Doris</option>
                <option value="duckdb">🦆 DuckDB (In-Browser)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Default Database (Optional)
              <input
                value={database}
                onChange={(e) => setDatabase(e.target.value)}
                placeholder="e.g. demo_db"
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              />
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Grid Width (1–4 cols)
              <select
                value={colSpan}
                onChange={(e) => setColSpan(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              >
                <option value={1}>1 Column (Quarter)</option>
                <option value={2}>2 Columns (Half)</option>
                <option value={3}>3 Columns (Three-Quarter)</option>
                <option value={4}>4 Columns (Full Width)</option>
              </select>
            </label>
          </div>

          {type === "markdown" ? (
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Markdown Content
              <textarea
                rows={6}
                value={markdown}
                onChange={(e) => setMarkdown(e.target.value)}
                className="p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
              />
            </label>
          ) : type === "text_marquee" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Static Text (used when SQL is empty; supports {"{{param}}"})
                <input
                  value={tdText}
                  onChange={(e) => setTdText(e.target.value)}
                  placeholder="LIVY UI • LIVE ANALYTICS TICKER"
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                />
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Animation
                  <select
                    value={tdAnimation}
                    onChange={(e) => setTdAnimation(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="scroll_left">Scroll Left</option>
                    <option value="scroll_right">Scroll Right</option>
                    <option value="bounce">Bounce</option>
                    <option value="typewriter">Typewriter</option>
                    <option value="fade_cycle">Fade Cycle (SQL Rows)</option>
                    <option value="pulse">Pulse</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Font Style
                  <select
                    value={tdFontStyle}
                    onChange={(e) => setTdFontStyle(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="mono">Monospace</option>
                    <option value="sans">Sans Serif</option>
                    <option value="seven_segment">7-Segment Style</option>
                    <option value="dot_matrix">LED Dot Matrix</option>
                    <option value="neon">Neon Sign</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Font Size (px)
                  <input
                    type="number"
                    min={12}
                    max={72}
                    value={tdSize}
                    onChange={(e) => setTdSize(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Speed (sec)
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={tdSpeedSec}
                    onChange={(e) => setTdSpeedSec(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Text Color
                  <input
                    type="color"
                    value={tdColor}
                    onChange={(e) => setTdColor(e.target.value)}
                    className="h-8 w-full rounded bg-(--color-bg-primary) border border-(--color-border) cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Background
                  <input
                    type="color"
                    value={tdBgColor}
                    onChange={(e) => setTdBgColor(e.target.value)}
                    className="h-8 w-full rounded bg-(--color-bg-primary) border border-(--color-border) cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-(--color-text-secondary) cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tdPauseOnHover}
                    onChange={(e) => setTdPauseOnHover(e.target.checked)}
                  />
                  <span>Pause animation on hover</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-(--color-text-secondary) cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tdNeonGlow}
                    onChange={(e) => setTdNeonGlow(e.target.checked)}
                  />
                  <span>Neon Glow Effect</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-(--color-text-secondary) cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tdAutoFit}
                    onChange={(e) => setTdAutoFit(e.target.checked)}
                  />
                  <span>Auto-fit to widget height</span>
                </label>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-(--color-text-secondary)">
                    Optional SQL Query (leave blank for static text)
                  </span>
                  <button
                    type="button"
                    onClick={handleRunPreview}
                    disabled={previewLoading || !sql.trim()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) font-medium cursor-pointer disabled:opacity-50"
                  >
                    {previewLoading ? (
                      <Loader2 size={12} className="animate-spin text-(--color-accent)" />
                    ) : (
                      <Play size={11} className="text-(--color-success)" />
                    )}
                    <span>{previewLoading ? "Running…" : "Run Preview"}</span>
                  </button>
                </div>
                <div
                  className="h-32 rounded-lg border border-(--color-border) overflow-hidden bg-(--color-bg-primary)"
                  title="Press ⌘+Enter / Ctrl+Enter to run preview"
                >
                  <Editor
                    height="100%"
                    language="sql"
                    theme={
                      typeof document !== "undefined" &&
                      document.documentElement.classList.contains("light")
                        ? "light"
                        : "vs-dark"
                    }
                    value={sql}
                    onChange={(val) => setSql(val ?? "")}
                    onMount={(editor, monaco) => {
                      ensureStandaloneSqlProviders(monaco);
                      editor.addCommand(
                        monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                        () => handleRunPreview()
                      );
                    }}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 12,
                      lineNumbers: "on",
                      lineNumbersMinChars: 3,
                      wordWrap: "off",
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      tabSize: 2,
                    }}
                  />
                </div>
              </div>
            </div>
          ) : type === "digital_display" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Display Style
                  <select
                    value={tdDisplayStyle}
                    onChange={(e) => setTdDisplayStyle(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="seven_segment">7-Segment LED</option>
                    <option value="split_flap">Split-Flap Board</option>
                    <option value="neon_mono">Neon Monospace</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Source Mode
                  <select
                    value={tdDisplayMode}
                    onChange={(e) => setTdDisplayMode(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="clock">Live Clock (HH:MM:SS)</option>
                    <option value="value">Value (SQL or Static)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Digit Size (px)
                  <input
                    type="number"
                    min={20}
                    max={84}
                    value={tdSize}
                    onChange={(e) => setTdSize(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  LED Color
                  <input
                    type="color"
                    value={tdColor}
                    onChange={(e) => setTdColor(e.target.value)}
                    className="h-8 w-full rounded bg-(--color-bg-primary) border border-(--color-border) cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Background
                  <input
                    type="color"
                    value={tdBgColor}
                    onChange={(e) => setTdBgColor(e.target.value)}
                    className="h-8 w-full rounded bg-(--color-bg-primary) border border-(--color-border) cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Caption Label
                  <input
                    value={tdLabel}
                    onChange={(e) => setTdLabel(e.target.value)}
                    placeholder="e.g. ACTIVE SESSIONS"
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
              </div>
              {tdDisplayStyle === "seven_segment" && (
                <label className="inline-flex items-center gap-2 text-xs text-(--color-text-secondary) cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tdShowGhost}
                    onChange={(e) => setTdShowGhost(e.target.checked)}
                  />
                  <span>Show dimmed ghost (unlit) segments</span>
                </label>
              )}
              {tdDisplayMode === "value" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-(--color-text-secondary)">
                      Optional SQL Query (leave blank for static value)
                    </span>
                    <button
                      type="button"
                      onClick={handleRunPreview}
                      disabled={previewLoading || !sql.trim()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) font-medium cursor-pointer disabled:opacity-50"
                    >
                      {previewLoading ? (
                        <Loader2 size={12} className="animate-spin text-(--color-accent)" />
                      ) : (
                        <Play size={11} className="text-(--color-success)" />
                      )}
                      <span>{previewLoading ? "Running…" : "Run Preview"}</span>
                    </button>
                  </div>
                  <div
                    className="h-32 rounded-lg border border-(--color-border) overflow-hidden bg-(--color-bg-primary)"
                    title="Press ⌘+Enter / Ctrl+Enter to run preview"
                  >
                    <Editor
                      height="100%"
                      language="sql"
                      theme={
                        typeof document !== "undefined" &&
                        document.documentElement.classList.contains("light")
                          ? "light"
                          : "vs-dark"
                      }
                      value={sql}
                      onChange={(val) => setSql(val ?? "")}
                      onMount={(editor, monaco) => {
                        ensureStandaloneSqlProviders(monaco);
                        editor.addCommand(
                          monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                          () => handleRunPreview()
                        );
                      }}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 12,
                        lineNumbers: "on",
                        lineNumbersMinChars: 3,
                        wordWrap: "off",
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        tabSize: 2,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : type === "gauge_clock" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Timezone (optional, defaults to browser local time)
                <select
                  value={clockTimezone}
                  onChange={(e) => setClockTimezone(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                >
                  <option value="">Browser Local Time</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York (ET)</option>
                  <option value="America/Chicago">America/Chicago (CT)</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                  <option value="Europe/London">Europe/London (UK)</option>
                  <option value="Europe/Berlin">Europe/Berlin (CET)</option>
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
                  <option value="Asia/Tokyo">Asia/Tokyo (JST)</option>
                </select>
              </label>
              <p className="text-[11px] text-(--color-text-muted)">
                Renders a live ECharts analog clock gauge updating every second — no SQL query required.
              </p>
            </div>
          ) : type === "httpfs" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Remote API / File URL (HTTPS)
                <input
                  value={httpfsUrl}
                  onChange={(e) => setHttpfsUrl(e.target.value)}
                  placeholder="https://api.github.com/repos/ErVijayRaghuwanshi/livy-ui/commits?per_page=100"
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Target DuckDB Table
                  <input
                    value={httpfsTargetTable}
                    onChange={(e) => setHttpfsTargetTable(e.target.value)}
                    placeholder="httpfs_table"
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Reader Format
                  <select
                    value={httpfsFormat}
                    onChange={(e) => setHttpfsFormat(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="auto">Auto-detect</option>
                    <option value="json">JSON (read_json_auto)</option>
                    <option value="parquet">Parquet (read_parquet)</option>
                    <option value="csv">CSV (read_csv_auto)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Cache TTL
                  <select
                    value={Number(httpfsCacheTtlSec) || 0}
                    onChange={(e) => setHttpfsCacheTtlSec(Number(e.target.value) || 0)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value={0}>Off (Fetch every open)</option>
                    <option value={300}>5 minutes</option>
                    <option value={900}>15 minutes</option>
                    <option value={3600}>1 hour</option>
                    <option value={86400}>24 hours</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  JSON Array Field (optional)
                  <input
                    value={httpfsJsonArrayPath}
                    onChange={(e) => setHttpfsJsonArrayPath(e.target.value)}
                    placeholder="e.g. quotes"
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  API Pagination
                  <select
                    value={httpfsPaginationMode}
                    onChange={(e) => setHttpfsPaginationMode(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="none">Single URL</option>
                    <option value="page">Page (?page=1..N)</option>
                    <option value="skip">Offset (?skip=0..)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Page Size
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    disabled={httpfsPaginationMode === "none"}
                    value={httpfsPageSize}
                    onChange={(e) => setHttpfsPageSize(Number(e.target.value) || 100)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) disabled:opacity-45"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Max Pages (1–20)
                  <input
                    type="number"
                    min={1}
                    max={20}
                    disabled={httpfsPaginationMode === "none"}
                    value={httpfsMaxPages}
                    onChange={(e) => setHttpfsMaxPages(Number(e.target.value) || 1)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) disabled:opacity-45"
                  />
                </label>
              </div>
              <label className="inline-flex items-center gap-2 text-(--color-text-primary) cursor-pointer">
                <input
                  type="checkbox"
                  checked={httpfsAutoRun}
                  onChange={(e) => setHttpfsAutoRun(e.target.checked)}
                  className="accent-(--color-accent)"
                />
                <span>Auto-run sibling dashboard widgets after table materializes</span>
              </label>
            </div>
          ) : type === "data_source" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/40">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-(--color-text-secondary) font-medium">Default Data Source Tab</span>
                <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                  {[
                    { id: "upload", label: "Upload File" },
                    { id: "httpfs", label: "Remote URL / API" },
                    { id: "inspect", label: "Inspect / SQL" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDataSourceDefaultMode(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                        dataSourceDefaultMode === opt.id
                          ? "bg-(--color-accent)/15 text-(--color-accent) border border-(--color-accent)/40"
                          : "text-(--color-text-muted) hover:text-(--color-text-primary) border border-transparent"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              {dataSourceDefaultMode === "upload" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Target DuckDB Table
                    <input
                      value={uploadTargetTable}
                      onChange={(e) => setUploadTargetTable(e.target.value)}
                      placeholder="dashboard.my_data"
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-xs text-(--color-text-primary)"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Upload Mode
                    <select
                      value={uploadMode}
                      onChange={(e) => setUploadMode(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                    >
                      <option value="replace">Replace</option>
                      <option value="append">Append</option>
                      <option value="merge">Merge</option>
                    </select>
                  </label>
                </div>
              ) : dataSourceDefaultMode === "httpfs" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary) sm:col-span-2">
                    Remote URL / API Endpoint
                    <input
                      value={httpfsUrl}
                      onChange={(e) => setHttpfsUrl(e.target.value)}
                      placeholder="https://.../data.parquet or https://api.example.com/items"
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-xs text-(--color-text-primary)"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Target DuckDB Table
                    <input
                      value={httpfsTargetTable}
                      onChange={(e) => setHttpfsTargetTable(e.target.value)}
                      placeholder="httpfs_table"
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-xs text-(--color-text-primary)"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Format
                    <select
                      value={httpfsFormat}
                      onChange={(e) => setHttpfsFormat(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                    >
                      <option value="auto">Auto</option>
                      <option value="parquet">Parquet</option>
                      <option value="csv">CSV</option>
                      <option value="json">JSON</option>
                    </select>
                  </label>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary) sm:col-span-2">
                    Default Source URL(s) or Table Name
                    <textarea
                      rows={2}
                      value={inspectorSources}
                      onChange={(e) => setInspectorSources(e.target.value)}
                      placeholder="https://.../data.parquet OR db.table"
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-xs text-(--color-text-primary)"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    DuckDB Target
                    <input
                      value={inspectorTargetName}
                      onChange={(e) => setInspectorTargetName(e.target.value)}
                      placeholder="dashboard.inspected_data"
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-xs text-(--color-text-primary)"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Format
                    <select
                      value={inspectorFormat}
                      onChange={(e) => setInspectorFormat(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                    >
                      <option value="auto">Auto</option>
                      <option value="parquet">Parquet</option>
                      <option value="csv">CSV</option>
                      <option value="json">JSON</option>
                      <option value="table">Table</option>
                    </select>
                  </label>
                </div>
              )}
              <p className="text-[10px] text-(--color-text-muted)">
                Users can switch seamlessly between Upload File, Remote URL / API, and Inspect / SQL directly on the widget card.
              </p>
            </div>
          ) : type === "data_inspector" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/40">
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Default Source URL(s) or Table Name
                <textarea
                  rows={2}
                  value={inspectorSources}
                  onChange={(e) => setInspectorSources(e.target.value)}
                  placeholder="https://.../data.parquet (one per line) OR db.table"
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-xs text-(--color-text-primary)"
                />
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Format
                  <select
                    value={inspectorFormat}
                    onChange={(e) => setInspectorFormat(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="auto">Auto</option>
                    <option value="parquet">Parquet</option>
                    <option value="csv">CSV</option>
                    <option value="json">JSON</option>
                    <option value="table">Table</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  DuckDB Target
                  <input
                    value={inspectorTargetName}
                    onChange={(e) => setInspectorTargetName(e.target.value)}
                    placeholder="dashboard.inspected_data"
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-xs text-(--color-text-primary)"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Sample Limit
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={inspectorSampleLimit}
                    onChange={(e) => setInspectorSampleLimit(Number(e.target.value) || 50)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Profile Limit
                  <input
                    type="number"
                    min={100}
                    value={inspectorProfileLimit}
                    onChange={(e) => setInspectorProfileLimit(Number(e.target.value) || 10000)}
                    className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
              </div>
              <label className="inline-flex items-center gap-2 text-(--color-text-primary) cursor-pointer">
                <input
                  type="checkbox"
                  checked={inspectorUnionByName}
                  onChange={(e) => setInspectorUnionByName(e.target.checked)}
                  className="accent-(--color-accent)"
                />
                <span>Enable union_by_name for multiple remote files</span>
              </label>
            </div>
          ) : type === "debounce_search" ? (
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Debounced Search Config (JSON)
              <textarea
                value={searchConfigJson}
                onChange={(e) => setSearchConfigJson(e.target.value)}
                rows={6}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px]"
              />
            </label>
          ) : type === "file_upload" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Target DuckDB Table (optional)
                  <input
                    value={uploadTargetTable}
                    onChange={(e) => setUploadTargetTable(e.target.value)}
                    placeholder="Auto from filename (e.g. table_export_sample)"
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Bind Table Name to Parameter (optional)
                  <input
                    value={uploadTargetParam}
                    onChange={(e) => setUploadTargetParam(e.target.value)}
                    placeholder="e.g. uploaded_table"
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Upload Mode
                  <select
                    value={uploadMode}
                    onChange={(e) => setUploadMode(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="replace">Replace Table (Full Export)</option>
                    <option value="append">Append Rows (Multi-File / Cumulative)</option>
                    <option value="merge">Merge by Key Column (Incremental / Daily)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Merge Key Column (when Merge selected)
                  <input
                    value={uploadMergeKey}
                    onChange={(e) => setUploadMergeKey(e.target.value)}
                    placeholder="e.g. Swipe Date"
                    disabled={uploadMode !== "merge"}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono disabled:opacity-50"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Browser Parser
                <select
                  value={uploadParser}
                  onChange={(e) => setUploadParser(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                >
                  <option value="auto">Auto-detect by Extension</option>
                  <option value="pcap">PCAP / PCAPNG (Wireduck + TLS Keys)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Accepted File Extensions
                <input
                  value={uploadAcceptedExt}
                  onChange={(e) => setUploadAcceptedExt(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                />
              </label>
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Helper Text
                <input
                  value={uploadHelperText}
                  onChange={(e) => setUploadHelperText(e.target.value)}
                  placeholder="Drop an Excel (.xlsx) or CSV file here to load into DuckDB."
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                />
              </label>
              <label className="inline-flex items-center gap-2 text-(--color-text-primary) cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadAutoRun}
                  onChange={(e) => setUploadAutoRun(e.target.checked)}
                  className="accent-(--color-accent)"
                />
                <span>Auto-run all dashboard widgets after upload</span>
              </label>
            </div>
          ) : type === "form" ? (
            <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Form Mode
                  <select
                    value={formMode}
                    onChange={(e) => setFormMode(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="parameters">Update Dashboard Parameters</option>
                    <option value="sql_action">Execute SQL Action</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Submit Button Label
                  <input
                    value={formSubmitLabel}
                    onChange={(e) => setFormSubmitLabel(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Reset Button Label
                  <input
                    value={formResetLabel}
                    onChange={(e) => setFormResetLabel(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Grid Columns
                  <select
                    value={formColumns}
                    onChange={(e) => setFormColumns(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="auto">Auto (Responsive 1–3)</option>
                    <option value="1">1 Column</option>
                    <option value="2">2 Columns</option>
                    <option value="3">3 Columns</option>
                    <option value="4">4 Columns</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                  Button Alignment
                  <select
                    value={formButtonAlign}
                    onChange={(e) => setFormButtonAlign(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                  >
                    <option value="right">Right</option>
                    <option value="left">Left</option>
                    <option value="full">Full Width</option>
                  </select>
                </label>
                <div className="flex flex-col justify-end gap-1.5 pb-1">
                  <label className="inline-flex items-center gap-2 text-(--color-text-primary) cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formShowReset}
                      onChange={(e) => setFormShowReset(e.target.checked)}
                      className="accent-(--color-accent)"
                    />
                    <span>Show Reset button</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-(--color-text-primary) cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formAutoRun}
                      onChange={(e) => setFormAutoRun(e.target.checked)}
                      className="accent-(--color-accent)"
                    />
                    <span>Auto-run on submit</span>
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-(--color-text-secondary)">Form Fields</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormFields((prev) => [
                        ...prev,
                        { name: "", label: "", inputType: "text", colSpan: "1", defaultValue: "", optionsText: "", required: false },
                      ])
                    }
                    className="px-2 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-[11px] text-(--color-text-primary) cursor-pointer"
                  >
                    + Add Field
                  </button>
                </div>

                {formFields.map((f, idx) => {
                  const hasOpts =
                    f.inputType === "select" ||
                    f.inputType === "multiselect" ||
                    f.inputType === "radio" ||
                    f.inputType === "range";
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-2 sm:grid-cols-6 gap-2 p-2 rounded-lg border border-(--color-border) bg-(--color-bg-secondary)"
                    >
                      <input
                        value={f.name}
                        onChange={(e) =>
                          setFormFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                          )
                        }
                        placeholder="param_name"
                        className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) font-mono text-[11px]"
                      />
                      <input
                        value={f.label}
                        onChange={(e) =>
                          setFormFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                          )
                        }
                        placeholder="Display Label"
                        className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                      />
                      <select
                        value={f.inputType}
                        onChange={(e) =>
                          setFormFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, inputType: e.target.value } : item))
                          )
                        }
                        className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                      >
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                        <option value="select">Select</option>
                        <option value="multiselect">Multi-Select</option>
                        <option value="radio">Radio Buttons</option>
                        <option value="toggle">Toggle Switch</option>
                        <option value="checkbox">Checkbox</option>
                        <option value="range">Range Slider</option>
                        <option value="date">Date</option>
                        <option value="textarea">Textarea</option>
                        <option value="button">Action Button</option>
                      </select>
                      <select
                        value={f.colSpan || "1"}
                        onChange={(e) =>
                          setFormFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, colSpan: e.target.value } : item))
                          )
                        }
                        title="Field column span"
                        className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                      >
                        <option value="1">Span 1 col</option>
                        <option value="2">Span 2 cols</option>
                        <option value="3">Span 3 cols</option>
                        <option value="full">Full Width</option>
                      </select>
                      <input
                        value={hasOpts ? f.optionsText : f.defaultValue}
                        onChange={(e) =>
                          setFormFields((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? hasOpts
                                  ? { ...item, optionsText: e.target.value }
                                  : { ...item, defaultValue: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder={
                          f.inputType === "range"
                            ? "min, max, step (e.g. 0, 100, 5)"
                            : hasOpts
                            ? "opt1, opt2, ..."
                            : f.inputType === "button"
                            ? "Value on click"
                            : "Default value"
                        }
                        className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                      />
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setFormFields((prev) => {
                              const arr = [...prev];
                              [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                              return arr;
                            })
                          }
                          title="Move up"
                          className="px-1.5 py-1 rounded border border-(--color-border) bg-(--color-bg-primary) text-[11px] disabled:opacity-35 cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === formFields.length - 1}
                          onClick={() =>
                            setFormFields((prev) => {
                              const arr = [...prev];
                              [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
                              return arr;
                            })
                          }
                          title="Move down"
                          className="px-1.5 py-1 rounded border border-(--color-border) bg-(--color-bg-primary) text-[11px] disabled:opacity-35 cursor-pointer"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormFields((prev) => prev.filter((_, i) => i !== idx))}
                          className="flex-1 px-2 py-1 rounded border border-(--color-error)/30 text-(--color-error) hover:bg-(--color-error)/10 text-[11px] cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {formMode === "sql_action" && (
                <div className="flex flex-col gap-1 text-(--color-text-secondary)">
                  <span>Action SQL (uses {"{{field_name}}"} parameters)</span>
                  <div className="h-32 rounded-lg border border-(--color-border) overflow-hidden bg-(--color-bg-primary)">
                    <Editor
                      height="100%"
                      language="sql"
                      theme={
                        typeof document !== "undefined" &&
                        document.documentElement.classList.contains("light")
                          ? "light"
                          : "vs-dark"
                      }
                      value={sql}
                      onChange={(val) => setSql(val ?? "")}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 12,
                        lineNumbers: "on",
                        lineNumbersMinChars: 3,
                        wordWrap: "on",
                        folding: true,
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        tabSize: 2,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-(--color-text-secondary)">
                    SQL Query (supports {"{{param}}"} &amp; <code className="font-mono">$__timeFilter(col)</code>)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSql((prev) =>
                          prev.includes("$__timeFilter")
                            ? prev
                            : `${prev.trimEnd()}\n-- Time filter example:\n-- WHERE $__timeFilter(timestamp)`
                        )
                      }
                      className="px-2 py-1 rounded-md bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) border border-(--color-border) text-[11px] font-mono text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                      title="Insert $__timeFilter(timestamp) snippet"
                    >
                      + $__timeFilter
                    </button>
                    <button
                      type="button"
                      onClick={handleRunPreview}
                    disabled={previewLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) font-medium cursor-pointer disabled:opacity-50"
                  >
                    {previewLoading ? (
                      <Loader2 size={12} className="animate-spin text-(--color-accent)" />
                    ) : (
                      <Play size={11} className="text-(--color-success)" />
                    )}
                    <span>{previewLoading ? "Running…" : "Run Preview"}</span>
                  </button>
                  </div>
                </div>
                <div
                  className="h-44 rounded-lg border border-(--color-border) overflow-hidden bg-(--color-bg-primary)"
                  title="Press ⌘+Enter / Ctrl+Enter to run preview"
                >
                  <Editor
                    height="100%"
                    language="sql"
                    theme={
                      typeof document !== "undefined" &&
                      document.documentElement.classList.contains("light")
                        ? "light"
                        : "vs-dark"
                    }
                    value={sql}
                    onChange={(val) => setSql(val ?? "")}
                    onMount={(editor, monaco) => {
                      ensureStandaloneSqlProviders(monaco);
                      editor.addCommand(
                        monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                        () => handleRunPreview()
                      );
                    }}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 12,
                      lineNumbers: "on",
                      lineNumbersMinChars: 3,
                      wordWrap: "off",
                      folding: true,
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      tabSize: 2,
                      scrollbar: {
                        horizontal: "auto",
                        vertical: "auto",
                        horizontalScrollbarSize: 8,
                        verticalScrollbarSize: 8,
                      },
                    }}
                  />
                </div>
              </div>

              {previewError && (
                <div className="flex items-start gap-1.5 p-2 rounded-lg bg-(--color-error)/10 border border-(--color-error)/30 text-(--color-error)">
                  <AlertCircle size={13} className="shrink-0 mt-0.5" />
                  <span>{previewError}</span>
                </div>
              )}

              {previewResult && !previewError && (
                <div className="rounded-lg border border-(--color-border) bg-(--color-bg-primary) p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-(--color-success)">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 size={12} />
                      Preview: {previewResult.rowCount ?? previewResult.rows?.length ?? 0} rows
                      {previewResult.executionTimeMs !== undefined
                        ? ` (${previewResult.executionTimeMs}ms)`
                        : ""}
                    </span>
                    <span className="text-(--color-text-muted) font-mono">
                      {detectedFields.length} columns detected
                    </span>
                  </div>
                  {previewResult.rows?.length > 0 && detectedFields.length > 0 && (
                    <div className="overflow-x-auto max-h-28">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead className="text-(--color-text-muted)">
                          <tr>
                            {detectedFields.map((f) => (
                              <th key={f.name} className="px-2 py-0.5 border-b border-(--color-border) whitespace-nowrap">
                                {f.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="font-mono">
                          {previewResult.rows.slice(0, 4).map((r, i) => (
                            <tr key={i} className="border-b border-(--color-border)/40 last:border-b-0">
                              {detectedFields.map((f) => (
                                <td key={f.name} className="px-2 py-0.5 whitespace-nowrap max-w-[140px] truncate">
                                  {r[f.name] === null || r[f.name] === undefined ? "NULL" : String(r[f.name])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {(type === "profile_card" ||
                type === "media_gallery" ||
                type === "reel_player" ||
                type === "timeline" ||
                type === "json_inspector") && (
                <div className="space-y-3">
                  {type === "reel_player" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Aspect Ratio
                        <select
                          value={reelAspectRatio}
                          onChange={(e) => setReelAspectRatio(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="auto">Auto (fit video width)</option>
                          <option value="16:9">16:9 (Landscape)</option>
                          <option value="9:16">9:16 (Vertical Reel)</option>
                          <option value="4:3">4:3 (Classic)</option>
                          <option value="3:4">3:4 (Portrait)</option>
                          <option value="1:1">1:1 (Square)</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Media Fit
                        <select
                          value={reelObjectFit}
                          onChange={(e) => setReelObjectFit(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="contain">Fit inside frame (contain)</option>
                          <option value="cover">Fill frame edge-to-edge (cover)</option>
                        </select>
                      </label>
                    </div>
                  )}
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Widget Field Mapping (JSON)
                    <textarea
                      value={customMappingJson}
                      onChange={(e) => setCustomMappingJson(e.target.value)}
                      rows={5}
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px]"
                    />
                  </label>
                </div>
              )}

              {type === "stat" && (
                <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Number Size Preset
                      <select
                        value={statValueSize}
                        onChange={(e) => setStatValueSize(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="sm">Small (24px)</option>
                        <option value="md">Medium (30px)</option>
                        <option value="lg">Large (36px)</option>
                        <option value="xl">XL (42px)</option>
                        <option value="2xl">2XL (52px)</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Alignment
                      <select
                        value={statAlign}
                        onChange={(e) => setStatAlign(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Prefix (Optional)
                      <input
                        value={statPrefix}
                        onChange={(e) => setStatPrefix(e.target.value)}
                        placeholder="e.g. $"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Suffix (Optional)
                      <input
                        value={statSuffix}
                        onChange={(e) => setStatSuffix(e.target.value)}
                        placeholder="e.g. hrs, min"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Color Mode
                      <select
                        value={statColorMode}
                        onChange={(e) => setStatColorMode(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="value">Value Color</option>
                        <option value="background">Background Tint</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Base Color (Below Thresholds)
                      <select
                        value={statBaseColor}
                        onChange={(e) => setStatBaseColor(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="default">Default</option>
                        <option value="emerald">Emerald (Green)</option>
                        <option value="amber">Amber (Yellow)</option>
                        <option value="rose">Rose (Red)</option>
                        <option value="blue">Sky (Blue)</option>
                        <option value="indigo">Indigo</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-(--color-text-secondary) font-medium">
                        Conditional Thresholds (Value &gt;= Threshold)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setStatThresholds((prev) => [...prev, { value: "", color: "emerald" }])
                        }
                        className="px-2 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-[11px] text-(--color-text-primary) cursor-pointer"
                      >
                        + Add Threshold
                      </button>
                    </div>
                    {statThresholds.map((t, idx) => (
                      <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                        <input
                          type="number"
                          step="any"
                          value={t.value}
                          onChange={(e) =>
                            setStatThresholds((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                            )
                          }
                          placeholder="Min value (e.g. 7)"
                          className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                        />
                        <select
                          value={t.color}
                          onChange={(e) =>
                            setStatThresholds((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, color: e.target.value } : item))
                            )
                          }
                          className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                        >
                          <option value="emerald">Emerald (Green)</option>
                          <option value="amber">Amber (Yellow)</option>
                          <option value="rose">Rose (Red)</option>
                          <option value="blue">Sky (Blue)</option>
                          <option value="indigo">Indigo</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setStatThresholds((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="px-2 py-1 rounded border border-(--color-error)/30 text-(--color-error) hover:bg-(--color-error)/10 text-[11px] cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {type === "quiz" && (
                <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Default Mode
                      <select
                        value={quizMode}
                        onChange={(e) => setQuizMode(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="study">Study (instant feedback)</option>
                        <option value="exam">Exam (feedback after finish)</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Storage Key (localStorage)
                      <input
                        value={quizStorageKey}
                        onChange={(e) => setQuizStorageKey(e.target.value)}
                        placeholder="aws-saa-c03-v1"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Pass Threshold (%)
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={quizPassScore}
                        onChange={(e) => setQuizPassScore(Number(e.target.value))}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Timer (minutes, 0 = off)
                      <input
                        type="number"
                        min={0}
                        value={quizTimerMinutes}
                        onChange={(e) => setQuizTimerMinutes(Number(e.target.value))}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-(--color-text-secondary)">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quizShuffleQuestions}
                        onChange={(e) => setQuizShuffleQuestions(e.target.checked)}
                        className="accent-(--color-accent)"
                      />
                      Shuffle Questions
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quizShuffleOptions}
                        onChange={(e) => setQuizShuffleOptions(e.target.checked)}
                        className="accent-(--color-accent)"
                      />
                      Shuffle Options
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quizShowExplanation}
                        onChange={(e) => setQuizShowExplanation(e.target.checked)}
                        className="accent-(--color-accent)"
                      />
                      Show Explanation
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quizAllowRetry}
                        onChange={(e) => setQuizAllowRetry(e.target.checked)}
                        className="accent-(--color-accent)"
                      />
                      Allow Retry
                    </label>
                  </div>

                  <div className="pt-2.5 border-t border-(--color-border)/60 space-y-2.5">
                    <div className="text-[11px] font-semibold text-(--color-text-primary)">
                      SQL Column Mapping (defaults shown)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Question ID Column
                        <input
                          value={quizIdField}
                          onChange={(e) => setQuizIdField(e.target.value)}
                          placeholder="question_id"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Correct Answer Column (e.g. A or A,C)
                        <input
                          value={quizCorrectField}
                          onChange={(e) => setQuizCorrectField(e.target.value)}
                          placeholder="correct_option"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary) sm:col-span-2">
                        Question / Scenario Text Column
                        <input
                          value={quizQuestionField}
                          onChange={(e) => setQuizQuestionField(e.target.value)}
                          placeholder="scenario"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary) sm:col-span-2">
                        Option Columns (comma-separated, order = A, B, C, D...)
                        <input
                          value={quizOptionsFieldsText}
                          onChange={(e) => setQuizOptionsFieldsText(e.target.value)}
                          placeholder="option_a, option_b, option_c, option_d"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Domain / Category Column
                        <input
                          value={quizDomainField}
                          onChange={(e) => setQuizDomainField(e.target.value)}
                          placeholder="domain"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Difficulty Column
                        <input
                          value={quizDifficultyField}
                          onChange={(e) => setQuizDifficultyField(e.target.value)}
                          placeholder="difficulty"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Tags / Services Column
                        <input
                          value={quizTagsField}
                          onChange={(e) => setQuizTagsField(e.target.value)}
                          placeholder="services"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Explanation Column
                        <input
                          value={quizExplanationField}
                          onChange={(e) => setQuizExplanationField(e.target.value)}
                          placeholder="explanation"
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {type === "countdown" && (
                <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Target Timestamp Column
                      <input
                        value={cdTargetField}
                        onChange={(e) => setCdTargetField(e.target.value)}
                        placeholder="target_ts"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Remaining Seconds Fallback Column
                      <input
                        value={cdRemainingField}
                        onChange={(e) => setCdRemainingField(e.target.value)}
                        placeholder="remaining_sec"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Active Message (use {"{time}"})
                      <input
                        value={cdActiveMessage}
                        onChange={(e) => setCdActiveMessage(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Completed Message
                      <input
                        value={cdCompletedMessage}
                        onChange={(e) => setCdCompletedMessage(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Notification Title (Optional)
                      <input
                        value={cdNotifyTitle}
                        onChange={(e) => setCdNotifyTitle(e.target.value)}
                        placeholder="Target Time Reached"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                    <label className="inline-flex items-center gap-2 text-(--color-text-primary) cursor-pointer sm:mt-4">
                      <input
                        type="checkbox"
                        checked={cdEnableNotification}
                        onChange={(e) => setCdEnableNotification(e.target.checked)}
                        className="accent-(--color-accent)"
                      />
                      <span>Browser Notification</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-(--color-text-primary) cursor-pointer sm:mt-4">
                      <input
                        type="checkbox"
                        checked={cdEnableSound}
                        onChange={(e) => setCdEnableSound(e.target.checked)}
                        className="accent-(--color-accent)"
                      />
                      <span>Chime Sound</span>
                    </label>
                  </div>
                </div>
              )}

              {(type === "kpi" || type === "stat" || type === "gauge" || type === "grade_gauge") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Value Column
                    {detectedFields.length > 0 ? (
                      <select
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select column --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        placeholder="e.g. total_calls"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  {type === "kpi" || type === "stat" ? (
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Delta / Sublabel Column (Optional)
                      {detectedFields.length > 0 ? (
                        <select
                          value={deltaField}
                          onChange={(e) => setDeltaField(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="">None</option>
                          {detectedFields.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name} ({f.type})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={deltaField}
                          onChange={(e) => setDeltaField(e.target.value)}
                          placeholder="e.g. delta"
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      )}
                    </label>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Min
                        <input
                          type="number"
                          value={gaugeMin}
                          onChange={(e) => setGaugeMin(e.target.value)}
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Max
                        <input
                          type="number"
                          value={gaugeMax}
                          onChange={(e) => setGaugeMax(e.target.value)}
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Suffix
                        <input
                          value={gaugeSuffix}
                          onChange={(e) => setGaugeSuffix(e.target.value)}
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {type === "stat" && (
                <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Number Size Preset
                      <select
                        value={statValueSize}
                        onChange={(e) => setStatValueSize(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="sm">Small (24px)</option>
                        <option value="md">Medium (30px)</option>
                        <option value="lg">Large (36px)</option>
                        <option value="xl">XL (42px)</option>
                        <option value="2xl">2XL (52px)</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Alignment
                      <select
                        value={statAlign}
                        onChange={(e) => setStatAlign(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Prefix (Optional)
                      <input
                        value={statPrefix}
                        onChange={(e) => setStatPrefix(e.target.value)}
                        placeholder="e.g. $"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Suffix (Optional)
                      <input
                        value={statSuffix}
                        onChange={(e) => setStatSuffix(e.target.value)}
                        placeholder="e.g. hrs, min"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Color Mode
                      <select
                        value={statColorMode}
                        onChange={(e) => setStatColorMode(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="value">Value Color</option>
                        <option value="background">Background Tint</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Base Color (Below Thresholds)
                      <select
                        value={statBaseColor}
                        onChange={(e) => setStatBaseColor(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="default">Default</option>
                        <option value="emerald">Emerald (Green)</option>
                        <option value="amber">Amber (Yellow)</option>
                        <option value="rose">Rose (Red)</option>
                        <option value="blue">Sky (Blue)</option>
                        <option value="indigo">Indigo</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-(--color-text-secondary) font-medium">
                        Conditional Thresholds (Value &gt;= Threshold)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setStatThresholds((prev) => [...prev, { value: "", color: "emerald" }])
                        }
                        className="px-2 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-[11px] text-(--color-text-primary) cursor-pointer"
                      >
                        + Add Threshold
                      </button>
                    </div>
                    {statThresholds.map((t, idx) => (
                      <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                        <input
                          type="number"
                          step="any"
                          value={t.value}
                          onChange={(e) =>
                            setStatThresholds((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                            )
                          }
                          placeholder="Min value (e.g. 7)"
                          className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                        />
                        <select
                          value={t.color}
                          onChange={(e) =>
                            setStatThresholds((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, color: e.target.value } : item))
                            )
                          }
                          className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                        >
                          <option value="emerald">Emerald (Green)</option>
                          <option value="amber">Amber (Yellow)</option>
                          <option value="rose">Rose (Red)</option>
                          <option value="blue">Sky (Blue)</option>
                          <option value="indigo">Indigo</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setStatThresholds((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="px-2 py-1 rounded border border-(--color-error)/30 text-(--color-error) hover:bg-(--color-error)/10 text-[11px] cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(type === "heatmap" ||
                type === "graph" ||
                type === "sankey" ||
                type === "tree" ||
                type === "radial_tree" ||
                type === "calendar" ||
                type === "geo_map" ||
                type === "bubble") && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    {type === "graph" || type === "sankey" || type === "tree" || type === "radial_tree"
                      ? "Source / Parent Column"
                      : type === "calendar"
                      ? "Date Column (YYYY-MM-DD)"
                      : type === "geo_map"
                      ? "Longitude Column"
                      : "X Column"}
                    {detectedFields.length > 0 ? (
                      <select
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        placeholder={type === "geo_map" ? "e.g. longitude" : "e.g. source"}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  {type !== "calendar" && (
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      {type === "graph" || type === "sankey" || type === "tree" || type === "radial_tree"
                        ? "Target / Child Column"
                        : type === "geo_map"
                        ? "Latitude Column"
                        : "Y Column"}
                      {detectedFields.length > 0 ? (
                        <select
                          value={yFieldSingle}
                          onChange={(e) => setYFieldSingle(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="">-- Select --</option>
                          {detectedFields.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name} ({f.type})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={yFieldSingle}
                          onChange={(e) => setYFieldSingle(e.target.value)}
                          placeholder={type === "geo_map" ? "e.g. latitude" : "e.g. target"}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      )}
                    </label>
                  )}
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    {type === "bubble" ? "Size Column" : "Value / Weight Column"}
                    {detectedFields.length > 0 ? (
                      <select
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        placeholder="e.g. calls"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  {(type === "geo_map" || type === "bubble") && (
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Label Column
                      {detectedFields.length > 0 ? (
                        <select
                          value={labelField}
                          onChange={(e) => setLabelField(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="">-- Optional --</option>
                          {detectedFields.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name} ({f.type})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={labelField}
                          onChange={(e) => setLabelField(e.target.value)}
                          placeholder="e.g. tower_id"
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      )}
                    </label>
                  )}
                  {type === "graph" && (
                    <div className="col-span-full grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-(--color-border)/60">
                      {[
                        ["Edge Label Column (optional)", edgeLabelField, setEdgeLabelField, "e.g. edge_label"],
                        ["Source Node Image Column (optional)", sourceImageField, setSourceImageField, "e.g. src_img"],
                        ["Target Node Image Column (optional)", targetImageField, setTargetImageField, "e.g. dst_img"],
                        ["Source Category Column (optional)", sourceCategoryField, setSourceCategoryField, "e.g. src_group"],
                        ["Target Category Column (optional)", targetCategoryField, setTargetCategoryField, "e.g. dst_group"],
                      ].map(([lbl, val, setter, ph]) => (
                        <label key={lbl} className="flex flex-col gap-1 text-(--color-text-secondary)">
                          {lbl}
                          {detectedFields.length > 0 ? (
                            <select
                              value={val}
                              onChange={(e) => setter(e.target.value)}
                              className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                            >
                              <option value="">-- None --</option>
                              {detectedFields.map((f) => (
                                <option key={f.name} value={f.name}>
                                  {f.name} ({f.type})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              value={val}
                              onChange={(e) => setter(e.target.value)}
                              placeholder={ph}
                              className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                            />
                          )}
                        </label>
                      ))}
                      <label className="flex items-center gap-2 text-xs text-(--color-text-secondary) self-end pb-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showEdgeLabels}
                          onChange={(e) => setShowEdgeLabels(e.target.checked)}
                          className="rounded border-(--color-border)"
                        />
                        Show edge labels (≤ 40 edges)
                      </label>
                    </div>
                  )}
                </div>
              )}

              {type === "stat" && (
                <div className="space-y-3 p-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/60">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Number Size Preset
                      <select
                        value={statValueSize}
                        onChange={(e) => setStatValueSize(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="sm">Small (24px)</option>
                        <option value="md">Medium (30px)</option>
                        <option value="lg">Large (36px)</option>
                        <option value="xl">XL (42px)</option>
                        <option value="2xl">2XL (52px)</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Alignment
                      <select
                        value={statAlign}
                        onChange={(e) => setStatAlign(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Prefix (Optional)
                      <input
                        value={statPrefix}
                        onChange={(e) => setStatPrefix(e.target.value)}
                        placeholder="e.g. $"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Suffix (Optional)
                      <input
                        value={statSuffix}
                        onChange={(e) => setStatSuffix(e.target.value)}
                        placeholder="e.g. hrs, min"
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Color Mode
                      <select
                        value={statColorMode}
                        onChange={(e) => setStatColorMode(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="value">Value Color</option>
                        <option value="background">Background Tint</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Base Color (Below Thresholds)
                      <select
                        value={statBaseColor}
                        onChange={(e) => setStatBaseColor(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="default">Default</option>
                        <option value="emerald">Emerald (Green)</option>
                        <option value="amber">Amber (Yellow)</option>
                        <option value="rose">Rose (Red)</option>
                        <option value="blue">Sky (Blue)</option>
                        <option value="indigo">Indigo</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-(--color-text-secondary) font-medium">
                        Conditional Thresholds (Value &gt;= Threshold)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setStatThresholds((prev) => [...prev, { value: "", color: "emerald" }])
                        }
                        className="px-2 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-[11px] text-(--color-text-primary) cursor-pointer"
                      >
                        + Add Threshold
                      </button>
                    </div>
                    {statThresholds.map((t, idx) => (
                      <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                        <input
                          type="number"
                          step="any"
                          value={t.value}
                          onChange={(e) =>
                            setStatThresholds((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                            )
                          }
                          placeholder="Min value (e.g. 7)"
                          className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                        />
                        <select
                          value={t.color}
                          onChange={(e) =>
                            setStatThresholds((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, color: e.target.value } : item))
                            )
                          }
                          className="px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px]"
                        >
                          <option value="emerald">Emerald (Green)</option>
                          <option value="amber">Amber (Yellow)</option>
                          <option value="rose">Rose (Red)</option>
                          <option value="blue">Sky (Blue)</option>
                          <option value="indigo">Indigo</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setStatThresholds((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="px-2 py-1 rounded border border-(--color-error)/30 text-(--color-error) hover:bg-(--color-error)/10 text-[11px] cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {type === "geo_map" && (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary) flex-1 min-w-[180px]">
                    GeoJSON Map Layer
                    <select
                      value={mapName}
                      onChange={(e) => setMapName(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                    >
                      <option value="">Auto (First Installed Map)</option>
                      {installedMaps.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setMapManagerOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) cursor-pointer"
                  >
                    Install / Manage Maps
                  </button>
                </div>
              )}

              {(type === "bar" ||
                type === "stacked_bar" ||
                type === "horizontal_bar" ||
                type === "line" ||
                type === "area" ||
                type === "pie" ||
                type === "treemap" ||
                type === "ring_gauge" ||
                type === "radar" ||
                type === "scatter" ||
                type === "funnel") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    X / Label Column
                    {detectedFields.length > 0 ? (
                      <select
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select X column --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        placeholder="e.g. caller_mno"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  <div className="flex flex-col gap-1 text-(--color-text-secondary)">
                    <span>Y / Value Column(s)</span>
                    {detectedFields.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                        {detectedFields.map((f) => {
                          const active = selectedYList.includes(f.name);
                          return (
                            <button
                              key={f.name}
                              type="button"
                              onClick={() => toggleYFieldChip(f.name)}
                              className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                                active
                                  ? "bg-(--color-accent) text-white"
                                  : "bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary)"
                              }`}
                            >
                              {f.name}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <input
                        value={yFieldsText}
                        onChange={(e) => setYFieldsText(e.target.value)}
                        placeholder="e.g. calls, avg_sec"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-(--color-border)">
            {widget?.id ? (
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-(--color-text-secondary) cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveCheckpoint}
                    onChange={(e) => setSaveCheckpoint(e.target.checked)}
                    className="accent-indigo-500 cursor-pointer"
                  />
                  <History size={12} className="text-indigo-400" />
                  <span>Save version checkpoint</span>
                </label>
                {saveCheckpoint && (
                  <input
                    value={checkpointMsg}
                    onChange={(e) => setCheckpointMsg(e.target.value)}
                    placeholder={`Edited "${title || widget?.title || "widget"}"`}
                    className="w-52 px-2 py-1 rounded-md bg-(--color-bg-primary) border border-(--color-border) text-[11px] text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                  />
                )}
              </div>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
              >
                Save Widget
              </button>
            </div>
          </div>
        </form>
      </div>

      <GeoMapManagerModal
        isOpen={mapManagerOpen}
        onClose={() => {
          setMapManagerOpen(false);
          setInstalledMaps(listInstalledMaps());
        }}
        onMapSelected={(id) => {
          setMapName(id);
          setInstalledMaps(listInstalledMaps());
        }}
      />
    </div>
  );
}
