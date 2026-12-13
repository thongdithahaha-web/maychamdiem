import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Plus,
  QrCode,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { DanangSubject, ExamConfig, ExamPresetId } from '../types/omr';
import {
  calculateMaxScore,
  EXAM_PRESETS,
  parseQuickPart1Text,
  parseQuickPart2Text,
  parseQuickPart3Text,
} from '../utils/scoring';

interface Props {
  exams: ExamConfig[];
  selectedExamId: string;
  onSelectExamId: (id: string) => void;
  onSaveExam: (exam: ExamConfig, isExisting: boolean) => Promise<void>;
  onDeleteExam: (examId: string) => Promise<void>;
  onShareExamQr: (exam: ExamConfig) => void;
  onGoScanExam: (examId: string) => void;
  ownerId: string;
}

const DANANG_SUBJECTS: DanangSubject[] = ['Toán 10', 'Vật lý 10', 'Hóa học 10'];

function makeEmptyExam(ownerId: string, presetId: ExamPresetId = 'toan10_dn'): ExamConfig {
  const tpl = EXAM_PRESETS[presetId];
  return {
    id: `exam_${Date.now()}`,
    ownerId,
    title: `${tpl.subject} — Đề kiểm tra mới (Đà Nẵng 2k11)`,
    subject: tpl.subject,
    school: 'THPT Đà Nẵng',
    term: 'HK1 · 2026–2027',
    examCode: String(Math.floor(1000 + Math.random() * 899)),
    preset: presetId,
    part1Count: tpl.part1Count,
    part2Count: tpl.part2Count,
    part3Count: tpl.part3Count,
    part1PointEach: tpl.part1PointEach,
    part2MaxPerQ: tpl.part2MaxPerQ,
    part3PointEach: tpl.part3PointEach,
    part1Key: Array.from({ length: 40 }, () => ''),
    part2Key: Array.from({ length: 8 }, () => '----'),
    part3Key: Array.from({ length: 6 }, () => ''),
  };
}

export function AnswerKeyManager({
  exams,
  selectedExamId,
  onSelectExamId,
  onSaveExam,
  onDeleteExam,
  onShareExamQr,
  onGoScanExam,
  ownerId,
}: Props) {
  const [subjectFilter, setSubjectFilter] = useState<'all' | DanangSubject>('all');
  const existingExam = exams.find((e) => e.id === selectedExamId) ?? exams[0];
  const [draft, setDraft] = useState<ExamConfig>(() =>
    existingExam ? { ...existingExam } : makeEmptyExam(ownerId)
  );
  const [isNewDraft, setIsNewDraft] = useState(!existingExam);
  const [quickP1Text, setQuickP1Text] = useState('');
  const [quickP2Text, setQuickP2Text] = useState('');
  const [quickP3Text, setQuickP3Text] = useState('');
  const [showQuickImport, setShowQuickImport] = useState(false);
  const [showQuestionPreview, setShowQuestionPreview] = useState(false);

  const [saving, setSaving] = useState(false);
  const [scanningKey, setScanningKey] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const keyPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const filteredExams = useMemo(() => {
    if (subjectFilter === 'all') return exams;
    return exams.filter((e) => e.subject === subjectFilter);
  }, [exams, subjectFilter]);

  useEffect(() => {
    const found = exams.find((e) => e.id === selectedExamId);
    if (found && !isNewDraft) {
      setDraft({
        ...found,
        part1Key: Array.from({ length: 40 }, (_, i) => found.part1Key[i] ?? ''),
        part2Key: Array.from({ length: 8 }, (_, i) => found.part2Key[i] ?? '----'),
        part3Key: Array.from({ length: 6 }, (_, i) => found.part3Key[i] ?? ''),
      });
    }
  }, [exams, selectedExamId, isNewDraft]);

  const handleSelectExisting = (exam: ExamConfig) => {
    setIsNewDraft(false);
    setFeedback(null);
    onSelectExamId(exam.id);
    setDraft({
      ...exam,
      part1Key: Array.from({ length: 40 }, (_, i) => exam.part1Key[i] ?? ''),
      part2Key: Array.from({ length: 8 }, (_, i) => exam.part2Key[i] ?? '----'),
      part3Key: Array.from({ length: 6 }, (_, i) => exam.part3Key[i] ?? ''),
    });
  };

  const handleCreateNew = () => {
    setIsNewDraft(true);
    setFeedback(null);
    setShowQuestionPreview(false);
    const defaultPreset: ExamPresetId =
      subjectFilter === 'Vật lý 10'
        ? 'ly10_dn'
        : subjectFilter === 'Hóa học 10'
          ? 'hoa10_dn'
          : 'toan10_dn';
    setDraft(makeEmptyExam(ownerId, defaultPreset));
  };

  const handleDuplicateExamCode = () => {
    const nextCodeNum = (parseInt(draft.examCode, 10) || 1000) + 1;
    setIsNewDraft(true);
    setDraft({
      ...draft,
      id: `exam_${Date.now()}`,
      examCode: String(nextCodeNum).padStart(4, '0'),
    });
    setFeedback({
      type: 'ok',
      text: 'Đã nhân bản cấu trúc sang mã đề mới. Hãy chỉnh đáp án rồi bấm Lưu bộ đề.',
    });
  };

  const applyPreset = (presetId: ExamPresetId) => {
    const tpl = EXAM_PRESETS[presetId];
    setDraft((prev) => ({
      ...prev,
      preset: presetId,
      subject: presetId === 'custom' ? prev.subject : tpl.subject,
      part1Count: tpl.part1Count,
      part2Count: tpl.part2Count,
      part3Count: tpl.part3Count,
      part1PointEach: tpl.part1PointEach,
      part2MaxPerQ: tpl.part2MaxPerQ,
      part3PointEach: tpl.part3PointEach,
    }));
  };

  const handleApplyQuickText = () => {
    let changed = 0;
    const nextP1 = [...draft.part1Key];
    const nextP2 = [...draft.part2Key];
    const nextP3 = [...draft.part3Key];

    if (quickP1Text.trim()) {
      const parsed = parseQuickPart1Text(quickP1Text, 40);
      parsed.forEach((v, i) => {
        if (v) {
          nextP1[i] = v;
          changed += 1;
        }
      });
    }
    if (quickP2Text.trim()) {
      const parsed = parseQuickPart2Text(quickP2Text, 8);
      parsed.forEach((v, i) => {
        if (v !== '----') {
          nextP2[i] = v;
          changed += 1;
        }
      });
    }
    if (quickP3Text.trim()) {
      const parsed = parseQuickPart3Text(quickP3Text, 6);
      parsed.forEach((v, i) => {
        if (v) {
          nextP3[i] = v;
          changed += 1;
        }
      });
    }

    if (changed === 0) {
      setFeedback({ type: 'err', text: 'Chưa nhận diện được đáp án hợp lệ từ chuỗi nhập nhanh.' });
      return;
    }

    setDraft({ ...draft, part1Key: nextP1, part2Key: nextP2, part3Key: nextP3 });
    setFeedback({ type: 'ok', text: `Đã điền nhanh ${changed} mục đáp án vào lưới.` });
  };

  const handleScanAnswerKeyPhoto = async (file: File | undefined) => {
    if (!file) return;
    setScanningKey(true);
    setFeedback(null);
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
        reader.readAsDataURL(file);
      });
      // Resize & JPEG-compress on client so mobile photos stay well under Vercel's 4.5MB limit
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Định dạng ảnh không hỗ trợ.'));
        el.src = rawDataUrl;
      });
      const maxW = 1400;
      const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không thể xử lý ảnh bảng đáp án.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);

      const resp = await fetch('/api/omr/scan-answer-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: compressedDataUrl }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Lỗi quét ảnh bảng đáp án.');

      setDraft((prev) => ({
        ...prev,
        examCode: data.examCode || prev.examCode,
        part1Key: Array.from({ length: 40 }, (_, i) => data.part1Key?.[i] || prev.part1Key[i] || ''),
        part2Key: Array.from({ length: 8 }, (_, i) => data.part2Key?.[i] || prev.part2Key[i] || '----'),
        part3Key: Array.from({ length: 6 }, (_, i) => data.part3Key?.[i] || prev.part3Key[i] || ''),
      }));
      setFeedback({
        type: 'ok',
        text: 'Đã trích xuất bảng đáp án từ ảnh bằng AI Vision. Kiểm tra lại rồi bấm Lưu bộ đề.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể đọc ảnh bảng đáp án.',
      });
    } finally {
      setScanningKey(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      setFeedback({ type: 'err', text: 'Vui lòng nhập tên đề kiểm tra.' });
      return;
    }
    if (!/^[0-9A-Za-z_-]{1,12}$/.test(draft.examCode.trim())) {
      setFeedback({ type: 'err', text: 'Mã đề chỉ gồm chữ hoặc số (1–12 ký tự), ví dụ: 1001.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await onSaveExam(
        {
          ...draft,
          title: draft.title.trim(),
          subject: draft.subject.trim() || 'Toán 10',
          examCode: draft.examCode.trim(),
        },
        !isNewDraft
      );
      setIsNewDraft(false);
      onSelectExamId(draft.id);
      setFeedback({ type: 'ok', text: `Đã lưu bộ đề "${draft.title.trim()}" (Mã đề ${draft.examCode}).` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Lỗi khi lưu bộ đề.',
      });
    } finally {
      setSaving(false);
    }
  };

  const maxScore = calculateMaxScore(draft);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT SIDEBAR: Saved Grade 10 Đà Nẵng Exams List */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Kho đề Lớp 10 Đà Nẵng ({filteredExams.length})
              </h2>
              <p className="text-xs text-slate-500">Toán 10 · Vật lý 10 · Hóa học 10</p>
            </div>
            <button
              type="button"
              onClick={handleCreateNew}
              className="min-h-[40px] px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Tạo đề mới
            </button>
          </div>

          {/* Subject Filter Segmented Control */}
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'Toán 10', 'Vật lý 10', 'Hóa học 10'] as const).map((subj) => (
              <button
                key={subj}
                type="button"
                onClick={() => setSubjectFilter(subj)}
                className={`py-1.5 px-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap truncate ${
                  subjectFilter === subj
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {subj === 'all' ? 'Tất cả' : subj.replace(' 10', '')}
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {filteredExams.map((ex) => {
              const isSelected = !isNewDraft && ex.id === draft.id;
              return (
                <div
                  key={ex.id}
                  className={`py-3 px-2.5 rounded-xl transition-colors flex items-start justify-between gap-2 ${
                    isSelected ? 'bg-sky-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectExisting(ex)}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="text-sm font-semibold text-slate-900 line-clamp-2">{ex.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      Mã {ex.examCode} · {ex.subject} · {ex.part1Count}/{ex.part2Count}/{ex.part3Count}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Tạo mã QR cho ${ex.title}`}
                      onClick={() => onShareExamQr(ex)}
                      className="p-2 text-slate-500 hover:text-[#0284C7] rounded-lg hover:bg-white"
                    >
                      <QrCode className="w-4 h-4" aria-hidden="true" />
                    </button>
                    {exams.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Xóa bộ đề ${ex.title}`}
                        onClick={() => onDeleteExam(ex.id)}
                        className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-white"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* RIGHT EDITOR: Exam Metadata, Question Reader, Presets & Answer Grid */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isNewDraft ? 'Tạo bộ đề Lớp 10 mới' : 'Chi tiết đề & bảng đáp án'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Thang điểm phiếu tô:{' '}
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {maxScore.toFixed(2)} điểm
                </span>
                {draft.school ? ` · ${draft.school}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {draft.questions && draft.questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowQuestionPreview((v) => !v)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    showQuestionPreview
                      ? 'bg-sky-100 text-sky-900'
                      : 'bg-sky-50 text-sky-800 hover:bg-sky-100'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  {showQuestionPreview ? 'Ẩn đề bài' : `Xem đề bài (${draft.questions.length} câu)`}
                </button>
              )}
              <input
                ref={keyPhotoInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleScanAnswerKeyPhoto(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                disabled={scanningKey}
                onClick={() => keyPhotoInputRef.current?.click()}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                {scanningKey ? (
                  <Sparkles className="w-3.5 h-3.5 animate-pulse text-[#0284C7]" aria-hidden="true" />
                ) : (
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {scanningKey ? 'Đang quét đáp án...' : 'Quét ảnh đáp án (AI)'}
              </button>
              <button
                type="button"
                onClick={() => setShowQuickImport((v) => !v)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                Nhập nhanh text
              </button>
              {!isNewDraft && (
                <button
                  type="button"
                  onClick={handleDuplicateExamCode}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Nhân bản mã đề
                </button>
              )}
            </div>
          </div>

          {/* Readable Exam Questions & Web Sources Drawer */}
          {showQuestionPreview && draft.questions && draft.questions.length > 0 && (
            <div
              data-testid="exam-questions-preview"
              className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Nội dung câu hỏi tiêu biểu để làm bài trên phiếu Moon.vn
                </h3>
                <button
                  type="button"
                  onClick={() => onGoScanExam(draft.id)}
                  className="text-xs font-semibold text-[#0284C7] hover:underline"
                >
                  Tô xong? Chuyển sang Camera chấm bài →
                </button>
              </div>
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {draft.questions.map((q, idx) => (
                  <div
                    key={`${q.part}_${q.number}_${idx}`}
                    className="p-3 bg-white border border-slate-200 rounded-lg space-y-1.5 text-xs"
                  >
                    <div className="font-semibold text-slate-900">
                      Phần {q.part === 1 ? 'I' : q.part === 2 ? 'II' : 'III'} · Câu {q.number}
                    </div>
                    <p className="text-slate-700 leading-relaxed">{q.prompt}</p>
                    {q.options && q.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 text-slate-600">
                        {q.options.map((opt, oIdx) => (
                          <div key={oIdx}>{opt}</div>
                        ))}
                      </div>
                    )}
                    <div className="pt-1 text-emerald-700 font-medium">
                      Đáp án: {q.answerSummary}
                    </div>
                  </div>
                ))}
              </div>
              {draft.sources && draft.sources.some((s) => /^https?:\/\//i.test(s.uri)) && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>Nguồn tham khảo:</span>
                  {draft.sources
                    .filter((src) => /^https?:\/\//i.test(src.uri))
                    .map((src, sIdx) => (
                      <a
                        key={sIdx}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0284C7] hover:underline"
                      >
                        {src.title}
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Presets */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600">
              Cấu trúc chuẩn Lớp 10 Đà Nẵng (2k11) — Toán, Vật lý, Hóa học
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(EXAM_PRESETS) as ExamPresetId[]).map((pid) => {
                const tpl = EXAM_PRESETS[pid];
                const active = draft.preset === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => applyPreset(pid)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {tpl.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Exam Metadata Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <div className="sm:col-span-3">
              <label htmlFor="exam-title" className="block text-xs font-medium text-slate-600 mb-1">
                Tên đề kiểm tra lớp 10
              </label>
              <input
                id="exam-title"
                type="text"
                required
                maxLength={160}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Ví dụ: Toán 10 Cuối HK1 — THPT Phan Châu Trinh"
                className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="exam-subject" className="block text-xs font-medium text-slate-600 mb-1">
                Môn học (Toán / Lý / Hóa 10)
              </label>
              <select
                id="exam-subject"
                value={DANANG_SUBJECTS.includes(draft.subject as DanangSubject) ? draft.subject : 'Toán 10'}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              >
                {DANANG_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-1">
              <label htmlFor="exam-code" className="block text-xs font-medium text-slate-600 mb-1">
                Mã đề
              </label>
              <input
                id="exam-code"
                type="text"
                required
                maxLength={12}
                value={draft.examCode}
                onChange={(e) => setDraft({ ...draft, examCode: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
          </div>

          {/* Question Counts & Point Weights */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <div>
              <label htmlFor="p1-count" className="block text-[11px] font-medium text-slate-500 mb-1">
                Số câu P.I (≤40)
              </label>
              <input
                id="p1-count"
                type="number"
                min={0}
                max={40}
                value={draft.part1Count}
                onChange={(e) =>
                  setDraft({ ...draft, part1Count: Math.max(0, Math.min(40, Number(e.target.value))) })
                }
                className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="p1-pts" className="block text-[11px] font-medium text-slate-500 mb-1">
                Điểm/câu P.I
              </label>
              <input
                id="p1-pts"
                type="number"
                step={0.05}
                min={0}
                max={10}
                value={draft.part1PointEach}
                onChange={(e) => setDraft({ ...draft, part1PointEach: Number(e.target.value) })}
                className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="p2-count" className="block text-[11px] font-medium text-slate-500 mb-1">
                Số câu P.II (≤8)
              </label>
              <input
                id="p2-count"
                type="number"
                min={0}
                max={8}
                value={draft.part2Count}
                onChange={(e) =>
                  setDraft({ ...draft, part2Count: Math.max(0, Math.min(8, Number(e.target.value))) })
                }
                className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="p2-pts" className="block text-[11px] font-medium text-slate-500 mb-1">
                Tối đa P.II/câu
              </label>
              <input
                id="p2-pts"
                type="number"
                step={0.1}
                min={0}
                max={10}
                value={draft.part2MaxPerQ}
                onChange={(e) => setDraft({ ...draft, part2MaxPerQ: Number(e.target.value) })}
                className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="p3-count" className="block text-[11px] font-medium text-slate-500 mb-1">
                Số câu P.III (≤6)
              </label>
              <input
                id="p3-count"
                type="number"
                min={0}
                max={6}
                value={draft.part3Count}
                onChange={(e) =>
                  setDraft({ ...draft, part3Count: Math.max(0, Math.min(6, Number(e.target.value))) })
                }
                className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="p3-pts" className="block text-[11px] font-medium text-slate-500 mb-1">
                Điểm/câu P.III
              </label>
              <input
                id="p3-pts"
                type="number"
                step={0.05}
                min={0}
                max={10}
                value={draft.part3PointEach}
                onChange={(e) => setDraft({ ...draft, part3PointEach: Number(e.target.value) })}
                className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Quick Text Import Drawer */}
          {showQuickImport && (
            <div className="p-4 bg-sky-50/60 border border-sky-200 rounded-xl space-y-3">
              <div className="text-xs font-semibold text-sky-950">
                Dán nhanh đáp án từ web (ToanMath / VietJack / Word)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="quick-p1" className="block text-[11px] font-medium text-slate-600 mb-1">
                    Phần I (VD: 1A 2B 3C hoặc ABCD...)
                  </label>
                  <input
                    id="quick-p1"
                    type="text"
                    value={quickP1Text}
                    onChange={(e) => setQuickP1Text(e.target.value)}
                    placeholder="1A 2C 3B 4D 5A 6B..."
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-sky-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="quick-p2" className="block text-[11px] font-medium text-slate-600 mb-1">
                    Phần II (VD: 1: ĐSĐS 2: SĐĐS)
                  </label>
                  <input
                    id="quick-p2"
                    type="text"
                    value={quickP2Text}
                    onChange={(e) => setQuickP2Text(e.target.value)}
                    placeholder="1: ĐSĐS 2: SĐĐS"
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-sky-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="quick-p3" className="block text-[11px] font-medium text-slate-600 mb-1">
                    Phần III (VD: 1: -1,5 | 2: 24,8)
                  </label>
                  <input
                    id="quick-p3"
                    type="text"
                    value={quickP3Text}
                    onChange={(e) => setQuickP3Text(e.target.value)}
                    placeholder="1: -1,5 | 2: 24,8 | 3: 12"
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-sky-200 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleApplyQuickText}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 rounded-lg"
              >
                Áp dụng nhanh
              </button>
            </div>
          )}

          {/* PART I ANSWER KEY GRID */}
          {draft.part1Count > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800">
                Phần I — Trắc nghiệm nhiều lựa chọn ({draft.part1Count} câu)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {Array.from({ length: draft.part1Count }, (_, idx) => {
                  const current = draft.part1Key[idx] ?? '';
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <span className="text-xs font-mono font-semibold text-slate-600 w-7 tabular-nums">
                        {idx + 1}.
                      </span>
                      <div className="flex items-center gap-1">
                        {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            aria-label={`Đáp án Phần I Câu ${idx + 1} chọn ${opt}`}
                            onClick={() => {
                              const next = [...draft.part1Key];
                              next[idx] = current === opt ? '' : opt;
                              setDraft({ ...draft, part1Key: next });
                            }}
                            className={`w-7 h-7 rounded-md text-xs font-mono font-semibold transition-colors ${
                              current === opt
                                ? 'bg-[#0284C7] text-white'
                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PART II ANSWER KEY GRID */}
          {draft.part2Count > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800">
                Phần II — Trắc nghiệm Đúng / Sai ({draft.part2Count} câu · Thang 0,1 / 0,25 / 0,5 / 1,0)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Array.from({ length: draft.part2Count }, (_, qIdx) => {
                  const val = (draft.part2Key[qIdx] ?? '----').padEnd(4, '-');
                  return (
                    <div
                      key={qIdx}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2"
                    >
                      <div className="text-xs font-semibold text-slate-800">Câu {qIdx + 1}</div>
                      <div className="grid grid-cols-2 gap-2">
                        {(['a', 'b', 'c', 'd'] as const).map((sub, sIdx) => {
                          const ch = val[sIdx];
                          return (
                            <div
                              key={sub}
                              className="flex items-center justify-between gap-1 bg-white px-2 py-1 rounded-lg border border-slate-200"
                            >
                              <span className="text-xs font-mono text-slate-600">{sub})</span>
                              <div className="flex gap-1">
                                {(['D', 'S'] as const).map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => {
                                      const next = [...draft.part2Key];
                                      const chars = val.split('');
                                      chars[sIdx] = ch === opt ? '-' : opt;
                                      next[qIdx] = chars.join('');
                                      setDraft({ ...draft, part2Key: next });
                                    }}
                                    className={`w-7 h-7 rounded text-[11px] font-semibold transition-colors ${
                                      ch === opt
                                        ? opt === 'D'
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-slate-800 text-white'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {opt === 'D' ? 'Đ' : 'S'}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PART III ANSWER KEY GRID */}
          {draft.part3Count > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800">
                Phần III — Trả lời ngắn ({draft.part3Count} câu · tối đa 4 ký tự gồm dấu -, dấu phẩy và 0–9)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {Array.from({ length: draft.part3Count }, (_, qIdx) => (
                  <div key={qIdx} className="space-y-1">
                    <label htmlFor={`key-p3-${qIdx}`} className="block text-xs font-medium text-slate-600">
                      Câu {qIdx + 1}
                    </label>
                    <input
                      id={`key-p3-${qIdx}`}
                      type="text"
                      maxLength={8}
                      value={draft.part3Key[qIdx] ?? ''}
                      onChange={(e) => {
                        const next = [...draft.part3Key];
                        next[qIdx] = e.target.value;
                        setDraft({ ...draft, part3Key: next });
                      }}
                      placeholder="-1,5"
                      className="w-full h-10 px-3 text-sm font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Submit Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => onShareExamQr(draft)}
              className="min-h-[44px] px-4 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-2"
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              Tạo QR chia sẻ bộ đề
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 text-sm font-semibold text-white bg-[#0284C7] hover:bg-sky-700 disabled:opacity-50 rounded-xl flex items-center gap-2"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              {saving ? 'Đang lưu...' : 'Lưu bộ đề'}
            </button>
          </div>
        </form>
    </div>
  );
}
