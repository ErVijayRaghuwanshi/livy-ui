import { useState, useEffect, useMemo, useCallback } from "react";
import {
  CheckCircle2,
  XCircle,
  Flag,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Timer,
  Shuffle,
  Award,
  BookOpen,
  ClipboardCheck,
} from "lucide-react";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function normalizeOptionList(raw, mapping = {}) {
  if (Array.isArray(raw.options) && raw.options.length > 0) {
    return raw.options.map((opt, idx) => {
      if (typeof opt === "object" && opt !== null) {
        return {
          key: String(opt.key || opt.value || LETTERS[idx] || idx + 1).toUpperCase(),
          text: String(opt.text ?? opt.label ?? ""),
        };
      }
      return {
        key: LETTERS[idx] || String(idx + 1),
        text: String(opt ?? ""),
      };
    });
  }
  const fields = Array.isArray(mapping.optionsFields) && mapping.optionsFields.length > 0
    ? mapping.optionsFields
    : ["option_a", "option_b", "option_c", "option_d", "option_e"];
  const opts = [];
  fields.forEach((f, idx) => {
    const val = raw[f];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      opts.push({
        key: LETTERS[idx] || String(idx + 1),
        text: String(val),
      });
    }
  });
  return opts;
}

function parseCorrectKeys(val) {
  if (Array.isArray(val)) {
    return val.map((v) => String(v).trim().toUpperCase()).filter(Boolean).sort();
  }
  return String(val || "")
    .split(/[,;\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .sort();
}

function seededShuffle(items, seed) {
  const arr = [...items];
  let s = 0;
  const str = String(seed || "quiz");
  for (let i = 0; i < str.length; i++) {
    s = (s * 31 + str.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

function loadSavedState(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function isCorrectSelection(selectedArr, correctArr) {
  if (!correctArr.length || selectedArr.length !== correctArr.length) return false;
  const a = [...selectedArr].sort();
  return a.every((v, i) => v === correctArr[i]);
}

/**
 * Self-contained interactive quiz / exam practice widget.
 * Supports SQL result rows OR inline `quizConfig.questions[]`,
 * single- and multi-select questions, Study vs Exam modes,
 * flagging, domain filters, countdown timer, and localStorage persistence.
 */
export default function QuizWidget({ widget, data }) {
  const cfg = widget?.quizConfig || {};
  const mapping = widget?.mapping || {};
  const idField = mapping.idField || "question_id";
  const domainField = mapping.domainField || "domain";
  const difficultyField = mapping.difficultyField || "difficulty";
  const questionField = mapping.questionField || "scenario";
  const correctField = mapping.correctField || "correct_option";
  const explanationField = mapping.explanationField || "explanation";
  const tagsField = mapping.tagsField || "services";

  const defaultMode = cfg.mode === "exam" ? "exam" : "study";
  const passScorePct = Number.isFinite(Number(cfg.passScore)) ? Number(cfg.passScore) : 72;
  const allowRetry = cfg.allowRetry !== false;
  const timerMinutes = Math.max(0, Number(cfg.timerMinutes) || 0);
  const storageKey = `livy_quiz_${cfg.storageKey || widget?.id || "default"}`;

  const rawQuestions = useMemo(() => {
    const sqlRows = Array.isArray(data?.rows) ? data.rows : [];
    const inlineRows = Array.isArray(cfg.questions) ? cfg.questions : [];
    const source = sqlRows.length > 0 ? sqlRows : inlineRows;
    return source.map((row, idx) => {
      const options = normalizeOptionList(row, mapping);
      const correctKeys = parseCorrectKeys(row[correctField] ?? row.correct_option ?? row.correct ?? "");
      return {
        id: String(row[idField] ?? row.id ?? `Q${String(idx + 1).padStart(2, "0")}`),
        domain: String(row[domainField] ?? row.domain ?? "General"),
        difficulty: String(row[difficultyField] ?? row.difficulty ?? ""),
        tags: String(row[tagsField] ?? row.tags ?? ""),
        question: String(row[questionField] ?? row.question ?? row.prompt ?? ""),
        options,
        correctKeys,
        isMulti: correctKeys.length > 1,
        explanation: String(row[explanationField] ?? row.explanation ?? ""),
      };
    });
  }, [data?.rows, cfg.questions, mapping, idField, domainField, difficultyField, questionField, correctField, explanationField, tagsField]);

  const savedInit = useMemo(() => loadSavedState(storageKey), [storageKey]);

  const [mode, setMode] = useState(savedInit?.mode || defaultMode);
  const [shuffleSeed, setShuffleSeed] = useState(savedInit?.shuffleSeed || (cfg.shuffleQuestions ? "s1" : ""));
  const [domainFilter, setDomainFilter] = useState(savedInit?.domainFilter || "ALL");
  const [statusFilter, setStatusFilter] = useState(savedInit?.statusFilter || "ALL");
  const [currentIndex, setCurrentIndex] = useState(Number(savedInit?.currentIndex) || 0);
  const [attempts, setAttempts] = useState(savedInit?.attempts || {}); // { [qid]: { selected: string[], submitted: boolean, isCorrect: boolean } }
  const [flags, setFlags] = useState(savedInit?.flags || {}); // { [qid]: boolean }
  const [examFinished, setExamFinished] = useState(Boolean(savedInit?.examFinished));
  const [showSummary, setShowSummary] = useState(false);
  const [remainingSec, setRemainingSec] = useState(
    savedInit?.remainingSec !== undefined ? Number(savedInit.remainingSec) : timerMinutes * 60
  );
  const [timerRunning, setTimerRunning] = useState(timerMinutes > 0 && !savedInit?.examFinished);

  // Persist session state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          mode,
          shuffleSeed,
          domainFilter,
          statusFilter,
          currentIndex,
          attempts,
          flags,
          examFinished,
          remainingSec,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, mode, shuffleSeed, domainFilter, statusFilter, currentIndex, attempts, flags, examFinished, remainingSec]);

  // Countdown timer tick
  useEffect(() => {
    if (!timerRunning || timerMinutes <= 0 || examFinished) return;
    const id = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setExamFinished(true);
          setShowSummary(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, timerMinutes, examFinished]);

  const domains = useMemo(() => {
    const set = new Set();
    rawQuestions.forEach((q) => {
      if (q.domain) set.add(q.domain);
    });
    return ["ALL", ...Array.from(set)];
  }, [rawQuestions]);

  const orderedQuestions = useMemo(() => {
    return shuffleSeed ? seededShuffle(rawQuestions, shuffleSeed) : rawQuestions;
  }, [rawQuestions, shuffleSeed]);

  const filteredQuestions = useMemo(() => {
    return orderedQuestions.filter((q) => {
      if (domainFilter !== "ALL" && q.domain !== domainFilter) return false;
      const att = attempts[q.id];
      if (statusFilter === "unanswered" && att?.submitted) return false;
      if (statusFilter === "correct" && (!att?.submitted || !att.isCorrect)) return false;
      if (statusFilter === "incorrect" && (!att?.submitted || att.isCorrect)) return false;
      if (statusFilter === "flagged" && !flags[q.id]) return false;
      return true;
    });
  }, [orderedQuestions, domainFilter, statusFilter, attempts, flags]);

  const safeIndex = filteredQuestions.length > 0 ? Math.min(currentIndex, filteredQuestions.length - 1) : 0;
  const currentQ = filteredQuestions[safeIndex] || null;
  const currentAtt = currentQ ? attempts[currentQ.id] || { selected: [], submitted: false, isCorrect: false } : null;

  const displayedOptions = useMemo(() => {
    if (!currentQ) return [];
    if (!cfg.shuffleOptions) return currentQ.options;
    const shuffled = seededShuffle(currentQ.options, `${shuffleSeed || "opt"}_${currentQ.id}`);
    return shuffled;
  }, [currentQ, cfg.shuffleOptions, shuffleSeed]);

  const stats = useMemo(() => {
    let answered = 0;
    let correct = 0;
    let incorrect = 0;
    let flagged = 0;
    const byDomain = {};
    rawQuestions.forEach((q) => {
      if (!byDomain[q.domain]) {
        byDomain[q.domain] = { domain: q.domain, total: 0, answered: 0, correct: 0 };
      }
      byDomain[q.domain].total += 1;
      if (flags[q.id]) flagged += 1;
      const att = attempts[q.id];
      if (att?.submitted) {
        answered += 1;
        byDomain[q.domain].answered += 1;
        if (att.isCorrect) {
          correct += 1;
          byDomain[q.domain].correct += 1;
        } else {
          incorrect += 1;
        }
      }
    });
    const accuracy = answered > 0 ? Math.round((correct / answered) * 1000) / 10 : 0;
    const scaledScore = answered > 0 ? Math.round(100 + 900 * (correct / answered)) : 0;
    const total = rawQuestions.length;
    const pctDone = total > 0 ? Math.round((answered / total) * 100) : 0;
    return {
      total,
      answered,
      correct,
      incorrect,
      flagged,
      accuracy,
      scaledScore,
      pctDone,
      passed: accuracy >= passScorePct,
      domains: Object.values(byDomain),
    };
  }, [rawQuestions, attempts, flags, passScorePct]);

  const revealResult = Boolean(currentAtt?.submitted && (mode === "study" || examFinished));

  const toggleOption = useCallback(
    (optKey) => {
      if (!currentQ) return;
      if (currentAtt?.submitted && (!allowRetry || mode === "exam") && !examFinished) return;
      if (examFinished) return;
      setAttempts((prev) => {
        const existing = prev[currentQ.id] || { selected: [], submitted: false, isCorrect: false };
        let nextSel;
        if (currentQ.isMulti) {
          nextSel = existing.selected.includes(optKey)
            ? existing.selected.filter((k) => k !== optKey)
            : [...existing.selected, optKey];
        } else {
          nextSel = [optKey];
        }
        return {
          ...prev,
          [currentQ.id]: {
            ...existing,
            selected: nextSel,
            submitted: allowRetry && existing.submitted ? false : existing.submitted,
          },
        };
      });
    },
    [currentQ, currentAtt, allowRetry, mode, examFinished]
  );

  const submitCurrent = useCallback(() => {
    if (!currentQ || !currentAtt || currentAtt.selected.length === 0) return;
    const ok = isCorrectSelection(currentAtt.selected, currentQ.correctKeys);
    setAttempts((prev) => ({
      ...prev,
      [currentQ.id]: {
        selected: currentAtt.selected,
        submitted: true,
        isCorrect: ok,
      },
    }));
  }, [currentQ, currentAtt]);

  const toggleFlag = useCallback(() => {
    if (!currentQ) return;
    setFlags((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }));
  }, [currentQ]);

  const goPrev = useCallback(() => {
    setCurrentIndex((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    setCurrentIndex((i) => Math.min(Math.max(0, filteredQuestions.length - 1), i + 1));
  }, [filteredQuestions.length]);

  const resetQuiz = useCallback(() => {
    setAttempts({});
    setFlags({});
    setCurrentIndex(0);
    setExamFinished(false);
    setShowSummary(false);
    setRemainingSec(timerMinutes * 60);
    setTimerRunning(timerMinutes > 0);
  }, [timerMinutes]);

  const triggerShuffle = useCallback(() => {
    setShuffleSeed((prev) => (prev ? "" : String(Date.now())));
    setCurrentIndex(0);
  }, []);

  // Keyboard shortcuts when widget container is focused
  const handleKeyDown = (e) => {
    if (!currentQ) return;
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      goNext();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!currentAtt?.submitted && currentAtt?.selected?.length > 0) {
        submitCurrent();
      } else {
        goNext();
      }
    } else if (/^[a-fA-F]$/.test(e.key)) {
      const upper = e.key.toUpperCase();
      if (displayedOptions.some((o) => o.key === upper)) {
        e.preventDefault();
        toggleOption(upper);
      }
    }
  };

  if (rawQuestions.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-6 text-center text-xs text-(--color-text-muted)">
        No quiz questions loaded. Provide SQL query results or add inline <code className="mx-1 px-1 rounded bg-(--color-bg-tertiary)">quizConfig.questions</code>.
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="flex flex-col h-full gap-3 p-1 outline-none focus:ring-1 focus:ring-(--color-accent)/30 rounded-lg overflow-hidden"
    >
      {/* Top Toolbar: Mode, Progress, Timer, Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-(--color-border)/70">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-(--color-border) bg-(--color-bg-primary) p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setMode("study")}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-colors ${
                mode === "study"
                  ? "bg-(--color-accent) text-white font-medium"
                  : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
              }`}
            >
              <BookOpen size={11} />
              Study
            </button>
            <button
              type="button"
              onClick={() => setMode("exam")}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-colors ${
                mode === "exam"
                  ? "bg-(--color-accent) text-white font-medium"
                  : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
              }`}
            >
              <ClipboardCheck size={11} />
              Exam
            </button>
          </div>

          <select
            value={domainFilter}
            onChange={(e) => {
              setDomainFilter(e.target.value);
              setCurrentIndex(0);
            }}
            className="px-2 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-[11px] text-(--color-text-primary) outline-none max-w-[190px]"
          >
            {domains.map((d) => (
              <option key={d} value={d}>
                {d === "ALL" ? "All Domains" : d.replace("Design ", "").replace(" Architectures", "")}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentIndex(0);
            }}
            className="px-2 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-[11px] text-(--color-text-primary) outline-none"
          >
            <option value="ALL">All ({stats.total})</option>
            <option value="unanswered">Unanswered ({stats.total - stats.answered})</option>
            <option value="correct">Correct ({stats.correct})</option>
            <option value="incorrect">Incorrect ({stats.incorrect})</option>
            <option value="flagged">Flagged ({stats.flagged})</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          {timerMinutes > 0 && (
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              title={timerRunning ? "Pause timer" : "Resume timer"}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-mono tabular-nums cursor-pointer ${
                remainingSec < 300
                  ? "border-(--color-error)/50 bg-(--color-error)/10 text-(--color-error)"
                  : "border-(--color-border) bg-(--color-bg-primary) text-(--color-text-primary)"
              }`}
            >
              <Timer size={12} />
              {formatDuration(remainingSec)}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSummary((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:border-(--color-accent)/50 text-(--color-text-primary) cursor-pointer"
          >
            <Award size={12} />
            Score: {stats.accuracy}% ({stats.scaledScore}/1000)
          </button>
          <button
            type="button"
            onClick={triggerShuffle}
            title="Shuffle question order"
            className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
              shuffleSeed
                ? "border-(--color-accent) bg-(--color-accent)/15 text-(--color-accent)"
                : "border-(--color-border) bg-(--color-bg-primary) text-(--color-text-secondary) hover:text-(--color-text-primary)"
            }`}
          >
            <Shuffle size={12} />
          </button>
          <button
            type="button"
            onClick={resetQuiz}
            title="Reset all attempts"
            className="p-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-(--color-text-secondary) hover:text-(--color-error) hover:border-(--color-error)/40 cursor-pointer"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-(--color-text-secondary)">
          <span>
            Answered <strong className="text-(--color-text-primary)">{stats.answered}</strong> / {stats.total} ({stats.pctDone}%)
          </span>
          <span className="flex items-center gap-2">
            <span className="text-emerald-500 font-medium">{stats.correct} correct</span>
            <span className="text-rose-500 font-medium">{stats.incorrect} wrong</span>
            {stats.flagged > 0 && <span className="text-amber-500 font-medium">{stats.flagged} flagged</span>}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-(--color-bg-tertiary) overflow-hidden">
          <div
            className="h-full bg-(--color-accent) transition-all duration-300"
            style={{ width: `${stats.pctDone}%` }}
          />
        </div>
      </div>

      {/* Summary View */}
      {showSummary ? (
        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          <div
            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
              stats.answered > 0 && stats.passed
                ? "border-emerald-500/40 bg-emerald-500/10"
                : "border-(--color-border) bg-(--color-bg-primary)"
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-(--color-text-primary)">
                {stats.answered === 0
                  ? "No questions submitted yet"
                  : stats.passed
                  ? "Passing Score Reached!"
                  : `Below ${passScorePct}% Pass Threshold`}
              </div>
              <div className="text-xs text-(--color-text-secondary)">
                {stats.correct} / {stats.answered} answered correctly • Scaled score:{" "}
                <strong className="text-(--color-text-primary)">{stats.scaledScore} / 1000</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSummary(false)}
              className="px-3 py-1.5 rounded-lg bg-(--color-accent) text-white text-xs font-medium cursor-pointer"
            >
              Back to Questions
            </button>
          </div>

          <div className="space-y-2">
            {stats.domains.map((d) => {
              const pct = d.answered > 0 ? Math.round((d.correct / d.answered) * 100) : 0;
              return (
                <div key={d.domain} className="p-2.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary)">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-(--color-text-primary)">{d.domain}</span>
                    <span className="font-mono text-(--color-text-secondary)">
                      {d.correct}/{d.answered} answered ({d.total} total) — {pct}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-(--color-bg-tertiary) overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        pct >= passScorePct ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-rose-500"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : !currentQ ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-(--color-text-muted)">
          <p>No questions match the current filters.</p>
          <button
            type="button"
            onClick={() => {
              setDomainFilter("ALL");
              setStatusFilter("ALL");
            }}
            className="px-3 py-1 rounded-lg border border-(--color-border) text-(--color-text-primary) hover:border-(--color-accent) cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        /* Active Question Area */
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto gap-3 pr-1">
          {/* Metadata row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded-md bg-(--color-accent)/15 text-(--color-accent) font-mono font-semibold">
                {currentQ.id}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-(--color-bg-tertiary) text-(--color-text-secondary)">
                {currentQ.domain.replace("Design ", "").replace(" Architectures", "")}
              </span>
              {currentQ.difficulty && (
                <span className="px-2 py-0.5 rounded-md bg-(--color-bg-tertiary) text-(--color-text-secondary)">
                  {currentQ.difficulty}
                </span>
              )}
              {currentQ.tags && (
                <span className="px-2 py-0.5 rounded-md border border-(--color-border) text-(--color-text-muted)">
                  {currentQ.tags}
                </span>
              )}
              {currentQ.isMulti && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 font-medium">
                  Select {currentQ.correctKeys.length}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={toggleFlag}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                flags[currentQ.id]
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-500 font-medium"
                  : "border-(--color-border) text-(--color-text-secondary) hover:text-amber-500"
              }`}
            >
              <Flag size={11} />
              {flags[currentQ.id] ? "Flagged" : "Flag"}
            </button>
          </div>

          {/* Scenario Text */}
          <div className="text-sm leading-relaxed text-(--color-text-primary) whitespace-pre-wrap">
            {currentQ.question}
          </div>

          {/* Options */}
          <div className="space-y-2">
            {displayedOptions.map((opt) => {
              const isSelected = currentAtt.selected.includes(opt.key);
              const isCorrectKey = currentQ.correctKeys.includes(opt.key);
              let styleClass =
                "border-(--color-border) bg-(--color-bg-primary) hover:border-(--color-accent)/60 text-(--color-text-primary)";
              if (revealResult) {
                if (isCorrectKey) {
                  styleClass = "border-emerald-500/70 bg-emerald-500/12 text-(--color-text-primary)";
                } else if (isSelected && !isCorrectKey) {
                  styleClass = "border-rose-500/70 bg-rose-500/12 text-(--color-text-primary)";
                } else {
                  styleClass = "border-(--color-border)/60 bg-(--color-bg-primary)/60 text-(--color-text-muted)";
                }
              } else if (isSelected) {
                styleClass = "border-(--color-accent) bg-(--color-accent)/12 text-(--color-text-primary)";
              }

              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => toggleOption(opt.key)}
                  className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-xl border text-left text-xs leading-relaxed cursor-pointer transition-colors ${styleClass}`}
                >
                  <span
                    className={`mt-0.5 shrink-0 w-5 h-5 rounded-md flex items-center justify-center font-mono text-[11px] font-semibold border ${
                      revealResult && isCorrectKey
                        ? "bg-emerald-500 text-white border-emerald-500"
                        : revealResult && isSelected && !isCorrectKey
                        ? "bg-rose-500 text-white border-rose-500"
                        : isSelected
                        ? "bg-(--color-accent) text-white border-(--color-accent)"
                        : "bg-(--color-bg-tertiary) text-(--color-text-secondary) border-(--color-border)"
                    }`}
                  >
                    {opt.key}
                  </span>
                  <span className="flex-1">{opt.text}</span>
                  {revealResult && isCorrectKey && <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-500" />}
                  {revealResult && isSelected && !isCorrectKey && <XCircle size={15} className="shrink-0 mt-0.5 text-rose-500" />}
                </button>
              );
            })}
          </div>

          {/* Feedback / Explanation */}
          {revealResult && cfg.showExplanationOnSubmit !== false && (
            <div
              className={`p-3 rounded-xl border text-xs leading-relaxed ${
                currentAtt.isCorrect
                  ? "border-emerald-500/40 bg-emerald-500/10 text-(--color-text-primary)"
                  : "border-rose-500/40 bg-rose-500/10 text-(--color-text-primary)"
              }`}
            >
              <div className="font-semibold mb-1">
                {currentAtt.isCorrect
                  ? `Correct! (${currentQ.correctKeys.join(", ")})`
                  : `Incorrect — Correct answer: ${currentQ.correctKeys.join(", ")}`}
              </div>
              {currentQ.explanation && <p className="text-(--color-text-secondary)">{currentQ.explanation}</p>}
            </div>
          )}
        </div>
      )}

      {/* Footer Navigation */}
      {!showSummary && currentQ && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-(--color-border)/70">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={goPrev}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-primary) hover:border-(--color-accent)/60 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft size={13} />
              Prev
            </button>
            <span className="px-2 text-[11px] font-mono text-(--color-text-secondary)">
              {safeIndex + 1} / {filteredQuestions.length}
            </span>
            <button
              type="button"
              disabled={safeIndex >= filteredQuestions.length - 1}
              onClick={goNext}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-primary) hover:border-(--color-accent)/60 disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight size={13} />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {mode === "exam" && !examFinished && (
              <button
                type="button"
                onClick={() => {
                  setExamFinished(true);
                  setTimerRunning(false);
                  setShowSummary(true);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-500 text-xs font-medium cursor-pointer"
              >
                Finish Exam
              </button>
            )}
            <button
              type="button"
              disabled={currentAtt.selected.length === 0 || (currentAtt.submitted && mode === "study" && !allowRetry)}
              onClick={submitCurrent}
              className="px-3.5 py-1.5 rounded-lg bg-(--color-accent) hover:opacity-90 text-white text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              {currentAtt.submitted ? (mode === "study" ? "Update Answer" : "Saved") : "Submit Answer"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
