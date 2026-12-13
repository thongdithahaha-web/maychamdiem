import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, X } from 'lucide-react';
import type { GradedSubmission } from '../types/omr';
import { encodeResultSlipQr } from '../utils/qrCodec';

interface Props {
  submission: GradedSubmission | null;
  onClose: () => void;
}

export function ResultQrModal({ submission, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!submission || !canvasRef.current) return;
    const payload = encodeResultSlipQr(submission);
    QRCode.toCanvas(canvasRef.current, payload, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    }).catch((err) => console.error('Result QR render error:', err));
  }, [submission]);

  if (!submission) return null;

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const a = document.createElement('a');
    a.download = `phieu-diem-qr-${submission.studentId || 'hocsinh'}.png`;
    a.href = canvasRef.current.toDataURL('image/png');
    a.click();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-qr-title"
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="result-qr-title" className="text-base font-semibold text-slate-900">
              Mã QR Phiếu điểm thí sinh
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{submission.examTitle}</p>
          </div>
          <button
            type="button"
            aria-label="Đóng hộp thoại mã QR"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3 py-2">
          <div className="p-3 bg-white border border-slate-200 rounded-2xl">
            <canvas ref={canvasRef} className="block" />
          </div>
          <div className="text-center space-y-1">
            <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {submission.totalScore.toFixed(2)}{' '}
              <span className="text-sm font-normal text-slate-500">
                / {submission.maxScore.toFixed(2)} đ
              </span>
            </div>
            <div className="text-xs text-slate-600 font-mono">
              SBD {submission.studentId} · Mã đề {submission.examCode}
            </div>
            {submission.studentName && (
              <div className="text-xs font-medium text-slate-800">{submission.studentName}</div>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 min-h-[42px] px-4 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 rounded-xl flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Tải ảnh QR
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            In
          </button>
        </div>
      </div>
    </div>
  );
}
