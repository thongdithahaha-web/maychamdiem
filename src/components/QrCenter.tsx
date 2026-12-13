import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  Camera,
  Check,
  Copy,
  Download,
  FileUp,
  Printer,
  QrCode,
  ScanLine,
} from 'lucide-react';
import type { ExamConfig, GradedSubmission } from '../types/omr';
import {
  decodeChamNhanhQr,
  encodeExamKeyQr,
  encodeResultSlipQr,
  type DecodedQrPayload,
} from '../utils/qrCodec';

interface Props {
  exams: ExamConfig[];
  submissions: GradedSubmission[];
  initialExamId?: string;
  onImportExamFromQr: (exam: ExamConfig) => Promise<void>;
  ownerId: string;
}

type QrTab = 'generate' | 'scan' | 'print';

export function QrCenter({
  exams,
  submissions,
  initialExamId,
  onImportExamFromQr,
  ownerId,
}: Props) {
  const [tab, setTab] = useState<QrTab>('generate');
  const [selectedExamId, setSelectedExamId] = useState(initialExamId || exams[0]?.id || '');
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  // Scanner state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [scanningCamera, setScanningCamera] = useState(false);
  const [cameraErr, setCameraErr] = useState<string | null>(null);
  const [manualQrText, setManualQrText] = useState('');
  const [decoded, setDecoded] = useState<DecodedQrPayload | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [importedNotice, setImportedNotice] = useState<string | null>(null);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);

  // Print sheet state
  const [printQrMap, setPrintQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (initialExamId && exams.some((e) => e.id === initialExamId)) {
      setSelectedExamId(initialExamId);
    }
  }, [initialExamId, exams]);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) ?? exams[0],
    [exams, selectedExamId]
  );

  const examQrPayload = useMemo(
    () => (activeExam ? encodeExamKeyQr(activeExam) : ''),
    [activeExam]
  );

  // Render QR onto canvas when active exam changes
  useEffect(() => {
    if (tab !== 'generate' || !examQrPayload || !qrCanvasRef.current) return;
    QRCode.toCanvas(qrCanvasRef.current, examQrPayload, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    }).catch((err) => console.error('QR render error:', err));
  }, [tab, examQrPayload]);

  // Generate printable QR data URLs for all exams + recent submissions when on print tab
  useEffect(() => {
    if (tab !== 'print') return;
    let cancelled = false;
    (async () => {
      const nextMap: Record<string, string> = {};
      for (const ex of exams) {
        nextMap[`exam_${ex.id}`] = await QRCode.toDataURL(encodeExamKeyQr(ex), {
          width: 200,
          margin: 1,
        });
      }
      for (const sub of submissions.slice(0, 12)) {
        nextMap[`sub_${sub.id}`] = await QRCode.toDataURL(encodeResultSlipQr(sub), {
          width: 180,
          margin: 1,
        });
      }
      if (!cancelled) setPrintQrMap(nextMap);
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, exams, submissions]);

  const stopQrCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanningCamera(false);
  }, []);

  useEffect(() => {
    return () => stopQrCamera();
  }, [stopQrCamera]);

  const handleDecodeString = useCallback((raw: string) => {
    setScanError(null);
    setImportedNotice(null);
    const parsed = decodeChamNhanhQr(raw);
    if (!parsed) {
      setDecoded(null);
      setScanError('Mã QR không đúng định dạng ChấmNhanh 2025 hoặc mã kiểm tra bị sai.');
      return;
    }
    setDecoded(parsed);
    stopQrCamera();
  }, [stopQrCamera]);

  const startQrCamera = async () => {
    stopQrCamera();
    setCameraErr(null);
    setScanError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraErr('Trình duyệt không hỗ trợ camera trực tiếp. Vui lòng chọn ảnh QR hoặc dán chuỗi QR.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setScanningCamera(true);

      const scanCanvas = document.createElement('canvas');
      const scanCtx = scanCanvas.getContext('2d');
      const tick = () => {
        const video = videoRef.current;
        if (!video || !scanCtx || !streamRef.current) return;
        if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          scanCanvas.width = video.videoWidth;
          scanCanvas.height = video.videoHeight;
          scanCtx.drawImage(video, 0, 0);
          const imgData = scanCtx.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
          const code = jsQR(imgData.data, imgData.width, imgData.height);
          if (code?.data) {
            handleDecodeString(code.data);
            return;
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setCameraErr(
        err instanceof Error
          ? `Không mở được camera (${err.message}). Hãy tải ảnh mã QR lên thay thế.`
          : 'Không mở được camera. Hãy tải ảnh mã QR lên.'
      );
    }
  };

  const handleDecodeQrImage = async (file: File | undefined) => {
    if (!file) return;
    setScanError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result ?? ''));
        r.onerror = () => reject(new Error('Không thể đọc tệp ảnh QR.'));
        r.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Không đọc được ảnh QR.'));
        el.src = dataUrl;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height);
      if (!code?.data) {
        setScanError('Không tìm thấy mã QR hợp lệ trong hình ảnh này.');
        return;
      }
      setManualQrText(code.data);
      handleDecodeString(code.data);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Không thể giải mã ảnh QR.');
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrCanvasRef.current || !activeExam) return;
    const link = document.createElement('a');
    link.download = `qr-dap-an-${activeExam.examCode}.png`;
    link.href = qrCanvasRef.current.toDataURL('image/png');
    link.click();
  };

  const handleCopyPayload = async () => {
    if (!examQrPayload) return;
    try {
      await navigator.clipboard.writeText(examQrPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  const handleTestDecodeActiveQr = () => {
    if (!examQrPayload) return;
    setTab('scan');
    setManualQrText(examQrPayload);
    handleDecodeString(examQrPayload);
  };

  const handleImportDecodedExam = async () => {
    if (!decoded || decoded.kind !== 'exam-key') return;
    const newExam: ExamConfig = {
      ...decoded.exam,
      id: `exam_qr_${Date.now()}`,
      ownerId,
      title: `${decoded.exam.title} (Từ QR)`,
    };
    await onImportExamFromQr(newExam);
    setImportedNotice(`Đã nhập bộ đề "${newExam.title}" (Mã đề ${newExam.examCode}) vào danh sách đề.`);
  };

  return (
    <div className="space-y-6">
      {/* Segmented Navigation inside QR Center */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              stopQrCamera();
              setTab('generate');
            }}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              tab === 'generate'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
            QR Đáp án (Chia sẻ đề)
          </button>
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              tab === 'scan'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
            Quét QR (Nhập đề / Tra điểm)
          </button>
          <button
            type="button"
            onClick={() => {
              stopQrCamera();
              setTab('print');
            }}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              tab === 'print'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            In nhãn QR hàng loạt
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Mã QR đóng gói toàn bộ đáp án Phần I, II, III có mã kiểm tra toàn vẹn (checksum)
        </p>
      </div>

      {/* TAB 1: GENERATE ANSWER KEY QR */}
      {tab === 'generate' && activeExam && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col items-center text-center space-y-4">
            <div className="p-3 bg-white border border-slate-200 rounded-2xl">
              <canvas ref={qrCanvasRef} data-testid="qr-canvas" className="block" />
            </div>
            <div className="space-y-1">
              <div className="text-base font-semibold text-slate-900">{activeExam.title}</div>
              <div className="text-xs font-mono text-slate-500 tabular-nums">
                Mã đề {activeExam.examCode} · {activeExam.subject} · P.I {activeExam.part1Count} / P.II{' '}
                {activeExam.part2Count} / P.III {activeExam.part3Count}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 w-full">
              <button
                type="button"
                onClick={handleDownloadQrPng}
                className="min-h-[42px] px-4 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 rounded-xl flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Tải ảnh QR (PNG)
              </button>
              <button
                type="button"
                onClick={handleCopyPayload}
                className="min-h-[42px] px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                {copied ? 'Đã sao chép' : 'Sao chép mã QR'}
              </button>
              <button
                type="button"
                onClick={handleTestDecodeActiveQr}
                className="min-h-[42px] px-4 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 rounded-xl"
              >
                Kiểm thử giải mã QR này
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div>
              <label htmlFor="qr-exam-picker" className="block text-xs font-semibold text-slate-600 mb-1.5">
                Chọn bộ đề cần xuất mã QR
              </label>
              <select
                id="qr-exam-picker"
                value={activeExam.id}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full h-11 px-3 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    Mã {ex.examCode} — {ex.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">Nội dung đóng gói trong QR</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-slate-500">Phần I ({activeExam.part1Count} câu)</div>
                  <div className="mt-1 font-mono text-slate-900 break-all">
                    {activeExam.part1Key.slice(0, activeExam.part1Count).map((v) => v || '-').join(' ')}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-slate-500">Phần II ({activeExam.part2Count} câu)</div>
                  <div className="mt-1 font-mono text-slate-900 break-all">
                    {activeExam.part2Key.slice(0, activeExam.part2Count).join(' · ') || 'Không có'}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-slate-500">Phần III ({activeExam.part3Count} câu)</div>
                  <div className="mt-1 font-mono text-slate-900 break-all">
                    {activeExam.part3Key.slice(0, activeExam.part3Count).filter(Boolean).join(' · ') || 'Không có'}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Chuỗi mã hóa QR (CN25)</div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-mono text-slate-600 break-all max-h-28 overflow-auto">
                {examQrPayload}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SCAN QR (CAMERA / IMAGE / PASTE) */}
      {tab === 'scan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Quét mã QR bằng camera, tải ảnh hoặc dán mã
            </h3>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={scanningCamera ? stopQrCamera : startQrCamera}
                className="min-h-[42px] px-4 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 rounded-xl flex items-center gap-1.5"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                {scanningCamera ? 'Dừng camera quét QR' : 'Mở camera quét QR'}
              </button>
              <input
                ref={qrFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleDecodeQrImage(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => qrFileInputRef.current?.click()}
                className="min-h-[42px] px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5"
              >
                <FileUp className="w-4 h-4" aria-hidden="true" />
                Đọc mã QR từ ảnh
              </button>
            </div>

            {scanningCamera && (
              <div className="relative aspect-square max-h-72 mx-auto bg-slate-950 rounded-xl overflow-hidden">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <div className="absolute inset-8 border-2 border-sky-400 rounded-xl pointer-events-none" />
              </div>
            )}

            {cameraErr && <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl">{cameraErr}</p>}

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <label htmlFor="manual-qr-input" className="block text-xs font-medium text-slate-600">
                Hoặc dán chuỗi mã QR (`CN25:KEY:...` hoặc `CN25:RES:...`)
              </label>
              <textarea
                id="manual-qr-input"
                rows={3}
                value={manualQrText}
                onChange={(e) => setManualQrText(e.target.value)}
                placeholder="CN25:KEY:..."
                className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
              <button
                type="button"
                onClick={() => handleDecodeString(manualQrText)}
                className="min-h-[40px] px-4 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Giải mã chuỗi QR
              </button>
            </div>

            {scanError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
                {scanError}
              </div>
            )}
          </div>

          {/* Decoded Result Card */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Kết quả giải mã QR</h3>

            {!decoded ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                Quét một mã QR đáp án hoặc mã QR phiếu điểm để xem nội dung đã xác thực checksum tại đây.
              </p>
            ) : decoded.kind === 'exam-key' ? (
              <div className="space-y-4" data-testid="decoded-qr-exam">
                <div className="p-4 bg-sky-50 border border-sky-200 rounded-xl space-y-1">
                  <div className="text-xs font-semibold text-sky-800">
                    Mã QR Bộ đề đáp án · Checksum hợp lệ ({decoded.checksum})
                  </div>
                  <div className="text-base font-bold text-slate-900">{decoded.exam.title}</div>
                  <div className="text-xs font-mono text-slate-600 tabular-nums">
                    Mã đề {decoded.exam.examCode} · {decoded.exam.subject} · P.I {decoded.exam.part1Count} / P.II{' '}
                    {decoded.exam.part2Count} / P.III {decoded.exam.part3Count}
                  </div>
                </div>

                {importedNotice && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>{importedNotice}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleImportDecodedExam}
                  className="w-full min-h-[44px] px-4 text-sm font-semibold text-white bg-[#0284C7] hover:bg-sky-700 rounded-xl"
                >
                  Nhập bộ đề này vào kho đáp án
                </button>
              </div>
            ) : (
              <div className="space-y-4" data-testid="decoded-qr-result">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                  <div className="text-xs font-semibold text-emerald-800">
                    Phiếu điểm xác thực · Checksum {decoded.checksum}
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <div>
                      <div className="text-lg font-bold text-slate-900 font-mono">
                        SBD {decoded.studentId}
                      </div>
                      <div className="text-xs text-slate-600">
                        {decoded.studentName || 'Thí sinh'} · Mã đề {decoded.examCode}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <span className="text-3xl font-bold text-emerald-800">
                        {decoded.totalScore.toFixed(2)}
                      </span>
                      <span className="text-xs text-slate-500">/{decoded.maxScore.toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="text-xs font-mono text-slate-700 pt-2 border-t border-emerald-200/70 tabular-nums">
                    {decoded.examTitle} · P.I {decoded.part1Score.toFixed(2)} · P.II{' '}
                    {decoded.part2Score.toFixed(2)} · P.III {decoded.part3Score.toFixed(2)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PRINTABLE QR LABELS */}
      {tab === 'print' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Bảng nhãn QR in nhanh (Mã đề & Phiếu điểm học sinh)
              </h3>
              <p className="text-xs text-slate-500">
                Bấm In trang A4 để dán mã QR đáp án lên bìa đề hoặc phát phiếu điểm QR cho học sinh.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[42px] px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl flex items-center gap-2"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              In bảng nhãn QR (A4)
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-3">Mã QR Đáp Án Các Bộ Đề</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {exams.map((ex) => (
                  <div
                    key={ex.id}
                    className="border border-slate-200 rounded-xl p-3 text-center space-y-2 break-inside-avoid"
                  >
                    {printQrMap[`exam_${ex.id}`] ? (
                      <img
                        src={printQrMap[`exam_${ex.id}`]}
                        alt={`QR Đáp án mã đề ${ex.examCode}`}
                        className="w-32 h-32 mx-auto"
                      />
                    ) : (
                      <div className="w-32 h-32 mx-auto bg-slate-100 rounded-lg" />
                    )}
                    <div className="text-xs font-mono font-bold text-slate-900">
                      MÃ ĐỀ {ex.examCode}
                    </div>
                    <div className="text-[11px] text-slate-600 line-clamp-2">{ex.title}</div>
                  </div>
                ))}
              </div>
            </div>

            {submissions.length > 0 && (
              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-500 mb-3">
                  Phiếu Điểm QR Học Sinh Gần Đây
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {submissions.slice(0, 12).map((sub) => (
                    <div
                      key={sub.id}
                      className="border border-slate-200 rounded-xl p-3 text-center space-y-1.5 break-inside-avoid"
                    >
                      {printQrMap[`sub_${sub.id}`] ? (
                        <img
                          src={printQrMap[`sub_${sub.id}`]}
                          alt={`QR Phiếu điểm SBD ${sub.studentId}`}
                          className="w-28 h-28 mx-auto"
                        />
                      ) : (
                        <div className="w-28 h-28 mx-auto bg-slate-100 rounded-lg" />
                      )}
                      <div className="text-xs font-mono font-bold text-slate-900">
                        SBD {sub.studentId} · {sub.totalScore.toFixed(2)}đ
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {sub.studentName || `Mã đề ${sub.examCode}`}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
