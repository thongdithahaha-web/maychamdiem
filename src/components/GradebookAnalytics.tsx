import React, { useMemo, useState } from 'react';
import { Download, QrCode, Search, Trash2 } from 'lucide-react';
import type { ExamConfig, GradedSubmission } from '../types/omr';
import { computeClassStats, exportSubmissionsToCsv } from '../utils/scoring';

interface Props {
  exams: ExamConfig[];
  submissions: GradedSubmission[];
  onDeleteSubmission: (id: string) => Promise<void>;
  onOpenResultQr: (sub: GradedSubmission) => void;
}

export function GradebookAnalytics({
  exams,
  submissions,
  onDeleteSubmission,
  onOpenResultQr,
}: Props) {
  const [examFilter, setExamFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return submissions.filter((s) => {
      if (examFilter !== 'all' && s.examId !== examFilter) return false;
      if (!term) return true;
      return (
        s.studentId.toLowerCase().includes(term) ||
        s.studentName.toLowerCase().includes(term) ||
        s.examCode.toLowerCase().includes(term) ||
        s.examTitle.toLowerCase().includes(term)
      );
    });
  }, [examFilter, searchTerm, submissions]);

  const activeExamForStats = useMemo(() => {
    if (examFilter !== 'all') return exams.find((e) => e.id === examFilter);
    if (filtered.length > 0) return exams.find((e) => e.id === filtered[0].examId);
    return exams[0];
  }, [examFilter, exams, filtered]);

  const stats = useMemo(
    () => computeClassStats(filtered, activeExamForStats),
    [filtered, activeExamForStats]
  );

  const maxBucket = Math.max(1, ...stats.distribution.map((b) => b.count));

  const handleExportCsv = () => {
    const csv = exportSubmissionsToCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bang-diem-chamnhanh-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Filter & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm theo SBD, họ tên hoặc mã đề"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm SBD, họ tên, mã đề..."
              className="w-full h-10 pl-9 pr-3 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
          <select
            aria-label="Lọc theo bộ đề"
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            className="h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          >
            <option value="all">Tất cả bộ đề ({submissions.length} bài)</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                Mã {ex.examCode} — {ex.title}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={handleExportCsv}
          className="min-h-[40px] px-4 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 disabled:opacity-40 rounded-lg flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Xuất Excel (CSV)
        </button>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Tổng bài đã chấm</div>
          <div
            data-testid="gradebook-total-count"
            className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums"
          >
            {stats.count}
          </div>
          <div className="mt-1 text-xs text-slate-500">bài thi hợp lệ</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Điểm trung bình</div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#0284C7] font-mono tabular-nums">
            {stats.average.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Cao nhất {stats.highest.toFixed(2)} · Thấp {stats.lowest.toFixed(2)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Tỷ lệ đạt (≥ 50%)</div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold text-emerald-700 font-mono tabular-nums">
            {stats.passRate}%
          </div>
          <div className="mt-1 text-xs text-slate-500">trên tổng số bài lọc</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Tỷ lệ giỏi (≥ 80%)</div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.excellentRate}%
          </div>
          <div className="mt-1 text-xs text-slate-500">từ 8,0 điểm trở lên</div>
        </div>
      </div>

      {/* Analytics Row: Score Distribution & Item Difficulty */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Phổ điểm lớp (quy đổi thang 10)</h3>
            <p className="text-xs text-slate-500">Phân bổ số lượng bài thi theo các mốc điểm</p>
          </div>
          <div className="grid grid-cols-5 gap-3 items-end h-40 pt-4">
            {stats.distribution.map((item) => {
              const pct = Math.round((item.count / maxBucket) * 100);
              return (
                <div key={item.bucket} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                    {item.count}
                  </span>
                  <div className="w-full max-w-[48px] bg-slate-100 rounded-t-lg h-24 flex items-end overflow-hidden">
                    <div
                      className="w-full bg-[#0284C7] rounded-t-lg transition-all duration-300"
                      style={{ height: `${Math.max(item.count > 0 ? 12 : 0, pct)}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">{item.bucket}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Câu hỏi học sinh sai nhiều nhất</h3>
            <p className="text-xs text-slate-500">
              {activeExamForStats ? activeExamForStats.title : 'Phân tích độ khó theo câu'}
            </p>
          </div>
          {stats.hardestQuestions.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Chưa đủ dữ liệu bài chấm để thống kê câu sai nhiều.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.hardestQuestions.map((hq) => (
                <div key={hq.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{hq.label}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      Đúng {hq.accuracy}% · Sai {hq.wrongCount} bài
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        hq.accuracy < 50 ? 'bg-red-500' : hq.accuracy < 75 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${hq.accuracy}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Gradebook Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Chi tiết bảng điểm ({filtered.length})</h3>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Chưa có bài chấm nào khớp bộ lọc. Hãy chuyển sang mục Quét chấm bài để bắt đầu chấm.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">SBD / Thí sinh</th>
                  <th className="py-3 px-4">Mã đề · Kỳ thi</th>
                  <th className="py-3 px-3 text-right">P.I</th>
                  <th className="py-3 px-3 text-right">P.II</th>
                  <th className="py-3 px-3 text-right">P.III</th>
                  <th className="py-3 px-4 text-right">Tổng điểm</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {sub.studentId || 'Chưa rõ'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {sub.studentName || 'Chưa ghi tên'} ·{' '}
                        {sub.engine === 'gemini-vision' ? 'AI Vision' : 'OMR Cục bộ'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-semibold text-slate-800">
                        Mã {sub.examCode}
                      </div>
                      <div className="text-xs text-slate-500 max-w-[220px] truncate">
                        {sub.examTitle}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {sub.part1Score.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {sub.part2Score.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {sub.part3Score.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {sub.totalScore.toFixed(2)}
                      </span>
                      <span className="text-xs text-slate-400 font-mono">
                        /{sub.maxScore.toFixed(0)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Xem mã QR phiếu điểm của SBD ${sub.studentId}`}
                          onClick={() => onOpenResultQr(sub)}
                          className="p-2 text-slate-500 hover:text-[#0284C7] rounded-lg hover:bg-sky-50"
                        >
                          <QrCode className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Xóa bài chấm của SBD ${sub.studentId}`}
                          onClick={() => onDeleteSubmission(sub.id)}
                          className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
