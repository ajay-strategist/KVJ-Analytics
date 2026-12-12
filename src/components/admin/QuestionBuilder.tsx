"use client";

import React, { useEffect, useState, useId, useRef } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Loader2,
  ArrowUp,
  ArrowDown,
  HelpCircle,
  GripVertical,
  FileCode,
  Search,
  Upload,
  Image as ImageIcon,
  Link2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { formatStemHtml } from "@/components/assessment/TestTakingWidget";
import dynamic from "next/dynamic";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { sql } from "@codemirror/lang-sql";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), { ssr: false });

const QUESTION_TYPES = [
  { value: "single", label: "Single Choice", hint: "One correct (radio)" },
  { value: "multiple", label: "Multiple Choice", hint: "Many correct (checkboxes)" },
  { value: "truefalse", label: "True / False", hint: "Boolean" },
  { value: "fillblank", label: "Fill in the Blank", hint: "Text / dropdown" },
  { value: "dragdrop", label: "Drag & Drop", hint: "Matching pairs" },
  { value: "dragtable", label: "Drag & Drop to Table", hint: "Drag items directly into table cells" },
  { value: "pivot_table", label: "Pivot Table", hint: "Source table + Draggable labels to Target Pivot Table" },
  { value: "sequence", label: "Sequence", hint: "Reorder steps" },
  { value: "matrix", label: "Matrix / Grid", hint: "Rows × columns" },
  { value: "code", label: "Code", hint: "Sandbox execution" },
];

export function isImageUrl(url: string): boolean {
  if (!url) return false;
  const cleanUrl = url.trim().toLowerCase();
  if (
    cleanUrl.includes("drive.google.com") ||
    cleanUrl.includes("googleusercontent.com") ||
    cleanUrl.includes("docs.google.com") ||
    cleanUrl.includes("onedrive.live.com") ||
    cleanUrl.includes("dropbox.com")
  ) {
    return true;
  }
  return cleanUrl.startsWith("http") && (
    cleanUrl.endsWith(".png") ||
    cleanUrl.endsWith(".jpg") ||
    cleanUrl.endsWith(".jpeg") ||
    cleanUrl.endsWith(".gif") ||
    cleanUrl.endsWith(".svg") ||
    cleanUrl.endsWith(".webp") ||
    cleanUrl.match(/\.(png|jpg|jpeg|gif|svg|webp)(\?|$)/i) !== null
  );
}

export function getDirectImageUrl(url: string): string {
  if (!url) return "";
  const trimmed = url.trim();

  // 1. Google Drive (file/d/ID, open?id=ID, uc?id=ID, thumbnail?id=ID, etc.)
  if (
    trimmed.includes("drive.google.com") ||
    trimmed.includes("docs.google.com") ||
    trimmed.includes("googleusercontent.com")
  ) {
    const matchD = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (matchD && matchD[1]) {
      return `https://lh3.googleusercontent.com/d/${matchD[1]}`;
    }
    const matchId = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (matchId && matchId[1]) {
      return `https://lh3.googleusercontent.com/d/${matchId[1]}`;
    }
  }

  // 2. OneDrive
  if (trimmed.includes("onedrive.live.com") && trimmed.includes("/redir?")) {
    return trimmed.replace("/redir?", "/download?");
  }

  // 3. Dropbox
  if (trimmed.includes("dropbox.com")) {
    return trimmed.replace("?dl=0", "?raw=1").replace("&dl=0", "&raw=1");
  }

  return trimmed;
}

export const handleGoogleDriveImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
  const target = e.currentTarget;
  const currentSrc = target.src;
  if (currentSrc.includes("lh3.googleusercontent.com/d/")) {
    const fileId = currentSrc.split("/d/")[1]?.split("?")[0]?.split("/")[0]?.split("=")[0];
    if (fileId) {
      target.src = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`;
      return;
    }
  } else if (currentSrc.includes("drive.google.com/thumbnail")) {
    const match = currentSrc.match(/id=([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
      target.src = `/api/media-proxy?id=${match[1]}`;
      return;
    }
  }
  target.style.display = "none";
};

export function normalizeQuestionConfig(q: any) {
  let config = q.config;
  if (typeof config === "string") {
    try {
      config = JSON.parse(config);
    } catch {
      config = {};
    }
  }
  config = config || {};

  if (q.type === "single" || q.type === "multiple") {
    const { correctIndex: existingIndex, correctIndexes: existingIndexes, ...baseConfig } = config;
    const answerKeyField =
      q.type === "single"
        ? { correctIndex: existingIndex ?? 0 }
        : { correctIndexes: Array.isArray(existingIndexes) ? existingIndexes : [0] };

    if (!baseConfig?.options || !Array.isArray(baseConfig.options) || baseConfig.options.length === 0) {
      config = {
        ...baseConfig,
        options: ["Option 1", "Option 2"],
        optionImages: ["", ""],
        ...answerKeyField,
      };
    } else {
      const optImgs = Array.isArray(baseConfig.optionImages)
        ? [...baseConfig.optionImages]
        : baseConfig.options.map((opt: string) => isImageUrl(opt) ? opt : "");
      while (optImgs.length < baseConfig.options.length) {
        optImgs.push("");
      }
      config = {
        ...baseConfig,
        optionImages: optImgs,
        ...answerKeyField,
      };
    }
  } else if (q.type === "truefalse") {
    config = {
      correct: config?.correct ?? true,
      explanation: config?.explanation || "",
      ...config,
    };
  } else if (q.type === "fillblank") {
    config = {
      blanks: Array.isArray(config?.blanks) && config.blanks.length > 0 ? config.blanks : ["Answer 1"],
      ...config,
    };
  } else if (q.type === "dragdrop") {
    config = {
      left: Array.isArray(config?.left) && config.left.length > 0 ? config.left : ["Left Item A"],
      right: Array.isArray(config?.right) && config.right.length > 0 ? config.right : ["Right Item A"],
      correctPairs: Array.isArray(config?.correctPairs) ? config.correctPairs : [[0, 0]],
      ...config,
    };
  } else if (q.type === "dragtable") {
    config = {
      headers: Array.isArray(config?.headers) && config.headers.length > 0 ? config.headers : ["Region", "Quarter 1", "Answer area"],
      rows: Array.isArray(config?.rows) && config.rows.length > 0 ? config.rows : [["North", "100", "{{Label 1}}"]],
      correct: config?.correct || { "Label 1": "200" },
      labels: Array.isArray(config?.labels) ? config.labels : ["200", "300"],
      ...config,
    };
  } else if (q.type === "sequence") {
    config = {
      items: Array.isArray(config?.items) && config.items.length > 0 ? config.items : ["First Step", "Second Step"],
      ...config,
    };
  } else if (q.type === "matrix") {
    config = {
      rows: Array.isArray(config?.rows) && config.rows.length > 0 ? config.rows : ["Row 1"],
      columns: Array.isArray(config?.columns) && config.columns.length > 0 ? config.columns : ["Col 1"],
      correct: config?.correct || { 0: 0 },
      ...config,
    };
  } else if (q.type === "code") {
    config = {
      language: config?.language || "python",
      starterCode: config?.starterCode ?? "# Write your Python code here\n",
      testCases: Array.isArray(config?.testCases) ? config.testCases : [],
      ...config,
    };
  } else if (q.type === "pivot_table") {
    config = {
      sourceMode: config?.sourceMode || "table",
      sourceTable: config?.sourceTable || {
        headers: ["School", "Class", "Format", "Certified teacher"],
        rows: [
          ["School A", "Networking", "In Person", "6"],
          ["School A", "Networking", "Virtual", "5"],
          ["School A", "Data Analytics", "In Person", "2"],
          ["School A", "Data Analytics", "Virtual", "3"],
          ["School B", "Networking", "In Person", "9"],
          ["School B", "Networking", "Virtual", "7"],
          ["School B", "Data Analytics", "In Person", "2"],
          ["School B", "Data Analytics", "Virtual", "4"],
        ],
      },
      sourceImage: config?.sourceImage || "",
      labels: Array.isArray(config?.labels) ? config.labels : ["Data Analytics", "Networking", "In-Person", "Virtual", "School A", "School B"],
      targetTable: config?.targetTable || {
        rows: [
          ["", "{{Label 1}}", "{{Label 2}}"],
          ["{{Label 3}}", "11", "5"],
          ["{{Label 4}}", "16", "6"],
        ],
      },
      correct: config?.correct || {
        "Label 1": "Networking",
        "Label 2": "Data Analytics",
        "Label 3": "School A",
        "Label 4": "School B",
      },
      ...config,
    };
  }
  return config;
}

interface QuestionBuilderProps {
  testId: string;
}

export function QuestionBuilder({ testId }: QuestionBuilderProps) {
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [questionForm, setQuestionForm] = useState<any>({});
  const [uploadingOptionIdx, setUploadingOptionIdx] = useState<number | null>(null);
  const [csvInput, setCsvInput] = useState("");
  const fileId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (editingQuestionId && formRef.current) {
      formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [editingQuestionId]);

  const handleUploadOptionImage = async (file: File, idx: number) => {
    if (!file) return;
    setUploadingOptionIdx(idx);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setQuestionForm((prev: any) => {
        const currentOptions = [...(prev.config?.options || [])];
        const currentOptionImages = [...(prev.config?.optionImages || [])];
        while (currentOptionImages.length < currentOptions.length) {
          currentOptionImages.push("");
        }
        currentOptionImages[idx] = data.url;
        if (!currentOptions[idx]?.trim()) {
          currentOptions[idx] = `Option ${idx + 1}`;
        }
        return {
          ...prev,
          config: {
            ...prev.config,
            options: currentOptions,
            optionImages: currentOptionImages,
          },
        };
      });
    } catch (err: any) {
      alert("Option image upload failed: " + (err.message || String(err)));
    } finally {
      setUploadingOptionIdx(null);
    }
  };

  const handleSetOptionImageUrl = (url: string, idx: number) => {
    setQuestionForm((prev: any) => {
      const currentOptions = [...(prev.config?.options || [])];
      const currentOptionImages = [...(prev.config?.optionImages || [])];
      while (currentOptionImages.length < currentOptions.length) {
        currentOptionImages.push("");
      }
      currentOptionImages[idx] = url;
      if (url && !currentOptions[idx]?.trim()) {
        currentOptions[idx] = `Option ${idx + 1}`;
      }
      return {
        ...prev,
        config: {
          ...prev.config,
          options: currentOptions,
          optionImages: currentOptionImages,
        },
      };
    });
  };

  const handleRemoveOptionImage = (idx: number) => {
    setQuestionForm((prev: any) => {
      const currentOptionImages = [...(prev.config?.optionImages || [])];
      if (currentOptionImages[idx] !== undefined) {
        currentOptionImages[idx] = "";
      }
      return {
        ...prev,
        config: {
          ...prev.config,
          optionImages: currentOptionImages,
        },
      };
    });
  };

  // Question Bank States
  const [showImportModal, setShowImportModal] = useState(false);
  const [bankQuestions, setBankQuestions] = useState<any[]>([]);
  const [bankLoading, setBankLoading] = useState(false);
  const [bankSearch, setBankSearch] = useState("");
  const [selectedBankQuestionIds, setSelectedBankQuestionIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);

  const fetchBankQuestions = async () => {
    setBankLoading(true);
    try {
      const res = await fetch("/api/admin/question-bank");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setBankQuestions(data.questions || []);
    } catch (err: any) {
      console.error("Failed to load bank questions:", err);
    } finally {
      setBankLoading(false);
    }
  };

  useEffect(() => {
    if (showImportModal) {
      fetchBankQuestions();
    }
  }, [showImportModal]);

  const toggleSelectBankQuestion = (id: string) => {
    setSelectedBankQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleImportSelected = async () => {
    if (selectedBankQuestionIds.size === 0) return;
    setImporting(true);
    try {
      const questionsToImport = bankQuestions.filter((q) => selectedBankQuestionIds.has(q.id));
      const maxOrder = questions.reduce((max, q) => Math.max(max, q.display_order || 0), 0);
      
      await Promise.all(
        questionsToImport.map(async (q, idx) => {
          const payload = {
            test_id: testId,
            type: q.type,
            stem: q.stem,
            marks: q.marks ?? 1,
            config: q.config,
            image_url: q.image_url || null,
            display_order: maxOrder + idx + 1,
          };
          
          await fetch("/api/admin/questions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        })
      );
      
      await fetchQuestions();
      setShowImportModal(false);
      setSelectedBankQuestionIds(new Set());
    } catch (err: any) {
      console.error("Failed to import questions:", err);
      alert("Error importing questions.");
    } finally {
      setImporting(false);
    }
  };

  const getExtensions = (lang: string) => {
    try {
      if (lang === "python" && typeof python === "function") return [python()];
      if ((lang === "javascript" || lang === "js") && typeof javascript === "function") return [javascript()];
      if (lang === "sql" && typeof sql === "function") return [sql()];
    } catch (e) {
      console.error("CodeMirror extension error:", e);
    }
    return [];
  };

  const insertHtml = (tagOpen: string, tagClose: string = "") => {
    const textarea = document.getElementById("question-stem-textarea") as HTMLTextAreaElement;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const selected = text.substring(start, end);
    
    const replacement = tagOpen + selected + tagClose;
    const newText = text.substring(0, start) + replacement + text.substring(end);
    
    setQuestionForm((prev: any) => ({ ...prev, stem: newText }));
    
    // Restore focus and selection
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + tagOpen.length, start + tagOpen.length + selected.length);
    }, 0);
  };

  const fetchQuestions = async () => {
    if (!testId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/questions?test_id=${testId}&_t=${Date.now()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const parsed = (data.questions || []).map((q: any) => {
        let config = q.config;
        if (typeof config === "string") {
          try {
            config = JSON.parse(config);
          } catch {
            config = {};
          }
        }
        return { ...q, config };
      });
      setQuestions(parsed);
    } catch (err: any) {
      console.error("Failed to load questions:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuestions();
    setEditingQuestionId(null);
    setQuestionForm({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testId]);

  const handleTypeChange = (type: string) => {
    let defaultConfig: any = {};
    if (type === "single") {
      defaultConfig = { options: ["Option 1", "Option 2"], optionImages: ["", ""], correctIndex: 0 };
    } else if (type === "multiple") {
      defaultConfig = { options: ["Option 1", "Option 2"], optionImages: ["", ""], correctIndexes: [0] };
    } else if (type === "truefalse") {
      defaultConfig = { correct: true };
    } else if (type === "dragdrop") {
      defaultConfig = { left: ["Left Item A"], right: ["Right Item A"], correctPairs: [[0, 0]] };
    } else if (type === "dragtable") {
      defaultConfig = {
        headers: ["Region", "Quarter 1", "Answer area"],
        rows: [
          ["North", "25000", "{{drop_0}}"]
        ],
        draggables: ["Average", "Max"],
        correct: {
          "drop_0": "Average"
        }
      };
    } else if (type === "pivot_table") {
      defaultConfig = {
        sourceMode: "table",
        sourceTable: {
          headers: ["School", "Class", "Format", "Certified teacher"],
          rows: [
            ["School A", "Networking", "In Person", "6"],
            ["School A", "Networking", "Virtual", "5"],
            ["School A", "Data Analytics", "In Person", "2"],
            ["School A", "Data Analytics", "Virtual", "3"],
            ["School B", "Networking", "In Person", "9"],
            ["School B", "Networking", "Virtual", "7"],
            ["School B", "Data Analytics", "In Person", "2"],
            ["School B", "Data Analytics", "Virtual", "4"],
          ],
        },
        sourceImage: "",
        labels: ["Data Analytics", "Networking", "In-Person", "Virtual", "School A", "School B"],
        targetTable: {
          rows: [
            ["", "{{Label 1}}", "{{Label 2}}"],
            ["{{Label 3}}", "11", "5"],
            ["{{Label 4}}", "16", "6"],
          ],
        },
        correct: {
          "Label 1": "Networking",
          "Label 2": "Data Analytics",
          "Label 3": "School A",
          "Label 4": "School B",
        },
      };
    } else if (type === "sequence") {
      defaultConfig = { items: ["Item 1", "Item 2"], correctOrder: [0, 1] };
    } else if (type === "fillblank") {
      defaultConfig = { template: "The capital of France is {{1}}.", blanks: [{ mode: "text", accepted: ["Paris"] }] };
    } else if (type === "matrix") {
      defaultConfig = { rows: ["Row 1", "Row 2"], columns: ["Column A", "Column B"], multiple: false, correct: [[0], [1]] };
    } else if (type === "code") {
      defaultConfig = { language: "python", starterCode: "# Write your Python code here\n", correctAnswer: "", testCases: [] };
    }
    setQuestionForm((prev: any) => ({
      ...prev,
      type,
      config: defaultConfig,
    }));
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testId) return;
    const isNew = editingQuestionId === "new";
    const method = isNew ? "POST" : "PATCH";

    let processedConfig = questionForm.config;
    if (questionForm.type === "single" && processedConfig && typeof processedConfig === "object") {
      processedConfig = { ...processedConfig };
      delete processedConfig.correctIndexes;
    } else if (questionForm.type === "multiple" && processedConfig && typeof processedConfig === "object") {
      processedConfig = { ...processedConfig };
      delete processedConfig.correctIndex;
    } else if (questionForm.type === "code") {
      const cleanTestCases = (questionForm.config?.testCases || [])
        .filter((tc: any) => tc.expectedOutput && tc.expectedOutput.trim())
        .map((tc: any) => ({
          stdin: "",
          expectedOutput: tc.expectedOutput || "",
        }));
      processedConfig = {
        ...questionForm.config,
        language: questionForm.config?.language || "python",
        starterCode: questionForm.config?.starterCode ?? "# Write your Python code here\n",
        correctAnswer: questionForm.config?.correctAnswer || "",
        testCases: cleanTestCases,
      };
    }

    const payload = {
      type: questionForm.type,
      stem: questionForm.stem,
      marks: questionForm.marks,
      config: processedConfig,
      image_url: questionForm.image_url || null,
      display_order: questionForm.display_order,
    };

    const nextOrder = questions.reduce((max, q) => Math.max(max, q.display_order || 0), 0) + 1;
    const body = isNew
      ? { ...payload, test_id: testId, display_order: nextOrder }
      : { ...payload, id: editingQuestionId };

    try {
      const res = await fetch("/api/admin/questions", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      if (data.question) {
        let config = data.question.config;
        if (typeof config === "string") {
          try { config = JSON.parse(config); } catch { config = {}; }
        }
        const savedQ = { ...data.question, config };
        setQuestions((prev) => {
          if (isNew) {
            return [...prev, savedQ];
          } else {
            return prev.map((q) => (q.id === savedQ.id ? savedQ : q));
          }
        });
      }

      setEditingQuestionId(null);
      await fetchQuestions();
    } catch (err: any) {
      alert(err.message || "Failed to save question");
    }
  };

  const handleDeleteQuestion = async (qId: string) => {
    if (!confirm("Are you sure you want to delete this question?")) return;
    // Optimistically remove from state
    setQuestions((prev) => prev.filter((q) => q.id !== qId));
    try {
      const res = await fetch("/api/admin/questions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: qId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await fetchQuestions();
    } catch (err: any) {
      alert(err.message || "Failed to delete question");
      await fetchQuestions();
    }
  };

  const handleMoveQuestion = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const listCopy = [...questions];
    const [moved] = listCopy.splice(index, 1);
    listCopy.splice(targetIdx, 0, moved);

    const updates = listCopy.map((q, idx) => ({ id: q.id, display_order: idx + 1 }));
    setQuestions(listCopy.map((q, idx) => ({ ...q, display_order: idx + 1 })));

    try {
      await Promise.all(
        updates.map((u) =>
          fetch("/api/admin/questions", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(u),
          })
        )
      );
      fetchQuestions();
    } catch (err) {
      console.error("Failed to move question:", err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-line pb-3">
        <h3 className="text-xs font-bold text-slate uppercase tracking-wider">Assessment Questions</h3>
        {!editingQuestionId && (
          <div className="flex gap-2">
            <Button
              onClick={() => {
                setEditingQuestionId("new");
                setQuestionForm({
                  type: "single",
                  stem: "",
                  marks: 1,
                  config: { options: ["Option 1", "Option 2"], optionImages: ["", ""], correctIndex: 0 },
                });
              }}
              className="px-3 py-1.5 bg-brand text-white text-xs font-bold"
            >
              + Add Question
            </Button>
            <Button
              type="button"
              onClick={() => setShowImportModal(true)}
              variant="secondary"
              className="px-3 py-1.5 text-xs font-bold"
            >
              Import from Question Bank
            </Button>
          </div>
        )}
      </div>

      {/* Add/Edit Question Form */}
      {editingQuestionId && (
        <form ref={formRef} onSubmit={handleSaveQuestion} className="bg-surface/50 border border-line p-5 rounded-xl space-y-4">
          <h3 className="text-xs font-bold text-ink uppercase tracking-wider">
            {editingQuestionId === "new" ? "New Question Details" : "Edit Question Details"}
          </h3>

          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-2">Question Type</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {QUESTION_TYPES.map((t) => (
                  <button
                    type="button"
                    key={t.value}
                    onClick={() => handleTypeChange(t.value)}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-all ${
                      questionForm.type === t.value
                        ? "border-brand bg-brand/10 text-brand shadow-sm"
                        : "border-line bg-white text-slate hover:border-brand/40 hover:text-ink"
                    }`}
                  >
                    <span className="block text-xs font-bold">{t.label}</span>
                    <span className="block text-[9px] font-medium opacity-70 mt-0.5">{t.hint}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="max-w-[180px]">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">Marks Assigned</label>
              <input
                type="number"
                required
                min={0.5}
                step="any"
                value={questionForm.marks || 1}
                onChange={(e) => setQuestionForm({ ...questionForm, marks: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded border border-line bg-white text-sm"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Question Prompt / Stem (HTML Allowed)</label>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => insertHtml("<strong>", "</strong>")}
                  className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer transition-colors border border-slate-300"
                  title="Bold"
                >
                  Bold
                </button>
                <button
                  type="button"
                  onClick={() => insertHtml("<em>", "</em>")}
                  className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer transition-colors border border-slate-300"
                  title="Italic"
                >
                  Italic
                </button>
                <button
                  type="button"
                  onClick={() => insertHtml("<p>", "</p>")}
                  className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer transition-colors border border-slate-300"
                  title="Paragraph"
                >
                  Paragraph
                </button>
                <button
                  type="button"
                  onClick={() => insertHtml("<pre><code>", "</code></pre>")}
                  className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer transition-colors border border-slate-300"
                  title="Code Block"
                >
                  Code
                </button>
                <button
                  type="button"
                  onClick={() => insertHtml("<br/>")}
                  className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer transition-colors border border-slate-300"
                  title="Line Break"
                >
                  BR
                </button>
                <button
                  type="button"
                  onClick={() => insertHtml('<img src="', '" alt="Image description" class="max-w-full h-auto rounded my-2 inline-block" />')}
                  className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer transition-colors border border-slate-300"
                  title="Insert Image Tag"
                >
                  Image Tag
                </button>
                <button
                  type="button"
                  onClick={() => insertHtml(
                    `<table class="min-w-full border border-slate-300 border-collapse my-2">
  <thead>
    <tr class="bg-slate-100">
      <th class="border border-slate-300 p-2 text-left">Header 1</th>
      <th class="border border-slate-300 p-2 text-left">Header 2</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td class="border border-slate-300 p-2">Row 1 Col 1</td>
      <td class="border border-slate-300 p-2">Row 1 Col 2</td>
    </tr>
  </tbody>
</table>`
                  )}
                  className="px-2.5 py-0.5 text-[9px] font-bold bg-[#10B981] hover:bg-[#10B981]/90 text-white rounded cursor-pointer transition-colors border border-[#10B981]"
                  title="Insert Table"
                >
                  + Add Table
                </button>
              </div>
            </div>
            <textarea
              id="question-stem-textarea"
              rows={4}
              required
              value={questionForm.stem || ""}
              onChange={(e) => setQuestionForm({ ...questionForm, stem: e.target.value })}
              className="w-full px-3 py-2.5 rounded border border-line bg-white text-sm font-mono"
              placeholder="e.g. <p>What is the output of the following code?</p>"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">
              Image URL / Attachment (Google Drive or OneDrive sharing link) — Optional
            </label>
            <input
              type="url"
              value={questionForm.image_url || ""}
              onChange={(e) => setQuestionForm({ ...questionForm, image_url: e.target.value })}
              className="w-full px-3 py-2 rounded border border-line bg-white text-sm"
              placeholder="e.g. https://drive.google.com/file/d/XYZ/view?usp=sharing"
            />
            {questionForm.image_url && (
              <div className="mt-2 border border-line rounded-lg p-2 bg-white max-w-sm">
                <span className="block text-[9px] font-bold text-slate uppercase mb-1">Image Preview:</span>
                <img
                  src={getDirectImageUrl(questionForm.image_url)}
                  alt="Question Preview"
                  className="max-h-40 w-auto object-contain rounded"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src.includes("lh3.googleusercontent.com/d/")) {
                      const fileId = target.src.split("/d/")[1]?.split("?")[0]?.split("/")[0]?.split("=")[0];
                      if (fileId) {
                        target.src = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`;
                        return;
                      }
                    } else if (target.src.includes("drive.google.com/thumbnail")) {
                      const match = target.src.match(/id=([a-zA-Z0-9_-]+)/);
                      if (match && match[1]) {
                        target.src = `/api/media-proxy?id=${match[1]}`;
                        return;
                      }
                    }
                    target.style.display = "none";
                    const nextSibling = target.nextElementSibling;
                    if (nextSibling) (nextSibling as HTMLElement).style.display = "block";
                  }}
                />
                <p className="text-[10px] text-error font-medium mt-1 hidden">
                  ⚠️ Failed to load image. Ensure it is a valid public shareable link.
                </p>
              </div>
            )}
          </div>

          {/* Tailored Config Editor Forms */}
          <div className="border-t border-line/60 pt-4 mt-4 space-y-4">
            {questionForm.type === "single" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">
                      Answer Options (Select the correct option)
                    </label>
                    <p className="text-[10px] text-slate-500">
                      Options can have text labels, chart/diagram images, or both.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => setQuestionForm((prev: any) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        options: [...(prev.config?.options || []), `Option ${(prev.config?.options || []).length + 1}`],
                        optionImages: [...(prev.config?.optionImages || []), ""],
                      },
                    }))}
                    variant="secondary"
                    className="py-1 px-3 text-xs"
                  >
                    + Add Option
                  </Button>
                </div>

                <div className="space-y-3">
                  {(questionForm.config?.options || []).map((opt: string, idx: number) => {
                    const optImage = questionForm.config?.optionImages?.[idx] || (isImageUrl(opt) ? opt : "");
                    const hasImage = Boolean(optImage);
                    const isUploading = uploadingOptionIdx === idx;

                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl border border-line bg-white shadow-xs space-y-2.5 transition-all"
                      >
                        <div className="flex items-center gap-2.5">
                          <label className="flex items-center gap-1.5 cursor-pointer shrink-0" title="Select as correct answer">
                            <input
                              type="radio"
                              name="correctIndex"
                              checked={Number(questionForm.config?.correctIndex) === idx}
                              onChange={() => setQuestionForm((prev: any) => ({
                                ...prev,
                                config: { ...prev.config, correctIndex: idx },
                              }))}
                              className="w-4 h-4 text-brand"
                            />
                            <span className="text-xs font-bold text-slate-700">Option {idx + 1}</span>
                          </label>

                          <div className="flex-1 min-w-0">
                            <input
                              type="text"
                              required={!hasImage}
                              value={opt}
                              onChange={(e) => {
                                const opts = [...questionForm.config.options];
                                opts[idx] = e.target.value;
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, options: opts },
                                }));
                              }}
                              placeholder={`Option ${idx + 1} label (e.g. Option ${idx + 1} or Chart Name)`}
                              className="w-full px-3 py-1.5 rounded-lg border border-line bg-surface/30 text-sm focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand"
                            />
                          </div>

                          {/* Image upload button */}
                          <label className="px-2.5 py-1.5 border border-line rounded-lg text-xs font-medium text-slate hover:text-ink hover:bg-surface cursor-pointer flex items-center gap-1.5 shrink-0 transition-colors">
                            {isUploading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            <span className="hidden sm:inline">{optImage ? "Change Image" : "Upload Image"}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              disabled={isUploading}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadOptionImage(file, idx);
                                e.target.value = "";
                              }}
                            />
                          </label>

                          <button
                            type="button"
                            disabled={(questionForm.config?.options || []).length <= 2}
                            onClick={() => {
                              const opts = [...questionForm.config.options];
                              opts.splice(idx, 1);
                              const optImgs = [...(questionForm.config?.optionImages || [])];
                              if (optImgs.length > idx) optImgs.splice(idx, 1);
                              let newCorrectIndex = questionForm.config.correctIndex;
                              if (newCorrectIndex >= opts.length) {
                                newCorrectIndex = Math.max(0, opts.length - 1);
                              }
                              setQuestionForm((prev: any) => ({
                                ...prev,
                                config: { ...prev.config, options: opts, optionImages: optImgs, correctIndex: newCorrectIndex },
                              }));
                            }}
                            className="p-1.5 text-error hover:bg-error/10 rounded-lg disabled:opacity-30 cursor-pointer shrink-0"
                            title="Remove Option"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Image URL input & live preview */}
                        <div className="pl-6 space-y-2">
                          <div className="flex items-center gap-2">
                            <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <input
                              type="url"
                              value={optImage}
                              onChange={(e) => handleSetOptionImageUrl(e.target.value, idx)}
                              placeholder="Or paste chart/image URL (Google Drive, OneDrive, or web image link)"
                              className="w-full px-2.5 py-1 text-xs rounded-lg border border-line/70 bg-surface/20 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand"
                            />
                            {optImage && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOptionImage(idx)}
                                className="text-[11px] text-error hover:underline shrink-0 font-medium"
                              >
                                Remove Image
                              </button>
                            )}
                          </div>

                          {optImage && (
                            <div className="flex items-start gap-3 p-2.5 rounded-xl border border-line bg-slate-50/80">
                              <img
                                src={getDirectImageUrl(optImage)}
                                alt={`Option ${idx + 1} preview`}
                                className="max-h-32 max-w-[240px] object-contain rounded-lg border border-line bg-white shadow-xs p-1"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (target.src.includes("lh3.googleusercontent.com/d/")) {
                                    const fileId = target.src.split("/d/")[1]?.split("?")[0]?.split("/")[0];
                                    if (fileId) {
                                      target.src = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1000`;
                                      return;
                                    }
                                  } else if (target.src.includes("drive.google.com/thumbnail?id=")) {
                                    const match = target.src.match(/id=([a-zA-Z0-9_-]+)/);
                                    if (match && match[1]) {
                                      target.src = `/api/media-proxy?id=${match[1]}`;
                                      return;
                                    }
                                  }
                                  target.style.display = "none";
                                  const parent = target.parentElement;
                                  if (parent) {
                                    const errMsg = parent.querySelector(".img-err");
                                    if (errMsg) (errMsg as HTMLElement).style.display = "block";
                                  }
                                }}
                              />
                              <div className="text-[11px] text-slate-500 space-y-1 min-w-0 flex-1">
                                <span className="font-bold text-ink block">Chart / Option Preview</span>
                                <span className="text-[10px] text-slate-400 block truncate">{optImage}</span>
                                <p className="img-err text-[10px] text-error font-medium hidden">
                                  ⚠️ Failed to load image. Ensure it is a valid public shareable link.
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {questionForm.type === "multiple" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">
                      Answer Options (Check all correct options)
                    </label>
                    <p className="text-[10px] text-slate-500">
                      Options can have text labels, chart/diagram images, or both.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => setQuestionForm((prev: any) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        options: [...(prev.config?.options || []), `Option ${(prev.config?.options || []).length + 1}`],
                        optionImages: [...(prev.config?.optionImages || []), ""],
                      },
                    }))}
                    variant="secondary"
                    className="py-1 px-3 text-xs"
                  >
                    + Add Option
                  </Button>
                </div>

                <div className="space-y-3">
                  {(questionForm.config?.options || []).map((opt: string, idx: number) => {
                    const currentIndexes = questionForm.config?.correctIndexes || [];
                    const isChecked = currentIndexes.includes(idx);
                    const optImage = questionForm.config?.optionImages?.[idx] || (isImageUrl(opt) ? opt : "");
                    const hasImage = Boolean(optImage);
                    const isUploading = uploadingOptionIdx === idx;

                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl border border-line bg-white shadow-xs space-y-2.5 transition-all"
                      >
                        <div className="flex items-center gap-2.5">
                          <label className="flex items-center gap-1.5 cursor-pointer shrink-0" title="Check if correct">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                let nextIndexes = [...currentIndexes];
                                if (e.target.checked) {
                                  nextIndexes.push(idx);
                                } else {
                                  nextIndexes = nextIndexes.filter((x) => x !== idx);
                                }
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, correctIndexes: nextIndexes },
                                }));
                              }}
                              className="w-4 h-4 rounded text-brand border-line"
                            />
                            <span className="text-xs font-bold text-slate-700">Option {idx + 1}</span>
                          </label>

                          <div className="flex-1 min-w-0">
                            <input
                              type="text"
                              required={!hasImage}
                              value={opt}
                              onChange={(e) => {
                                const opts = [...questionForm.config.options];
                                opts[idx] = e.target.value;
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, options: opts },
                                }));
                              }}
                              placeholder={`Option ${idx + 1} label (e.g. Option ${idx + 1} or Chart Name)`}
                              className="w-full px-3 py-1.5 rounded-lg border border-line bg-surface/30 text-sm focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand"
                            />
                          </div>

                          {/* Image upload button */}
                          <label className="px-2.5 py-1.5 border border-line rounded-lg text-xs font-medium text-slate hover:text-ink hover:bg-surface cursor-pointer flex items-center gap-1.5 shrink-0 transition-colors">
                            {isUploading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            <span className="hidden sm:inline">{optImage ? "Change Image" : "Upload Image"}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              disabled={isUploading}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadOptionImage(file, idx);
                                e.target.value = "";
                              }}
                            />
                          </label>

                          <button
                            type="button"
                            disabled={(questionForm.config?.options || []).length <= 2}
                            onClick={() => {
                              const opts = [...questionForm.config.options];
                              opts.splice(idx, 1);
                              const optImgs = [...(questionForm.config?.optionImages || [])];
                              if (optImgs.length > idx) optImgs.splice(idx, 1);
                              const nextIndexes = currentIndexes
                                .map((x: number) => (x > idx ? x - 1 : x))
                                .filter((x: number) => x < opts.length && x !== idx);
                              setQuestionForm((prev: any) => ({
                                ...prev,
                                config: { ...prev.config, options: opts, optionImages: optImgs, correctIndexes: nextIndexes },
                              }));
                            }}
                            className="p-1.5 text-error hover:bg-error/10 rounded-lg disabled:opacity-30 cursor-pointer shrink-0"
                            title="Remove Option"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Image URL input & live preview */}
                        <div className="pl-6 space-y-2">
                          <div className="flex items-center gap-2">
                            <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <input
                              type="url"
                              value={optImage}
                              onChange={(e) => handleSetOptionImageUrl(e.target.value, idx)}
                              placeholder="Or paste chart/image URL (Google Drive, OneDrive, or web image link)"
                              className="w-full px-2.5 py-1 text-xs rounded-lg border border-line/70 bg-surface/20 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand"
                            />
                            {optImage && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOptionImage(idx)}
                                className="text-[11px] text-error hover:underline shrink-0 font-medium"
                              >
                                Remove Image
                              </button>
                            )}
                          </div>

                          {optImage && (
                            <div className="flex items-start gap-3 p-2.5 rounded-xl border border-line bg-slate-50/80">
                              <img
                                src={getDirectImageUrl(optImage)}
                                alt={`Option ${idx + 1} preview`}
                                className="max-h-32 max-w-[240px] object-contain rounded-lg border border-line bg-white shadow-xs p-1"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (target.src.includes("lh3.googleusercontent.com/d/")) {
                                    const fileId = target.src.split("/d/")[1]?.split("?")[0]?.split("/")[0];
                                    if (fileId) {
                                      target.src = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1000`;
                                      return;
                                    }
                                  } else if (target.src.includes("drive.google.com/thumbnail?id=")) {
                                    const match = target.src.match(/id=([a-zA-Z0-9_-]+)/);
                                    if (match && match[1]) {
                                      target.src = `/api/media-proxy?id=${match[1]}`;
                                      return;
                                    }
                                  }
                                  target.style.display = "none";
                                  const parent = target.parentElement;
                                  if (parent) {
                                    const errMsg = parent.querySelector(".img-err");
                                    if (errMsg) (errMsg as HTMLElement).style.display = "block";
                                  }
                                }}
                              />
                              <div className="text-[11px] text-slate-500 space-y-1 min-w-0 flex-1">
                                <span className="font-bold text-ink block">Chart / Option Preview</span>
                                <span className="text-[10px] text-slate-400 block truncate">{optImage}</span>
                                <p className="img-err text-[10px] text-error font-medium hidden">
                                  ⚠️ Failed to load image. Ensure it is a valid public shareable link.
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {questionForm.type === "truefalse" && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-2">Correct Answer</label>
                <div className="flex gap-6 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={questionForm.config?.correct === true}
                      onChange={() => setQuestionForm((prev: any) => ({
                        ...prev,
                        config: { ...prev.config, correct: true },
                      }))}
                      className="w-4 h-4 text-brand"
                    />
                    <span className="font-bold text-ink">True</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={questionForm.config?.correct === false}
                      onChange={() => setQuestionForm((prev: any) => ({
                        ...prev,
                        config: { ...prev.config, correct: false },
                      }))}
                      className="w-4 h-4 text-brand"
                    />
                    <span className="font-bold text-ink">False</span>
                  </label>
                </div>
              </div>
            )}

            {questionForm.type === "dragdrop" && (
              <div className="space-y-4">
                {/* 1. Options Pool */}
                <div className="border border-line/60 p-4 rounded-xl space-y-3 bg-white">
                  <div className="flex items-center justify-between">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Draggable Options Pool</label>
                    <span className="text-[10px] text-slate-400 font-medium">Add all draggable choices here</span>
                  </div>
                  {(() => {
                    const config = questionForm.config || { left: [], right: [], correctPairs: [] };
                    const rightPool = config.right || [];
                    return (
                      <div className="space-y-2">
                        {rightPool.map((r: string, rIdx: number) => (
                          <div key={rIdx} className="flex gap-2 items-center">
                            <input
                              type="text"
                              required
                              placeholder={`Option ${rIdx + 1}`}
                              value={r}
                              onChange={(e) => {
                                const newRight = [...rightPool];
                                newRight[rIdx] = e.target.value;
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, right: newRight },
                                }));
                              }}
                              className="flex-1 px-3 py-1.5 rounded border border-line bg-white text-sm"
                            />
                            <button
                              type="button"
                              disabled={rightPool.length <= 1}
                              onClick={() => {
                                const newRight = [...rightPool];
                                newRight.splice(rIdx, 1);
                                const newCorrectPairs = (config.correctPairs || [])
                                  .filter((pair: any) => pair[1] !== rIdx)
                                  .map((pair: any) => {
                                    const nextR = pair[1] > rIdx ? pair[1] - 1 : pair[1];
                                    return [pair[0], nextR];
                                  });
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, right: newRight, correctPairs: newCorrectPairs },
                                }));
                              }}
                              className="text-error text-xs hover:underline shrink-0 disabled:opacity-30 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                        <Button
                          type="button"
                          onClick={() => {
                            const newRight = [...rightPool, `New Option`];
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, right: newRight },
                            }));
                          }}
                          variant="secondary"
                          className="py-1 px-3 text-xs mt-1"
                        >
                          + Add Option
                        </Button>
                      </div>
                    );
                  })()}
                </div>

                {/* 2. Left Targets & Mapping */}
                <div className="border border-line/60 p-4 rounded-xl space-y-3 bg-white">
                  <div className="flex items-center justify-between">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Left Targets & Correct Matches</label>
                    <span className="text-[10px] text-slate-400 font-medium">Match each target to a pool option</span>
                  </div>
                  {(() => {
                    const config = questionForm.config || { left: [], right: [], correctPairs: [] };
                    const leftList = config.left || [];
                    return (
                      <div className="space-y-3">
                        {leftList.map((l: string, lIdx: number) => {
                          const pair = (config.correctPairs || []).find((p: any) => p[0] === lIdx);
                          const matchedIdx = pair ? pair[1] : -1;

                          return (
                            <div key={lIdx} className="flex gap-3 items-center bg-surface/30 p-2.5 rounded-lg border border-line/40">
                              <input
                                type="text"
                                required
                                placeholder={`Target ${lIdx + 1} (e.g. Average)`}
                                value={l}
                                onChange={(e) => {
                                  const newLeft = [...leftList];
                                  newLeft[lIdx] = e.target.value;
                                  setQuestionForm((prev: any) => ({
                                    ...prev,
                                    config: { ...prev.config, left: newLeft },
                                  }));
                                }}
                                className="flex-1 px-3 py-1.5 rounded border border-line bg-white text-sm"
                              />
                              <span className="text-slate font-bold text-xs shrink-0">⇌ Match:</span>
                              <select
                                value={matchedIdx}
                                onChange={(e) => {
                                  const selectVal = Number(e.target.value);
                                  let newCorrectPairs = [...(config.correctPairs || [])];
                                  newCorrectPairs = newCorrectPairs.filter((p: any) => p[0] !== lIdx);
                                  if (selectVal >= 0) {
                                    newCorrectPairs.push([lIdx, selectVal]);
                                  }
                                  setQuestionForm((prev: any) => ({
                                    ...prev,
                                    config: { ...prev.config, correctPairs: newCorrectPairs },
                                  }));
                                }}
                                className="px-2 py-1.5 rounded border border-line bg-white text-xs shrink-0 max-w-[150px]"
                              >
                                <option value={-1}>-- No Match --</option>
                                {(config.right || []).map((r: string, rIdx: number) => (
                                  <option key={rIdx} value={rIdx}>{r || `Option ${rIdx + 1}`}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={leftList.length <= 1}
                                onClick={() => {
                                  const newLeft = [...leftList];
                                  newLeft.splice(lIdx, 1);
                                  const newCorrectPairs = (config.correctPairs || [])
                                    .filter((pair: any) => pair[0] !== lIdx)
                                    .map((pair: any) => {
                                      const nextL = pair[0] > lIdx ? pair[0] - 1 : pair[0];
                                      return [nextL, pair[1]];
                                    });
                                  setQuestionForm((prev: any) => ({
                                    ...prev,
                                    config: { ...prev.config, left: newLeft, correctPairs: newCorrectPairs },
                                  }));
                                }}
                                className="text-error text-xs hover:underline shrink-0 disabled:opacity-30 cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          );
                        })}
                        <Button
                          type="button"
                          onClick={() => {
                            const newLeft = [...leftList, ""];
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, left: newLeft },
                            }));
                          }}
                          variant="secondary"
                          className="py-1 px-3 text-xs mt-1"
                        >
                          + Add Target
                        </Button>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {questionForm.type === "dragtable" && (
              <div className="space-y-6">
                {/* 1. Headers Editor */}
                <div className="border border-line/60 p-4 rounded-xl space-y-3 bg-white">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Table Headers / Columns</label>
                  {(() => {
                    const config = questionForm.config || { headers: [], rows: [], draggables: [], correct: {} };
                    const headers = config.headers || [];
                    return (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2">
                          {headers.map((h: string, idx: number) => (
                            <div key={idx} className="flex items-center gap-1.5 bg-surface border border-line px-2.5 py-1 rounded-lg">
                              <input
                                type="text"
                                value={h}
                                onChange={(e) => {
                                  const newHeaders = [...headers];
                                  newHeaders[idx] = e.target.value;
                                  setQuestionForm((prev: any) => ({
                                    ...prev,
                                    config: { ...prev.config, headers: newHeaders },
                                  }));
                                }}
                                className="bg-transparent border-0 font-semibold text-xs focus:ring-0 w-24 p-0"
                              />
                              <button
                                type="button"
                                disabled={headers.length <= 1}
                                onClick={() => {
                                  const newHeaders = [...headers];
                                  newHeaders.splice(idx, 1);
                                  // Trim rows to match
                                  const newRows = (config.rows || []).map((row: string[]) => {
                                    const newRow = [...row];
                                    newRow.splice(idx, 1);
                                    return newRow;
                                  });
                                  setQuestionForm((prev: any) => ({
                                    ...prev,
                                    config: { ...prev.config, headers: newHeaders, rows: newRows },
                                  }));
                                }}
                                className="text-error font-bold text-xs hover:text-red-700 disabled:opacity-30 cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                        <Button
                          type="button"
                          onClick={() => {
                            const newHeaders = [...headers, `Column ${headers.length + 1}`];
                            // Append empty cell to all rows
                            const newRows = (config.rows || []).map((row: string[]) => [...row, ""]);
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, headers: newHeaders, rows: newRows },
                            }));
                          }}
                          variant="secondary"
                          className="py-1 px-3 text-xs mt-1"
                        >
                          + Add Column Header
                        </Button>
                      </div>
                    );
                  })()}
                </div>

                {/* 2. Draggable Options Pool */}
                <div className="border border-line/60 p-4 rounded-xl space-y-3 bg-white">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Draggable Choices (Correct Answers & Decoys)</label>
                  {(() => {
                    const config = questionForm.config || { headers: [], rows: [], draggables: [], correct: {} };
                    const draggables = config.draggables || [];
                    return (
                      <div className="space-y-2">
                        {draggables.map((d: string, idx: number) => (
                          <div key={idx} className="flex gap-2 items-center">
                            <input
                              type="text"
                              required
                              placeholder={`Option ${idx + 1}`}
                              value={d}
                              onChange={(e) => {
                                const newDraggables = [...draggables];
                                newDraggables[idx] = e.target.value;
                                // If this option was used as correct answer in mapping, update its text there as well
                                const oldVal = draggables[idx];
                                const newVal = e.target.value;
                                const newCorrect = { ...(config.correct || {}) };
                                Object.keys(newCorrect).forEach((k) => {
                                  if (newCorrect[k] === oldVal) {
                                    newCorrect[k] = newVal;
                                  }
                                });
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, draggables: newDraggables, correct: newCorrect },
                                }));
                              }}
                              className="flex-1 px-3 py-1.5 rounded border border-line bg-white text-sm"
                            />
                            <button
                              type="button"
                              disabled={draggables.length <= 1}
                              onClick={() => {
                                const newDraggables = [...draggables];
                                newDraggables.splice(idx, 1);
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, draggables: newDraggables },
                                }));
                              }}
                              className="text-error text-xs hover:underline shrink-0 disabled:opacity-30 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                        <Button
                          type="button"
                          onClick={() => {
                            const newDraggables = [...draggables, `Choice ${draggables.length + 1}`];
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, draggables: newDraggables },
                            }));
                          }}
                          variant="secondary"
                          className="py-1 px-3 text-xs mt-1"
                        >
                          + Add Choice Option
                        </Button>
                      </div>
                    );
                  })()}
                </div>

                {/* 3. Interactive Table Rows Editor */}
                <div className="border border-line/60 p-4 rounded-xl space-y-4 bg-white">
                  <div className="flex items-center justify-between">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Table Rows & Cells Editor</label>
                    <span className="text-[10px] text-slate-400 font-medium">Click "Drop Target" to turn any cell into a drop zone</span>
                  </div>
                  {(() => {
                    const config = questionForm.config || { headers: [], rows: [], draggables: [], correct: {} };
                    const headers = config.headers || [];
                    const rows = config.rows || [];
                    const draggables = config.draggables || [];
                    const correct = config.correct || {};

                    return (
                      <div className="space-y-3">
                        <div className="overflow-x-auto border border-line rounded-lg bg-surface/20">
                          <table className="w-full text-left border-collapse min-w-[600px]">
                            <thead>
                              <tr className="bg-slate-50 border-b border-line">
                                {headers.map((h: string, idx: number) => (
                                  <th key={idx} className="p-2 text-[10px] font-bold text-slate uppercase tracking-wider">
                                    {h}
                                  </th>
                                ))}
                                <th className="p-2 w-16"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((row: string[], rIdx: number) => (
                                <tr key={rIdx} className="border-b border-line last:border-0 hover:bg-slate-50/50">
                                  {row.map((cell: string, cIdx: number) => {
                                    const isPlaceholder = cell.startsWith("{{") && cell.endsWith("}}");
                                    if (isPlaceholder) {
                                      const slotId = cell.replace("{{", "").replace("}}", "").trim();
                                      const matchedVal = correct[slotId] || "";

                                      return (
                                        <td key={cIdx} className="p-2">
                                          <div className="flex items-center gap-1 bg-emerald-500/5 border border-emerald-500/25 p-1 rounded-lg">
                                            <select
                                              value={matchedVal}
                                              onChange={(e) => {
                                                const newCorrect = { ...correct };
                                                newCorrect[slotId] = e.target.value;
                                                setQuestionForm((prev: any) => ({
                                                  ...prev,
                                                  config: { ...prev.config, correct: newCorrect },
                                                }));
                                              }}
                                              className="flex-1 px-1 py-1 rounded border border-emerald-500/30 bg-white text-[11px] font-semibold text-emerald-700"
                                            >
                                              <option value="">-- Correct Match --</option>
                                              {draggables.map((d: string, dIdx: number) => (
                                                <option key={dIdx} value={d}>{d}</option>
                                              ))}
                                            </select>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const newRow = [...row];
                                                newRow[cIdx] = "";
                                                const newRows = [...rows];
                                                newRows[rIdx] = newRow;
                                                // Clear matching in config
                                                const newCorrect = { ...correct };
                                                delete newCorrect[slotId];
                                                setQuestionForm((prev: any) => ({
                                                  ...prev,
                                                  config: { ...prev.config, rows: newRows, correct: newCorrect },
                                                }));
                                              }}
                                              className="p-1 rounded text-red-500 hover:bg-red-50 text-[10px] font-bold cursor-pointer shrink-0"
                                              title="Convert back to text cell"
                                            >
                                              ✕ Text
                                            </button>
                                          </div>
                                        </td>
                                      );
                                    }

                                    return (
                                      <td key={cIdx} className="p-2">
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            type="text"
                                            value={cell}
                                            onChange={(e) => {
                                              const newRow = [...row];
                                              newRow[cIdx] = e.target.value;
                                              const newRows = [...rows];
                                              newRows[rIdx] = newRow;
                                              setQuestionForm((prev: any) => ({
                                                ...prev,
                                                config: { ...prev.config, rows: newRows },
                                              }));
                                            }}
                                            className="flex-1 px-2.5 py-1.5 rounded border border-line bg-white text-xs"
                                            placeholder="Text cell"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => {
                                              // Find next slot index
                                              let nextSlotNum = 0;
                                              const allRowsStr = JSON.stringify(rows);
                                              const slotRegex = /drop_(\d+)/g;
                                              let match;
                                              const existingNums: number[] = [];
                                              while ((match = slotRegex.exec(allRowsStr)) !== null) {
                                                existingNums.push(Number(match[1]));
                                              }
                                              if (existingNums.length > 0) {
                                                nextSlotNum = Math.max(...existingNums) + 1;
                                              }
                                              const slotId = `drop_${nextSlotNum}`;

                                              const newRow = [...row];
                                              newRow[cIdx] = `{{${slotId}}}`;
                                              const newRows = [...rows];
                                              newRows[rIdx] = newRow;

                                              const newCorrect = { ...correct };
                                              newCorrect[slotId] = draggables[0] || "";

                                              setQuestionForm((prev: any) => ({
                                                ...prev,
                                                config: { ...prev.config, rows: newRows, correct: newCorrect },
                                              }));
                                            }}
                                            className="px-2 py-1.5 rounded border border-brand/20 bg-brand/5 text-brand text-[10px] font-bold hover:bg-brand/10 shrink-0 cursor-pointer"
                                          >
                                            🎯 Drop Target
                                          </button>
                                        </div>
                                      </td>
                                    );
                                  })}
                                  <td className="p-2 text-right">
                                    <button
                                      type="button"
                                      disabled={rows.length <= 1}
                                      onClick={() => {
                                        const newRows = [...rows];
                                        newRows.splice(rIdx, 1);
                                        setQuestionForm((prev: any) => ({
                                          ...prev,
                                          config: { ...prev.config, rows: newRows },
                                        }));
                                      }}
                                      className="text-error text-xs hover:underline disabled:opacity-30 cursor-pointer"
                                    >
                                      Remove Row
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <Button
                          type="button"
                          onClick={() => {
                            const emptyRow = Array(headers.length).fill("");
                            const newRows = [...rows, emptyRow];
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, rows: newRows },
                            }));
                          }}
                          variant="secondary"
                          className="py-1 px-3 text-xs mt-1"
                        >
                          + Add Row
                        </Button>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {questionForm.type === "pivot_table" && (
              <div className="space-y-6">
                {/* 1. Source Reference Data */}
                <div className="border border-line/60 p-4 rounded-xl space-y-4 bg-white">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">
                        1. Source Reference Data (Left Panel)
                      </label>
                      <p className="text-[11px] text-slate-500">
                        The dataset students will analyze. You can edit the table, paste CSV/TSV, or provide an image.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 bg-surface p-1 rounded-lg border border-line shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: { ...prev.config, sourceMode: "table" },
                          }));
                        }}
                        className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                          (questionForm.config?.sourceMode || "table") === "table"
                            ? "bg-brand text-white shadow-xs"
                            : "text-slate hover:text-ink"
                        }`}
                      >
                        Table Builder
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: { ...prev.config, sourceMode: "csv" },
                          }));
                        }}
                        className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                          questionForm.config?.sourceMode === "csv"
                            ? "bg-brand text-white shadow-xs"
                            : "text-slate hover:text-ink"
                        }`}
                      >
                        Paste CSV / TSV
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: { ...prev.config, sourceMode: "image" },
                          }));
                        }}
                        className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                          questionForm.config?.sourceMode === "image"
                            ? "bg-brand text-white shadow-xs"
                            : "text-slate hover:text-ink"
                        }`}
                      >
                        Image URL
                      </button>
                    </div>
                  </div>

                  {/* Mode: Paste CSV */}
                  {questionForm.config?.sourceMode === "csv" && (
                    <div className="space-y-3 bg-surface/40 p-3 rounded-lg border border-line">
                      <label className="block text-[11px] font-bold text-slate">Paste Tab-Separated (TSV) or Comma-Separated (CSV) Data</label>
                      <p className="text-[10px] text-slate-500">Copy table cells directly from Excel, Google Sheets, or CSV file and paste here.</p>
                      <textarea
                        rows={6}
                        value={csvInput}
                        onChange={(e) => setCsvInput(e.target.value)}
                        placeholder="School	Class	Format	Certified teacher&#10;School A	Networking	In Person	6&#10;School A	Networking	Virtual	5"
                        className="w-full text-xs font-mono p-2.5 border border-line rounded-lg bg-white"
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          onClick={() => {
                            if (!csvInput.trim()) return;
                            const lines = csvInput.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
                            if (lines.length === 0) return;
                            // Detect delimiter: tab or comma
                            const firstLine = lines[0];
                            const delimiter = firstLine.includes("\t") ? "\t" : ",";
                            const parsedHeaders = lines[0].split(delimiter).map((c) => c.trim());
                            const parsedRows = lines.slice(1).map((line) => {
                              const cells = line.split(delimiter).map((c) => c.trim());
                              while (cells.length < parsedHeaders.length) cells.push("");
                              return cells.slice(0, parsedHeaders.length);
                            });
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: {
                                ...prev.config,
                                sourceMode: "table",
                                sourceTable: {
                                  headers: parsedHeaders,
                                  rows: parsedRows,
                                },
                              },
                            }));
                            setCsvInput("");
                          }}
                          className="text-xs bg-brand text-white font-bold"
                        >
                          Apply to Source Table
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => {
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, sourceMode: "table" },
                            }));
                          }}
                          className="text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Mode: Image URL */}
                  {questionForm.config?.sourceMode === "image" && (
                    <div className="space-y-3 bg-surface/40 p-3 rounded-lg border border-line">
                      <label className="block text-[11px] font-bold text-slate">Source Table Image URL</label>
                      <input
                        type="url"
                        value={questionForm.config?.sourceImage || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: { ...prev.config, sourceImage: val },
                          }));
                        }}
                        placeholder="https://drive.google.com/file/d/... or direct image link"
                        className="w-full text-xs p-2 border border-line rounded-lg bg-white"
                      />
                      {questionForm.config?.sourceImage && (
                        <div className="p-2 border border-line rounded bg-white max-w-md">
                          <p className="text-[10px] font-bold text-slate uppercase mb-1">Image Preview:</p>
                          <img
                            src={getDirectImageUrl(questionForm.config.sourceImage)}
                            alt="Source Table Preview"
                            referrerPolicy="no-referrer"
                            onError={handleGoogleDriveImageError}
                            className="max-h-48 rounded object-contain"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mode: Table Builder (Default) */}
                  {(questionForm.config?.sourceMode === "table" || !questionForm.config?.sourceMode) && (() => {
                    const sourceTable = questionForm.config?.sourceTable || {
                      headers: ["School", "Class", "Format", "Certified teacher"],
                      rows: [],
                    };
                    const headers = sourceTable.headers || [];
                    const rows = sourceTable.rows || [];

                    return (
                      <div className="space-y-3">
                        {/* Headers */}
                        <div className="space-y-2">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Columns / Headers</label>
                          <div className="flex flex-wrap gap-2">
                            {headers.map((h: string, idx: number) => (
                              <div key={idx} className="flex items-center gap-1.5 bg-slate-900 text-white px-2.5 py-1 rounded-lg">
                                <input
                                  type="text"
                                  value={h}
                                  onChange={(e) => {
                                    const newHeaders = [...headers];
                                    newHeaders[idx] = e.target.value;
                                    setQuestionForm((prev: any) => ({
                                      ...prev,
                                      config: {
                                        ...prev.config,
                                        sourceTable: { ...sourceTable, headers: newHeaders },
                                      },
                                    }));
                                  }}
                                  className="bg-transparent border-0 font-bold text-xs text-white focus:ring-0 w-28 p-0"
                                />
                                <button
                                  type="button"
                                  disabled={headers.length <= 1}
                                  onClick={() => {
                                    const newHeaders = [...headers];
                                    newHeaders.splice(idx, 1);
                                    const newRows = rows.map((r: string[]) => {
                                      const nr = [...r];
                                      nr.splice(idx, 1);
                                      return nr;
                                    });
                                    setQuestionForm((prev: any) => ({
                                      ...prev,
                                      config: {
                                        ...prev.config,
                                        sourceTable: { headers: newHeaders, rows: newRows },
                                      },
                                    }));
                                  }}
                                  className="text-red-400 hover:text-red-300 font-bold text-xs disabled:opacity-30 cursor-pointer"
                                >
                                  ✕
                                </button>
                              </div>
                            ))}
                            <Button
                              type="button"
                              onClick={() => {
                                const newHeaders = [...headers, `Column ${headers.length + 1}`];
                                const newRows = rows.map((r: string[]) => [...r, ""]);
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: {
                                    ...prev.config,
                                    sourceTable: { headers: newHeaders, rows: newRows },
                                  },
                                }));
                              }}
                              variant="secondary"
                              className="py-1 px-3 text-xs"
                            >
                              + Add Column
                            </Button>
                          </div>
                        </div>

                        {/* Rows */}
                        <div className="space-y-2">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Table Data Rows</label>
                          <div className="overflow-x-auto border border-line rounded-lg bg-surface/20 max-h-72 overflow-y-auto">
                            <table className="w-full text-left border-collapse min-w-[500px]">
                              <thead>
                                <tr className="bg-slate-900 text-white border-b border-slate-700">
                                  {headers.map((h: string, idx: number) => (
                                    <th key={idx} className="p-2 text-[10px] font-bold uppercase tracking-wider">
                                      {h}
                                    </th>
                                  ))}
                                  <th className="p-2 w-16"></th>
                                </tr>
                              </thead>
                              <tbody>
                                {rows.map((row: string[], rIdx: number) => (
                                  <tr key={rIdx} className="border-b border-line last:border-0 hover:bg-slate-50/50">
                                    {row.map((cell: string, cIdx: number) => (
                                      <td key={cIdx} className="p-1.5">
                                        <input
                                          type="text"
                                          value={cell}
                                          onChange={(e) => {
                                            const newRows = rows.map((r: string[]) => [...r]);
                                            newRows[rIdx][cIdx] = e.target.value;
                                            setQuestionForm((prev: any) => ({
                                              ...prev,
                                              config: {
                                                ...prev.config,
                                                sourceTable: { ...sourceTable, rows: newRows },
                                              },
                                            }));
                                          }}
                                          className="w-full px-2 py-1 rounded border border-line bg-white text-xs font-medium"
                                        />
                                      </td>
                                    ))}
                                    <td className="p-1.5 text-right">
                                      <button
                                        type="button"
                                        disabled={rows.length <= 1}
                                        onClick={() => {
                                          const newRows = [...rows];
                                          newRows.splice(rIdx, 1);
                                          setQuestionForm((prev: any) => ({
                                            ...prev,
                                            config: {
                                              ...prev.config,
                                              sourceTable: { ...sourceTable, rows: newRows },
                                            },
                                          }));
                                        }}
                                        className="text-error text-[11px] hover:underline disabled:opacity-30 cursor-pointer"
                                      >
                                        Remove
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <Button
                            type="button"
                            onClick={() => {
                              const newRow = Array(headers.length).fill("");
                              setQuestionForm((prev: any) => ({
                                ...prev,
                                config: {
                                  ...prev.config,
                                  sourceTable: { ...sourceTable, rows: [...rows, newRow] },
                                },
                              }));
                            }}
                            variant="secondary"
                            className="py-1 px-3 text-xs mt-1"
                          >
                            + Add Data Row
                          </Button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* 2. Draggable Labels Pool */}
                <div className="border border-line/60 p-4 rounded-xl space-y-3 bg-white">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">
                      2. Draggable Labels Pool (Center Panel)
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Options available for the student to drag into target pivot slots. Can include correct choices and decoys.
                    </p>
                  </div>
                  {(() => {
                    const labels = questionForm.config?.labels || [];
                    const correct = questionForm.config?.correct || {};

                    return (
                      <div className="space-y-2">
                        {labels.map((label: string, idx: number) => (
                          <div key={idx} className="flex gap-2 items-center">
                            <input
                              type="text"
                              required
                              placeholder={`Label ${idx + 1}`}
                              value={label}
                              onChange={(e) => {
                                const oldVal = label;
                                const newVal = e.target.value;
                                const newLabels = [...labels];
                                newLabels[idx] = newVal;

                                // Sync correct answers mapping if this label was used
                                const newCorrect = { ...correct };
                                Object.keys(newCorrect).forEach((k) => {
                                  if (newCorrect[k] === oldVal) {
                                    newCorrect[k] = newVal;
                                  }
                                });

                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, labels: newLabels, correct: newCorrect },
                                }));
                              }}
                              className="flex-1 px-3 py-1.5 rounded border border-line bg-white text-xs font-semibold"
                            />
                            <button
                              type="button"
                              disabled={labels.length <= 1}
                              onClick={() => {
                                const newLabels = [...labels];
                                newLabels.splice(idx, 1);
                                setQuestionForm((prev: any) => ({
                                  ...prev,
                                  config: { ...prev.config, labels: newLabels },
                                }));
                              }}
                              className="text-error text-xs hover:underline shrink-0 disabled:opacity-30 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                        <Button
                          type="button"
                          onClick={() => {
                            const newLabels = [...labels, `New Label ${labels.length + 1}`];
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, labels: newLabels },
                            }));
                          }}
                          variant="secondary"
                          className="py-1 px-3 text-xs mt-1"
                        >
                          + Add Draggable Label
                        </Button>
                      </div>
                    );
                  })()}
                </div>

                {/* 3. Target Pivot Table Builder */}
                <div className="border border-line/60 p-4 rounded-xl space-y-4 bg-white">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">
                        3. Target Pivot Table Builder (Right Panel)
                      </label>
                      <p className="text-[11px] text-slate-500">
                        Design the target pivot table. Any cell (header, row label, or value) can be toggled into a Droppable Target Slot.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="secondary"
                        className="py-1 px-2.5 text-xs"
                        onClick={() => {
                          const curRows = questionForm.config?.targetTable?.rows || [[""]];
                          const newRows = curRows.map((r: string[]) => [...r, ""]);
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: {
                              ...prev.config,
                              targetTable: { rows: newRows },
                            },
                          }));
                        }}
                      >
                        + Add Column
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="py-1 px-2.5 text-xs"
                        onClick={() => {
                          const curRows = questionForm.config?.targetTable?.rows || [[""]];
                          const colCount = curRows[0]?.length || 1;
                          const newRow = Array(colCount).fill("");
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: {
                              ...prev.config,
                              targetTable: { rows: [...curRows, newRow] },
                            },
                          }));
                        }}
                      >
                        + Add Row
                      </Button>
                    </div>
                  </div>

                  {(() => {
                    const targetTable = questionForm.config?.targetTable || { rows: [[""]] };
                    const targetRows = targetTable.rows || [[""]];
                    const labels = questionForm.config?.labels || [];
                    const correct = questionForm.config?.correct || {};

                    return (
                      <div className="space-y-3">
                        <div className="overflow-x-auto border border-line rounded-lg bg-surface/20">
                          <table className="w-full text-left border-collapse min-w-[550px]">
                            <tbody>
                              {targetRows.map((row: string[], rIdx: number) => (
                                <tr key={rIdx} className="border-b border-line last:border-0 hover:bg-slate-50/50">
                                  {row.map((cell: string, cIdx: number) => {
                                    const isPlaceholder = cell.startsWith("{{") && cell.endsWith("}}");
                                    if (isPlaceholder) {
                                      const slotId = cell.replace("{{", "").replace("}}", "").trim();
                                      const matchedVal = correct[slotId] || "";

                                      return (
                                        <td key={cIdx} className="p-2 align-top">
                                          <div className="p-2 border-2 border-dashed border-emerald-500 bg-emerald-50/70 rounded-lg space-y-1.5 shadow-xs">
                                            <div className="flex items-center justify-between">
                                              <span className="text-[10px] font-bold text-emerald-900 uppercase tracking-wider">
                                                🎯 {slotId}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const newRows = targetRows.map((r: string[]) => [...r]);
                                                  newRows[rIdx][cIdx] = "";
                                                  const newCorrect = { ...correct };
                                                  delete newCorrect[slotId];
                                                  setQuestionForm((prev: any) => ({
                                                    ...prev,
                                                    config: {
                                                      ...prev.config,
                                                      targetTable: { rows: newRows },
                                                      correct: newCorrect,
                                                    },
                                                  }));
                                                }}
                                                className="text-red-500 hover:text-red-700 text-[10px] font-bold cursor-pointer"
                                                title="Convert back to text cell"
                                              >
                                                ✕ Text
                                              </button>
                                            </div>
                                            <select
                                              value={matchedVal}
                                              onChange={(e) => {
                                                const newCorrect = { ...correct };
                                                newCorrect[slotId] = e.target.value;
                                                setQuestionForm((prev: any) => ({
                                                  ...prev,
                                                  config: { ...prev.config, correct: newCorrect },
                                                }));
                                              }}
                                              className="w-full text-xs p-1 border border-emerald-400 rounded bg-white font-semibold text-emerald-900"
                                            >
                                              <option value="">-- Correct Match --</option>
                                              {labels.map((l: string, lIdx: number) => (
                                                <option key={lIdx} value={l}>
                                                  {l}
                                                </option>
                                              ))}
                                            </select>
                                          </div>
                                        </td>
                                      );
                                    }

                                    return (
                                      <td key={cIdx} className="p-2 align-top">
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            type="text"
                                            value={cell}
                                            placeholder={rIdx === 0 && cIdx === 0 ? "(empty corner)" : "Text / Value"}
                                            onChange={(e) => {
                                              const newRows = targetRows.map((r: string[]) => [...r]);
                                              newRows[rIdx][cIdx] = e.target.value;
                                              setQuestionForm((prev: any) => ({
                                                ...prev,
                                                config: {
                                                  ...prev.config,
                                                  targetTable: { rows: newRows },
                                                },
                                              }));
                                            }}
                                            className="flex-1 text-xs p-1.5 border border-line rounded bg-white font-semibold"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => {
                                              let nextSlotNum = 1;
                                              const allRowsStr = JSON.stringify(targetRows);
                                              const slotRegex = /Label\s*(\d+)/g;
                                              let match;
                                              const existingNums: number[] = [];
                                              while ((match = slotRegex.exec(allRowsStr)) !== null) {
                                                existingNums.push(Number(match[1]));
                                              }
                                              if (existingNums.length > 0) {
                                                nextSlotNum = Math.max(...existingNums) + 1;
                                              }
                                              const slotId = `Label ${nextSlotNum}`;
                                              const newRows = targetRows.map((r: string[]) => [...r]);
                                              newRows[rIdx][cIdx] = `{{${slotId}}}`;
                                              const newCorrect = { ...correct };
                                              newCorrect[slotId] = labels[0] || "";
                                              setQuestionForm((prev: any) => ({
                                                ...prev,
                                                config: {
                                                  ...prev.config,
                                                  targetTable: { rows: newRows },
                                                  correct: newCorrect,
                                                },
                                              }));
                                            }}
                                            className="px-2 py-1.5 rounded border border-brand/25 bg-brand/5 text-brand text-[10px] font-bold hover:bg-brand/10 shrink-0 cursor-pointer"
                                            title="Convert this cell to a droppable target slot"
                                          >
                                            🎯 Slot
                                          </button>
                                        </div>
                                      </td>
                                    );
                                  })}
                                  <td className="p-2 text-right align-middle">
                                    <button
                                      type="button"
                                      disabled={targetRows.length <= 1}
                                      onClick={() => {
                                        const newRows = [...targetRows];
                                        newRows.splice(rIdx, 1);
                                        setQuestionForm((prev: any) => ({
                                          ...prev,
                                          config: {
                                            ...prev.config,
                                            targetTable: { rows: newRows },
                                          },
                                        }));
                                      }}
                                      className="text-error text-xs hover:underline disabled:opacity-30 cursor-pointer"
                                    >
                                      Remove
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {questionForm.type === "sequence" && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">Sequence Items (In Correct Order)</label>
                <p className="text-[10px] text-slate mb-3">Add items in their correct, final order. The system shuffles them when presenting to the student.</p>
                {(() => {
                  const items = questionForm.config?.items || [];
                  return (
                    <div className="space-y-2">
                      {items.map((item: string, idx: number) => (
                        <div key={idx} className="flex gap-2 items-center">
                          <span className="text-xs font-semibold text-slate">{idx + 1}.</span>
                          <input
                            type="text"
                            required
                            value={item}
                            onChange={(e) => {
                              const newItems = [...items];
                              newItems[idx] = e.target.value;
                              setQuestionForm((prev: any) => ({
                                ...prev,
                                config: { ...prev.config, items: newItems },
                              }));
                            }}
                            className="flex-1 px-3 py-1.5 rounded border border-line bg-white text-sm"
                          />
                          <button
                            type="button"
                            disabled={items.length <= 2}
                            onClick={() => {
                              const newItems = [...items];
                              newItems.splice(idx, 1);
                              const correctOrder = newItems.map((_: any, i: number) => i);
                              setQuestionForm((prev: any) => ({
                                ...prev,
                                config: { items: newItems, correctOrder },
                              }));
                            }}
                            className="text-error text-xs hover:underline disabled:opacity-30 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        onClick={() => {
                          const newItems = [...items, ""];
                          const correctOrder = newItems.map((_: any, i: number) => i);
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: { items: newItems, correctOrder },
                          }));
                        }}
                        variant="secondary"
                        className="py-1 px-3 text-xs mt-2"
                      >
                        + Add Item
                      </Button>
                    </div>
                  );
                })()}
              </div>
            )}

            {questionForm.type === "fillblank" && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">Question Template</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Python was created by {{1}} in the year {{2}}."
                  value={questionForm.config?.template || ""}
                  onChange={(e) => {
                    const tpl = e.target.value;
                    const matches = tpl.match(/\{\{\d+\}\}/g) || [];
                    const count = matches.length;
                    const currentBlanks = [...(questionForm.config?.blanks || [])];
                    if (currentBlanks.length < count) {
                      for (let i = currentBlanks.length; i < count; i++) {
                        currentBlanks.push({ mode: "text", accepted: [""] });
                      }
                    } else if (currentBlanks.length > count) {
                      currentBlanks.splice(count);
                    }
                    setQuestionForm((prev: any) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        template: tpl,
                        blanks: currentBlanks,
                      },
                    }));
                  }}
                  className="w-full px-3 py-2 rounded border border-line bg-white text-sm mb-4"
                />

                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-2">Configure Blanks</label>
                {(questionForm.config?.blanks || []).map((blank: any, idx: number) => (
                  <div key={idx} className="border border-line rounded-lg p-3 mb-3 bg-surface/20">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-bold text-ink">Blank #{idx + 1} (matches `{"{{" + (idx + 1) + "}}"}`)</span>
                      <select
                        value={blank.mode || "text"}
                        onChange={(e) => {
                          const newBlanks = [...questionForm.config.blanks];
                          newBlanks[idx] = { ...blank, mode: e.target.value };
                          setQuestionForm((prev: any) => ({
                            ...prev,
                            config: { ...prev.config, blanks: newBlanks },
                          }));
                        }}
                        className="px-2 py-1 rounded border border-line text-xs"
                      >
                        <option value="text">Text Input</option>
                        <option value="dropdown">Dropdown Options</option>
                      </select>
                    </div>

                    <div className="space-y-2 text-xs">
                      {blank.mode === "dropdown" && (
                        <div>
                          <label className="block font-bold text-slate mb-1">Dropdown Options (comma-separated)</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Guido van Rossum, Dennis Ritchie, Bjarne Stroustrup"
                            value={blank.options?.join(", ") || ""}
                            onChange={(e) => {
                              const newBlanks = [...questionForm.config.blanks];
                              newBlanks[idx] = {
                                ...blank,
                                options: e.target.value.split(",").map((s) => s.trim()),
                              };
                              setQuestionForm((prev: any) => ({
                                ...prev,
                                config: { ...prev.config, blanks: newBlanks },
                              }));
                            }}
                            className="w-full px-3 py-1.5 rounded border border-line bg-white"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block font-bold text-slate mb-1">Accepted Answers (comma-separated, case-insensitive)</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Guido van Rossum, Guido"
                          value={blank.accepted?.join(", ") || ""}
                          onChange={(e) => {
                            const newBlanks = [...questionForm.config.blanks];
                            newBlanks[idx] = {
                              ...blank,
                              accepted: e.target.value.split(",").map((s) => s.trim()),
                            };
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, blanks: newBlanks },
                            }));
                          }}
                          className="w-full px-3 py-1.5 rounded border border-line bg-white"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {questionForm.type === "matrix" && (
              <div className="space-y-4">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate">
                  <input
                    type="checkbox"
                    checked={!!questionForm.config?.multiple}
                    onChange={(e) => setQuestionForm((prev: any) => ({ ...prev, config: { ...prev.config, multiple: e.target.checked } }))}
                  />
                  Allow multiple correct columns per row
                </label>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">Rows</label>
                  {(questionForm.config?.rows || []).map((row: string, rIdx: number) => (
                    <div key={rIdx} className="flex items-center gap-2 mb-2">
                      <input
                        value={row}
                        onChange={(e) => setQuestionForm((prev: any) => {
                          const rows = [...prev.config.rows];
                          rows[rIdx] = e.target.value;
                          return { ...prev, config: { ...prev.config, rows } };
                        })}
                        className="flex-1 px-3 py-2 rounded border border-line bg-white text-sm"
                      />
                      <button
                        type="button"
                        className="text-error text-xs font-bold px-2 cursor-pointer"
                        onClick={() => setQuestionForm((prev: any) => ({
                          ...prev,
                          config: {
                            ...prev.config,
                            rows: prev.config.rows.filter((_: any, i: number) => i !== rIdx),
                            correct: (prev.config.correct || []).filter((_: any, i: number) => i !== rIdx),
                          },
                        }))}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="text-brand text-xs font-bold cursor-pointer"
                    onClick={() => setQuestionForm((prev: any) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        rows: [...(prev.config.rows || []), `Row ${(prev.config.rows?.length || 0) + 1}`],
                        correct: [...(prev.config.correct || []), []],
                      },
                    }))}
                  >
                    + Add Row
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">Columns</label>
                  {(questionForm.config?.columns || []).map((col: string, cIdx: number) => (
                    <div key={cIdx} className="flex items-center gap-2 mb-2">
                      <input
                        value={col}
                        onChange={(e) => setQuestionForm((prev: any) => {
                          const columns = [...prev.config.columns];
                          columns[cIdx] = e.target.value;
                          return { ...prev, config: { ...prev.config, columns } };
                        })}
                        className="flex-1 px-3 py-2 rounded border border-line bg-white text-sm"
                      />
                      <button
                        type="button"
                        className="text-error text-xs font-bold px-2 cursor-pointer"
                        onClick={() => setQuestionForm((prev: any) => ({
                          ...prev,
                          config: {
                            ...prev.config,
                            columns: prev.config.columns.filter((_: any, i: number) => i !== cIdx),
                            correct: (prev.config.correct || []).map((cols: number[]) =>
                              (cols || []).filter((c) => c !== cIdx).map((c) => (c > cIdx ? c - 1 : c))
                            ),
                          },
                        }))}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="text-brand text-xs font-bold cursor-pointer"
                    onClick={() => setQuestionForm((prev: any) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        columns: [...(prev.config.columns || []), `Column ${(prev.config.columns?.length || 0) + 1}`],
                      },
                    }))}
                  >
                    + Add Column
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-2">Mark the correct cell(s)</label>
                  <div className="overflow-x-auto">
                    <table className="text-sm border border-line">
                      <thead>
                        <tr>
                          <th className="p-2 border border-line bg-surface"></th>
                          {(questionForm.config?.columns || []).map((col: string, cIdx: number) => (
                            <th key={cIdx} className="p-2 border border-line bg-surface text-xs font-semibold whitespace-nowrap">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(questionForm.config?.rows || []).map((row: string, rIdx: number) => (
                          <tr key={rIdx}>
                            <td className="p-2 border border-line text-xs font-semibold whitespace-nowrap">{row}</td>
                            {(questionForm.config?.columns || []).map((col: string, cIdx: number) => {
                              const sel = (questionForm.config?.correct?.[rIdx] || []).includes(cIdx);
                              return (
                                <td key={cIdx} className="p-2 border border-line text-center">
                                  <input
                                    type={questionForm.config?.multiple ? "checkbox" : "radio"}
                                    name={`matrix-row-${rIdx}`}
                                    checked={sel}
                                    onChange={() => setQuestionForm((prev: any) => {
                                      const correct = (prev.config.correct || []).map((c: number[]) => [...(c || [])]);
                                      while (correct.length <= rIdx) correct.push([]);
                                      if (prev.config.multiple) {
                                        const set = new Set<number>(correct[rIdx]);
                                        if (set.has(cIdx)) set.delete(cIdx); else set.add(cIdx);
                                        correct[rIdx] = Array.from(set).sort((a, b) => a - b);
                                      } else {
                                        correct[rIdx] = [cIdx];
                                      }
                                      return { ...prev, config: { ...prev.config, correct } };
                                    })}
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {questionForm.type === "code" && (
              <div className="space-y-4">

                {/* Info banner */}
                <div className="text-[11px] bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-blue-700">
                  📝 <strong>Text Comparison Mode</strong> — The student&apos;s entered code/text is compared directly against the correct answer you define below. No code execution takes place.
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">Language (display only — for syntax highlighting)</label>
                  <select
                    value={questionForm.config?.language || "python"}
                    onChange={(e) => setQuestionForm((prev: any) => ({
                      ...prev,
                      config: { ...prev.config, language: e.target.value },
                    }))}
                    className="w-full px-3 py-2 rounded border border-line bg-white text-sm"
                  >
                    <option value="python">Python</option>
                    <option value="javascript">JavaScript / Node.js</option>
                    <option value="sql">SQL / SQLite</option>
                    <option value="text">Plain Text</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">Starter Code / Template (shown to student)</label>
                  <div className="border border-line rounded-lg overflow-hidden mt-1 bg-white">
                    <CodeMirror
                      value={questionForm.config?.starterCode || ""}
                      height="160px"
                      extensions={getExtensions(questionForm.config?.language || "python")}
                      onChange={(val: string) => setQuestionForm((prev: any) => ({
                        ...prev,
                        config: { ...prev.config, starterCode: val },
                      }))}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Leave the starter code or blank lines that students must complete.</p>
                </div>

                {/* ── Correct Answer (primary) ── */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1">
                    ✅ Correct Answer <span className="font-normal text-slate-400 normal-case tracking-normal">(student entry must match this exactly)</span>
                  </label>
                  <div className="border border-line rounded-lg overflow-hidden mt-1 bg-white">
                    <CodeMirror
                      value={questionForm.config?.correctAnswer || ""}
                      height="160px"
                      extensions={getExtensions(questionForm.config?.language || "python")}
                      onChange={(val: string) => setQuestionForm((prev: any) => ({
                        ...prev,
                        config: { ...prev.config, correctAnswer: val },
                      }))}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Comparison is case-insensitive and ignores leading/trailing whitespace.</p>
                </div>

                {/* ── Multiple accepted answers (optional) ── */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate">Alternative Accepted Answers (Optional)</label>
                      <span className="text-[10px] text-slate-400">Add more accepted answers if there are multiple correct forms</span>
                    </div>
                    <Button
                      type="button"
                      onClick={() => setQuestionForm((prev: any) => ({
                        ...prev,
                        config: {
                          ...prev.config,
                          testCases: [...(prev.config?.testCases || []), { stdin: "", expectedOutput: "" }],
                        },
                      }))}
                      variant="secondary"
                      className="py-0.5 px-2 text-[10px]"
                    >
                      + Add Alternative
                    </Button>
                  </div>

                  {(questionForm.config?.testCases || []).map((tc: any, tcIdx: number) => (
                    <div key={tcIdx} className="border border-line rounded-lg p-3 mb-3 bg-surface/20 space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-slate">Alternative Answer #{tcIdx + 1}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const cases = [...questionForm.config.testCases];
                            cases.splice(tcIdx, 1);
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, testCases: cases },
                            }));
                          }}
                          className="text-error text-xs hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                      <div>
                        <label className="block font-bold text-slate mb-1">Accepted Answer Text</label>
                        <textarea
                          rows={3}
                          value={tc.expectedOutput || ""}
                          placeholder="Another valid answer the student could enter..."
                          onChange={(e) => {
                            const cases = [...questionForm.config.testCases];
                            cases[tcIdx] = { ...tc, expectedOutput: e.target.value };
                            setQuestionForm((prev: any) => ({
                              ...prev,
                              config: { ...prev.config, testCases: cases },
                            }));
                          }}
                          className="w-full px-3 py-1.5 rounded border border-line bg-white font-mono text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Explanation / Feedback (universal for all question types) */}
          <div className="border-t border-line/60 pt-4 mt-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate mb-1.5">
              💡 Explanation / Feedback
              <span className="ml-1.5 text-slate-400 font-normal normal-case tracking-normal text-[9px]">(shown to student after answering)</span>
            </label>
            <textarea
              rows={3}
              value={questionForm.config?.explanation || ""}
              onChange={(e) => setQuestionForm((prev: any) => ({
                ...prev,
                config: { ...prev.config, explanation: e.target.value },
              }))}
              placeholder="Explain why the correct answer is right… (optional)"
              className="w-full px-3 py-2 rounded border border-amber-300 bg-amber-50 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/50 resize-none"
            />
          </div>

          <div className="flex gap-2 justify-end pt-4 border-t border-line">
            <Button type="submit" className="px-4 py-2 bg-brand text-white text-xs font-bold">
              {editingQuestionId === "new" ? "Create Question" : "Save Question Details"}
            </Button>
            <Button
              type="button"
              onClick={() => setEditingQuestionId(null)}
              variant="secondary"
              className="px-3 py-2 text-xs"
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-brand" />
        </div>
      ) : questions.length === 0 ? (
        <div className="text-center py-12 border-dashed border-2 border-line rounded-xl">
          <HelpCircle className="w-12 h-12 text-slate/30 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate">No questions added yet.</p>
          <p className="text-xs text-slate mt-1">Click &quot;Add Question&quot; to populate this test.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q, qIdx) => (
            <div key={q.id} className="border border-line rounded-xl p-4 bg-white hover:border-line-hover transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="w-5 h-5 rounded bg-brand/10 text-brand text-[10px] font-bold flex items-center justify-center shrink-0">
                    Q{qIdx + 1}
                  </span>
                  <span className="text-[10px] font-bold text-corporate uppercase tracking-wider bg-corporate/10 border border-corporate/25 px-1.5 py-0.5 rounded shrink-0">
                    {q.type}
                  </span>
                  <span className="text-xs font-bold text-slate">
                    {q.marks} {q.marks === 1 ? "mark" : "marks"}
                  </span>
                  {(() => {
                    const cfg = typeof q.config === "string" ? (() => { try { return JSON.parse(q.config); } catch { return {}; } })() : (q.config || {});
                    const hasOptionImages = (q.type === "single" || q.type === "multiple") && Array.isArray(cfg.optionImages) && cfg.optionImages.some(Boolean);
                    if (!hasOptionImages) return null;
                    return (
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-100/80 border border-amber-300 px-1.5 py-0.5 rounded shrink-0 flex items-center gap-1">
                        <ImageIcon className="w-3 h-3" /> Image Options
                      </span>
                    );
                  })()}
                </div>
                <div className="flex gap-3 items-start mt-1.5">
                  {q.image_url && (
                    <img
                      src={getDirectImageUrl(q.image_url)}
                      alt="Thumbnail"
                      referrerPolicy="no-referrer"
                      onError={handleGoogleDriveImageError}
                      className="w-10 h-10 object-contain rounded border border-line bg-surface shrink-0"
                    />
                  )}
                  <div
                    className="text-xs text-slate font-medium truncate max-w-xl"
                    dangerouslySetInnerHTML={{ __html: formatStemHtml(q.stem || "") }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleMoveQuestion(qIdx, -1)}
                  disabled={qIdx === 0}
                  className="p-1.5 border border-line bg-white rounded hover:bg-surface disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5 text-slate" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveQuestion(qIdx, 1)}
                  disabled={qIdx === questions.length - 1}
                  className="p-1.5 border border-line bg-white rounded hover:bg-surface disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5 text-slate" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuestionId(q.id);
                    const normalizedConfig = normalizeQuestionConfig(q);
                    setQuestionForm({ ...q, config: normalizedConfig });
                  }}
                  className="p-1.5 border border-line rounded hover:bg-surface cursor-pointer text-slate hover:text-ink"
                  title="Edit Question"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteQuestion(q.id)}
                  className="p-1.5 border border-error/30 hover:bg-error/5 text-error rounded cursor-pointer"
                  title="Delete Question"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {/* Question Bank Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-line shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-line flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full bg-brand inline-block"></span>
                  Question Bank
                </h3>
                <p className="text-[10px] text-slate mt-0.5">Select questions from previous quizzes and assessments to import</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowImportModal(false);
                  setSelectedBankQuestionIds(new Set());
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4 text-slate" />
              </button>
            </div>

            {/* Modal Filters */}
            <div className="px-6 py-3 bg-slate-50 border-b border-line flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search questions by keyword or topic..."
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-line rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-brand"
                />
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate shrink-0">
                Selected: {selectedBankQuestionIds.size}
              </div>
            </div>

            {/* Modal Content / Questions List */}
            <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-slate-50/50">
              {bankLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-8 h-8 animate-spin text-brand" />
                  <span className="text-xs text-slate font-medium">Loading question bank...</span>
                </div>
              ) : bankQuestions.length === 0 ? (
                <div className="py-16 text-center text-slate text-xs font-medium">No questions found in this course.</div>
              ) : (() => {
                const filtered = bankQuestions.filter((q) => {
                  const keyword = bankSearch.toLowerCase().trim();
                  if (!keyword) return true;
                  return (
                    String(q.stem || "").toLowerCase().includes(keyword) ||
                    String(q.type || "").toLowerCase().includes(keyword)
                  );
                });

                if (filtered.length === 0) {
                  return <div className="py-16 text-center text-slate text-xs font-medium">No questions match your search.</div>;
                }

                return filtered.map((q) => {
                  const isChecked = selectedBankQuestionIds.has(q.id);
                  return (
                    <div
                      key={q.id}
                      onClick={() => toggleSelectBankQuestion(q.id)}
                      className={`p-4 border rounded-xl bg-white flex items-start gap-3 cursor-pointer transition-all hover:border-brand/40 ${
                        isChecked ? "border-brand ring-1 ring-brand/10" : "border-line"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        readOnly
                        className="mt-1 w-4 h-4 text-brand rounded border-line cursor-pointer"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] font-bold text-corporate uppercase tracking-wider bg-corporate/10 border border-corporate/25 px-1.5 py-0.5 rounded">
                            {q.type}
                          </span>
                          <span className="text-[9px] font-bold text-slate">
                            {q.marks || 1} {q.marks === 1 ? "mark" : "marks"}
                          </span>
                        </div>
                        <div
                          className="text-xs text-slate font-medium truncate max-w-2xl"
                          dangerouslySetInnerHTML={{ __html: formatStemHtml(q.stem || "") }}
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-line flex items-center justify-end gap-2 bg-white">
              <Button
                type="button"
                onClick={() => {
                  setShowImportModal(false);
                  setSelectedBankQuestionIds(new Set());
                }}
                variant="secondary"
                disabled={importing}
                className="px-4 py-2 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleImportSelected}
                disabled={importing || selectedBankQuestionIds.size === 0}
                className="px-4 py-2 bg-[#10B981] hover:bg-[#00D8FF] text-black font-bold text-xs flex items-center gap-1.5"
              >
                {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Import Selected ({selectedBankQuestionIds.size})</span>
              </Button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
