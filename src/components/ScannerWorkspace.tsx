import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Crosshair,
  FileImage,
  Flashlight,
  Layers,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  SwitchCamera,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  DetectedSheetData,
  ExamConfig,
  GradeBreakdown,
  GradedSubmission,
  GradingEngine,
  Point2D,
} from '../types/omr';
import { DEMO_SCAN_SAMPLE } from '../utils/demoData';
import {
  detectSheetCorners,
  drawGradedOverlay,
  generateDemoFilledSheetDataUrl,
  runLocalOmrAnalysis,
} from '../utils/omrEngine';
import { gradeSheet } from '../utils/scoring';
import { USER_SAMPLE_CORNER_RATIOS, USER_SAMPLE_SHEET_URL } from '../utils/sheetTemplate';

interface Props {
  exams: ExamConfig[];
  selectedExamId: string;
  onSelectExamId: (id: string) => void;
  onSaveSubmission: (sub: GradedSubmission) => Promise<void>;
  onOpenResultQr: (sub: GradedSubmission) => void;
  ownerId: string;
}

type InputMode = 'camera' | 'upload';
type ReviewTab = 'part1' | 'part2' | 'part3';

interface BatchItem {
  id: string;
  name: string;
  dataUrl: string;
  status: 'pending' | 'grading' | 'done' | 'error';
  scoreText?: string;
}

export function ScannerWorkspace({
  exams,
  selectedExamId,
  onSelectExamId,
  onSaveSubmission,
  onOpenResultQr,
  ownerId,
}: Props) {
  const activeExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) ?? exams[0],
    [exams, selectedExamId]
  );

  const [inputMode, setInputMode] = useState<InputMode>('upload');
  const [engine, setEngine] = useState<GradingEngine>('local-omr');
  const [reviewTab, setReviewTab] = useState<ReviewTab>('part1');

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Active image & canvas state
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceImageRef = useRef<HTMLImageElement | null>(null);
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const [imageDims, setImageDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [corners, setCorners] = useState<[Point2D, Point2D, Point2D, Point2D] | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState<number | null>(null);

  // Detection & grading state
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [detected, setDetected] = useState<DetectedSheetData | null>(null);
  const [studentName, setStudentName] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Batch upload queue
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-match exam by detected examCode when possible
  const matchedExam = useMemo(() => {
    if (!activeExam) return undefined;
    if (detected?.examCode) {
      const exact = exams.find((e) => e.examCode === detected.examCode);
      if (exact) return exact;
    }
    return activeExam;
  }, [activeExam, detected?.examCode, exams]);

  const breakdown: GradeBreakdown | null = useMemo(() => {
    if (!detected || !matchedExam) return null;
    return gradeSheet(matchedExam, {
      part1Answers: detected.part1Answers,
      part2Answers: detected.part2Answers,
      part3Answers: detected.part3Answers,
    });
  }, [detected, matchedExam]);

  // Stop camera stream cleanly
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Trình duyệt hiện tại không hỗ trợ truy cập camera trực tiếp. Bạn có thể chuyển sang tab "Tải ảnh phiếu" hoặc chụp ảnh từ điện thoại rồi chọn lên.'
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));
        setCameraActive(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        setCameraError(
          msg
            ? `Không thể mở camera (${msg}). Vui lòng cấp quyền camera hoặc dùng chế độ tải ảnh.`
            : 'Không thể mở camera. Vui lòng cấp quyền truy cập camera hoặc chọn ảnh từ máy.'
        );
      }
    },
    [facingMode, stopCamera]
  );

  useEffect(() => {
    if (inputMode === 'camera') {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [inputMode, facingMode, startCamera, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  // Load image into memory and run either local OMR or Gemini Vision
  const analyzeImage = useCallback(
    async (
      dataUrl: string,
      selectedEngine: GradingEngine,
      overrideCorners?: [Point2D, Point2D, Point2D, Point2D]
    ) => {
      if (!activeExam) return;
      setIsProcessing(true);
      setErrorMessage(null);
      setSavedNotice(null);
      setStatusMessage(
        selectedEngine === 'gemini-vision'
          ? 'Đang gửi phiếu tới AI Vision (Gemini 4 Hydrogen) để đọc ô tô...'
          : 'Đang định vị 4 góc phiếu và phân tích mật độ tô chì...'
      );

      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh phiếu.'));
          el.src = dataUrl;
        });

        const maxW = 1280;
        const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
        const w = Math.round(img.naturalWidth * scale);
        const h = Math.round(img.naturalHeight * scale);

        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const offCtx = off.getContext('2d');
        if (!offCtx) throw new Error('Không thể tạo ngữ cảnh xử lý ảnh.');
        offCtx.drawImage(img, 0, 0, w, h);

        sourceImageRef.current = img;
        setCurrentImageUrl(dataUrl);
        setImageDims({ w, h });

        const imgData = offCtx.getImageData(0, 0, w, h);
        const surface = { width: w, height: h, data: imgData.data };
        const usedCorners = overrideCorners ?? detectSheetCorners(surface);
        setCorners(usedCorners);

        if (selectedEngine === 'gemini-vision') {
          const jpegDataUrl = off.toDataURL('image/jpeg', 0.88);
          const resp = await fetch('/api/omr/grade', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageDataUrl: jpegDataUrl,
              part1Count: activeExam.part1Count,
              part2Count: activeExam.part2Count,
              part3Count: activeExam.part3Count,
            }),
          });
          const payload = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            throw new Error(payload?.error || 'Lỗi kết nối máy chủ AI Vision.');
          }
          setDetected({
            ...payload,
            corners: usedCorners,
          });
          setStatusMessage('Đã chấm xong bằng AI Vision. Bạn có thể bấm vào từng câu để hậu kiểm.');
        } else {
          const result = runLocalOmrAnalysis(surface, activeExam, usedCorners);
          setDetected(result);
          setStatusMessage('Đã chấm tức thì bằng OMR cục bộ. Có thể kéo 4 góc nếu ảnh bị lệch.');
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Lỗi không xác định khi chấm bài.');
      } finally {
        setIsProcessing(false);
      }
    },
    [activeExam]
  );

  // Redraw visual annotated overlay canvas whenever breakdown, corners, or image updates
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    const img = sourceImageRef.current;
    if (!canvas || !img || !imageDims.w || !imageDims.h) return;

    canvas.width = imageDims.w;
    canvas.height = imageDims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, imageDims.w, imageDims.h);
    if (corners && breakdown && matchedExam && detected) {
      drawGradedOverlay(
        ctx,
        imageDims.w,
        imageDims.h,
        corners,
        matchedExam,
        breakdown,
        detected.studentId,
        detected.examCode
      );
    }
  }, [breakdown, corners, detected, imageDims, matchedExam]);

  // Capture photo from live camera
  const handleCaptureFromCamera = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const capCanvas = document.createElement('canvas');
    capCanvas.width = video.videoWidth;
    capCanvas.height = video.videoHeight;
    const ctx = capCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = capCanvas.toDataURL('image/jpeg', 0.92);
    setInputMode('upload');
    await analyzeImage(dataUrl, engine);
  };

  // Load user's attached blank Moon.vn photo OR realistic filled demo sheet
  const handleDemoFilledSheet = async () => {
    if (!activeExam) return;
    setInputMode('upload');
    setIsProcessing(true);
    setErrorMessage(null);
    setStatusMessage('Đang tạo phiếu mẫu đã tô chì trên mẫu Moon.vn THPT 2025...');
    try {
      const sample = {
        studentId: DEMO_SCAN_SAMPLE.studentId,
        examCode: activeExam.examCode,
        part1Answers: activeExam.part1Key.map((k, idx) =>
          idx === 6 ? (k === 'A' ? 'B' : 'A') : k
        ),
        part2Answers: activeExam.part2Key.map((k, idx) =>
          idx === 2 && k.length === 4 ? `${k.slice(0, 3)}${k[3] === 'D' ? 'S' : 'D'}` : k
        ),
        part3Answers: activeExam.part3Key,
      };
      const { dataUrl, corners: exactCorners } = await generateDemoFilledSheetDataUrl(
        USER_SAMPLE_SHEET_URL,
        sample
      );
      setStudentName('Đỗ Minh Quân (Mẫu thử)');
      await analyzeImage(dataUrl, 'local-omr', exactCorners);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể tạo phiếu mẫu.');
      setIsProcessing(false);
    }
  };

  const handleLoadOriginalUserSheet = async () => {
    setInputMode('upload');
    setStudentName('');
    setErrorMessage(null);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Không thể mở ảnh phiếu gốc.'));
        el.src = USER_SAMPLE_SHEET_URL;
      });
      const maxW = 1280;
      const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const w = Math.round(img.naturalWidth * scale);
      const h = Math.round(img.naturalHeight * scale);
      const exactCorners = USER_SAMPLE_CORNER_RATIOS.map((p) => ({
        x: p.x * w,
        y: p.y * h,
      })) as [Point2D, Point2D, Point2D, Point2D];

      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d')?.drawImage(img, 0, 0, w, h);
      await analyzeImage(c.toDataURL('image/jpeg', 0.92), engine, exactCorners);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể mở ảnh phiếu gốc.');
    }
  };

  // Handle single or multi-file image upload
  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const loaded: BatchItem[] = [];
    for (const file of Array.from(files).slice(0, 20)) {
      if (!file.type.startsWith('image/')) continue;
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.readAsDataURL(file);
      });
      loaded.push({
        id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        dataUrl,
        status: 'pending',
      });
    }
    if (loaded.length === 0) return;
    setBatchQueue(loaded);
    setStudentName('');
    await analyzeImage(loaded[0].dataUrl, engine);
  };

  const handleGradeAllBatch = async () => {
    if (!activeExam || batchQueue.length === 0) return;
    setIsProcessing(true);
    setErrorMessage(null);
    let gradedCount = 0;

    for (let idx = 0; idx < batchQueue.length; idx++) {
      const item = batchQueue[idx];
      setBatchQueue((prev) =>
        prev.map((b) => (b.id === item.id ? { ...b, status: 'grading' } : b))
      );
      setStatusMessage(`Đang chấm hàng loạt phiếu ${idx + 1}/${batchQueue.length}...`);

      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Không đọc được ảnh.'));
          el.src = item.dataUrl;
        });
        const maxW = 1280;
        const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
        const w = Math.round(img.naturalWidth * scale);
        const h = Math.round(img.naturalHeight * scale);
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        if (!ctx) throw new Error('Canvas error');
        ctx.drawImage(img, 0, 0, w, h);

        let result: DetectedSheetData;
        if (engine === 'gemini-vision') {
          const resp = await fetch('/api/omr/grade', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageDataUrl: off.toDataURL('image/jpeg', 0.85),
              part1Count: activeExam.part1Count,
              part2Count: activeExam.part2Count,
              part3Count: activeExam.part3Count,
            }),
          });
          const payload = await resp.json().catch(() => ({}));
          if (!resp.ok) throw new Error(payload?.error || 'AI error');
          result = payload;
        } else {
          const surface = { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
          result = runLocalOmrAnalysis(surface, activeExam);
        }

        const targetExam =
          exams.find((e) => e.examCode === result.examCode) ?? activeExam;
        const scored = gradeSheet(targetExam, {
          part1Answers: result.part1Answers,
          part2Answers: result.part2Answers,
          part3Answers: result.part3Answers,
        });
        const nowIso = new Date().toISOString();
        await onSaveSubmission({
          id: `sub_batch_${Date.now()}_${idx}`,
          ownerId,
          examId: targetExam.id,
          examTitle: targetExam.title,
          examCode: result.examCode || targetExam.examCode,
          studentId: result.studentId || `Phiếu ${idx + 1}`,
          studentName: '',
          engine: result.engine,
          totalScore: scored.totalScore,
          maxScore: scored.maxScore,
          part1Score: scored.part1Score,
          part2Score: scored.part2Score,
          part3Score: scored.part3Score,
          part1Answers: result.part1Answers,
          part2Answers: result.part2Answers,
          part3Answers: result.part3Answers,
          confidence: result.confidence,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        gradedCount += 1;
        setBatchQueue((prev) =>
          prev.map((b) =>
            b.id === item.id
              ? { ...b, status: 'done', scoreText: `${scored.totalScore.toFixed(2)}đ` }
              : b
          )
        );
      } catch {
        setBatchQueue((prev) =>
          prev.map((b) => (b.id === item.id ? { ...b, status: 'error' } : b))
        );
      }
    }

    setIsProcessing(false);
    setSavedNotice(`Đã chấm & lưu thành công ${gradedCount}/${batchQueue.length} phiếu vào bảng điểm.`);
  };

  // Interactive corner drag calibration on overlay canvas
  const getCanvasPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>): Point2D | null => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!calibrating || !corners) return;
    const pt = getCanvasPointerCoords(e);
    if (!pt) return;
    const hitRadius = Math.max(36, imageDims.w * 0.045);
    let nearestIdx = -1;
    let nearestDist = hitRadius;
    corners.forEach((c, idx) => {
      const d = Math.hypot(c.x - pt.x, c.y - pt.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearestIdx = idx;
      }
    });
    if (nearestIdx !== -1) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraggingCornerIdx(nearestIdx);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingCornerIdx === null || !corners) return;
    const pt = getCanvasPointerCoords(e);
    if (!pt) return;
    const next = [...corners] as [Point2D, Point2D, Point2D, Point2D];
    next[draggingCornerIdx] = {
      x: Math.max(0, Math.min(imageDims.w, pt.x)),
      y: Math.max(0, Math.min(imageDims.h, pt.y)),
    };
    setCorners(next);
  };

  const handleCanvasPointerUp = async () => {
    if (draggingCornerIdx === null || !corners || !currentImageUrl) return;
    setDraggingCornerIdx(null);
    await analyzeImage(currentImageUrl, 'local-omr', corners);
  };

  // Manual override handlers on detected answers
  const updatePart1Answer = (qIdx: number, letter: string) => {
    if (!detected) return;
    const next = [...detected.part1Answers];
    next[qIdx] = next[qIdx] === letter ? '' : letter;
    setDetected({ ...detected, part1Answers: next });
    setSavedNotice(null);
  };

  const updatePart2SubAnswer = (qIdx: number, subIdx: number, val: 'D' | 'S') => {
    if (!detected) return;
    const next = [...detected.part2Answers];
    const current = (next[qIdx] || '----').padEnd(4, '-').split('');
    current[subIdx] = current[subIdx] === val ? '-' : val;
    next[qIdx] = current.join('');
    setDetected({ ...detected, part2Answers: next });
    setSavedNotice(null);
  };

  const updatePart3Answer = (qIdx: number, val: string) => {
    if (!detected) return;
    const next = [...detected.part3Answers];
    next[qIdx] = val.slice(0, 8);
    setDetected({ ...detected, part3Answers: next });
    setSavedNotice(null);
  };

  const buildCurrentSubmission = (): GradedSubmission | null => {
    if (!detected || !breakdown || !matchedExam) return null;
    const nowIso = new Date().toISOString();
    return {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      examId: matchedExam.id,
      examTitle: matchedExam.title,
      examCode: detected.examCode || matchedExam.examCode,
      studentId: detected.studentId || 'Chưa rõ',
      studentName: studentName.trim(),
      engine: detected.engine,
      totalScore: breakdown.totalScore,
      maxScore: breakdown.maxScore,
      part1Score: breakdown.part1Score,
      part2Score: breakdown.part2Score,
      part3Score: breakdown.part3Score,
      part1Answers: detected.part1Answers,
      part2Answers: detected.part2Answers,
      part3Answers: detected.part3Answers,
      confidence: detected.confidence,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  };

  const handleSaveResult = async () => {
    const sub = buildCurrentSubmission();
    if (!sub) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      await onSaveSubmission(sub);
      setSavedNotice(`Đã lưu điểm ${sub.totalScore.toFixed(2)} của SBD ${sub.studentId} vào bảng điểm.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể lưu bài chấm.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenQrTicket = () => {
    const sub = buildCurrentSubmission();
    if (sub) onOpenResultQr(sub);
  };

  if (!activeExam) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <p className="text-sm text-slate-600">Chưa có bộ đề nào. Hãy tạo đáp án trước khi chấm.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Workspace Control Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          <label htmlFor="scanner-exam-select" className="text-xs font-semibold text-slate-500 whitespace-nowrap">
            Bộ đề đang chấm
          </label>
          <select
            id="scanner-exam-select"
            value={activeExam.id}
            onChange={(e) => onSelectExamId(e.target.value)}
            className="flex-1 min-w-0 max-w-md h-10 px-3 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                Mã {ex.examCode} — {ex.title}
              </option>
            ))}
          </select>
          <div className="text-xs text-slate-500 whitespace-nowrap">
            P.I {activeExam.part1Count} câu · P.II {activeExam.part2Count} câu · P.III {activeExam.part3Count} câu
          </div>
        </div>

        {/* Grading Engine Segmented Toggle */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setEngine('local-omr')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              engine === 'local-omr'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            OMR Siêu Tốc
          </button>
          <button
            type="button"
            onClick={() => setEngine('gemini-vision')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              engine === 'gemini-vision'
                ? 'bg-white text-[#0284C7] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            AI Vision (Chống nghiêng)
          </button>
        </div>
      </div>

      {/* Main 2-Zone Sandbox Layout (60% Visual Stage / 40% Grading Deck) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT STAGE: Camera / Image Upload / Annotated OMR Canvas */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setInputMode('camera')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  inputMode === 'camera'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                Camera điện thoại
              </button>
              <button
                type="button"
                onClick={() => setInputMode('upload')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  inputMode === 'upload'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileImage className="w-3.5 h-3.5" aria-hidden="true" />
                Ảnh / Chấm hàng loạt
              </button>
            </div>

            <div className="flex items-center gap-2">
              {currentImageUrl && inputMode === 'upload' && (
                <>
                  <button
                    type="button"
                    onClick={() => setCalibrating((v) => !v)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                      calibrating
                        ? 'bg-sky-50 border-sky-300 text-sky-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                    {calibrating ? 'Đang chỉnh 4 góc' : 'Chỉnh 4 góc'}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => analyzeImage(currentImageUrl, engine, corners ?? undefined)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isProcessing ? 'animate-spin' : ''}`} aria-hidden="true" />
                    Chấm lại
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* CAMERA VIEWFINDER */}
            {inputMode === 'camera' && (
              <div className="space-y-3">
                <div className="relative w-full aspect-[3/4] max-h-[540px] bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
                  />

                  {/* Precision Moon.vn 4-Corner Reticle Overlay */}
                  {cameraActive && (
                    <svg
                      viewBox="0 0 300 400"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      <rect
                        x="18"
                        y="22"
                        width="264"
                        height="356"
                        fill="none"
                        stroke="rgba(56,189,248,0.85)"
                        strokeWidth="1.5"
                        strokeDasharray="6 4"
                      />
                      {/* 4 Corner Black Square Targets */}
                      <rect x="16" y="20" width="16" height="16" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
                      <rect x="268" y="20" width="16" height="16" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
                      <rect x="16" y="364" width="16" height="16" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
                      <rect x="268" y="364" width="16" height="16" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
                      {/* Section guides */}
                      <line x1="18" y1="140" x2="282" y2="140" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                      <line x1="18" y1="226" x2="282" y2="226" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                      <line x1="18" y1="286" x2="282" y2="286" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                      <text x="195" y="42" fill="#E0F2FE" fontSize="9" fontWeight="600">SBD & MÃ ĐỀ</text>
                      <text x="26" y="154" fill="#E0F2FE" fontSize="9" fontWeight="600">PHẦN I (1–40)</text>
                      <text x="26" y="240" fill="#E0F2FE" fontSize="9" fontWeight="600">PHẦN II (ĐÚNG/SAI)</text>
                      <text x="26" y="300" fill="#E0F2FE" fontSize="9" fontWeight="600">PHẦN III (TRẢ LỜI NGẮN)</text>
                    </svg>
                  )}

                  {!cameraActive && (
                    <div className="absolute inset-0 p-6 flex flex-col items-center justify-center text-center text-slate-200 space-y-3">
                      <Camera className="w-10 h-10 text-sky-400" aria-hidden="true" />
                      <p className="text-sm font-medium max-w-sm">
                        {cameraError || 'Đang khởi động camera điện thoại...'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => startCamera(facingMode)}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-600 rounded-lg"
                        >
                          Thử mở lại camera
                        </button>
                        <button
                          type="button"
                          onClick={() => setInputMode('upload')}
                          className="px-4 py-2 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 rounded-lg"
                        >
                          Chuyển sang tải ảnh
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Camera Action Controls */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                      aria-label="Đổi camera trước sau"
                      className="min-h-[44px] px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5"
                    >
                      <SwitchCamera className="w-4 h-4" aria-hidden="true" />
                      Đảo camera
                    </button>
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        aria-label="Bật tắt đèn flash"
                        className={`min-h-[44px] px-3 text-xs font-medium rounded-xl flex items-center gap-1.5 ${
                          torchOn
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Flashlight className="w-4 h-4" aria-hidden="true" />
                        Đèn flash
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!cameraActive || isProcessing}
                    onClick={handleCaptureFromCamera}
                    className="min-h-[44px] px-5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-sky-700 disabled:opacity-40 rounded-xl flex items-center gap-2 transition-colors"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    Chụp & Chấm ngay
                  </button>
                </div>
              </div>
            )}

            {/* IMAGE UPLOAD & ANNOTATED OVERLAY CANVAS */}
            {inputMode === 'upload' && (
              <div className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  capture="environment"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />

                {!currentImageUrl ? (
                  <div className="border border-dashed border-slate-300 rounded-xl bg-slate-50/70 p-6 sm:p-8 text-center space-y-5">
                    <div className="mx-auto w-12 h-12 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-[#0284C7]">
                      <Upload className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div className="space-y-1.5 max-w-md mx-auto">
                      <h2 className="text-base font-semibold text-slate-900">
                        Tải ảnh phiếu Moon.vn THPT 2025 hoặc chụp ngay
                      </h2>
                      <p className="text-sm text-slate-500">
                        Hỗ trợ chọn 1 hoặc nhiều ảnh cùng lúc để chấm hàng loạt. Tự nhận diện 4 điểm
                        định vị góc, SBD 8 số, Mã đề 4 số và đầy đủ Phần I, II, III.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-sky-700 rounded-xl transition-colors flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4" aria-hidden="true" />
                        Chọn ảnh từ máy / điện thoại
                      </button>
                      <button
                        type="button"
                        onClick={handleDemoFilledSheet}
                        className="min-h-[44px] px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                        Chấm thử phiếu mẫu đã tô
                      </button>
                      <button
                        type="button"
                        onClick={handleLoadOriginalUserSheet}
                        className="min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
                      >
                        Mở ảnh phiếu gốc của bạn
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {calibrating && (
                      <div className="px-3.5 py-2.5 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900 flex items-center justify-between gap-2">
                        <span>
                          Kéo 4 chấm tròn xanh dương vào đúng tâm 4 ô vuông đen ở 4 góc phiếu, sau đó
                          thả tay để tự động chấm lại.
                        </span>
                        <button
                          type="button"
                          onClick={() => setCalibrating(false)}
                          className="font-semibold underline whitespace-nowrap"
                        >
                          Xong
                        </button>
                      </div>
                    )}

                    <div className="relative bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center">
                      <canvas
                        ref={overlayCanvasRef}
                        data-testid="omr-overlay-canvas"
                        onPointerDown={handleCanvasPointerDown}
                        onPointerMove={handleCanvasPointerMove}
                        onPointerUp={handleCanvasPointerUp}
                        className={`w-full h-auto max-h-[620px] object-contain ${
                          calibrating ? 'cursor-crosshair touch-none' : ''
                        }`}
                      />
                      {isProcessing && (
                        <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] flex flex-col items-center justify-center text-white gap-2.5 p-4 text-center">
                          <RefreshCw className="w-7 h-7 animate-spin text-sky-400" aria-hidden="true" />
                          <p className="text-sm font-medium">{statusMessage}</p>
                        </div>
                      )}
                    </div>

                    {/* Legend & quick action strip below canvas */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                          Đúng
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-600" aria-hidden="true" />
                          Sai
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-600" aria-hidden="true" />
                          Đáp án đúng
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                        >
                          Chọn ảnh khác
                        </button>
                        <button
                          type="button"
                          onClick={handleDemoFilledSheet}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                        >
                          Chấm thử mẫu tô
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentImageUrl(null);
                            setDetected(null);
                            setCorners(null);
                            setErrorMessage(null);
                            setSavedNotice(null);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Xóa ảnh
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Batch Upload Queue Strip */}
                {batchQueue.length > 1 && (
                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                        Hàng đợi ảnh ({batchQueue.length} phiếu)
                      </span>
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={handleGradeAllBatch}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0284C7] hover:bg-sky-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                      >
                        Chấm & lưu tất cả ({batchQueue.length})
                      </button>
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {batchQueue.map((item, idx) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => analyzeImage(item.dataUrl, engine)}
                          className="shrink-0 w-24 text-left border border-slate-200 rounded-lg p-1.5 hover:border-sky-400 transition-colors bg-white"
                        >
                          <img
                            src={item.dataUrl}
                            alt={`Phiếu ${idx + 1}: ${item.name}`}
                            className="w-full h-16 object-cover rounded"
                          />
                          <p className="text-[11px] font-medium text-slate-700 truncate mt-1">
                            {item.scoreText ? `${item.scoreText} · ` : `#${idx + 1} `}
                            {item.name}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
              >
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT DECK: Score Readout, Metadata & Interactive Post-Scan Override */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          {!detected || !breakdown || !matchedExam ? (
            <div className="py-10 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-900">Sẵn sàng chấm bài</h3>
                <p className="text-sm text-slate-500 max-w-xs mx-auto">
                  Chụp phiếu bằng camera, tải ảnh lên hoặc bấm &ldquo;Chấm thử phiếu mẫu đã tô&rdquo;
                  để xem kết quả chi tiết từng phần.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDemoFilledSheet}
                className="px-4 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Xem thử kết quả trên phiếu mẫu
              </button>
            </div>
          ) : (
            <>
              {/* Score Header */}
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {detected.engine === 'gemini-vision' ? 'AI Vision' : 'OMR Cục bộ'} · Độ tin cậy{' '}
                    {detected.confidence}%
                  </p>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span
                      data-testid="graded-total-score"
                      className="text-4xl font-bold tracking-tight text-slate-900 font-mono tabular-nums"
                    >
                      {breakdown.totalScore.toFixed(2)}
                    </span>
                    <span className="text-sm font-mono text-slate-500 tabular-nums">
                      / {breakdown.maxScore.toFixed(2)} đ
                    </span>
                  </div>
                </div>
                <div className="text-right text-xs text-slate-600 space-y-1 font-mono tabular-nums">
                  <div>P.I: {breakdown.part1Score.toFixed(2)}/{breakdown.part1Max.toFixed(2)}</div>
                  <div>P.II: {breakdown.part2Score.toFixed(2)}/{breakdown.part2Max.toFixed(2)}</div>
                  <div>P.III: {breakdown.part3Score.toFixed(2)}/{breakdown.part3Max.toFixed(2)}</div>
                </div>
              </div>

              {/* Student ID, Exam Code, Optional Name */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="detected-sbd" className="block text-xs font-medium text-slate-500 mb-1">
                    Số báo danh (8 số)
                  </label>
                  <input
                    id="detected-sbd"
                    type="text"
                    maxLength={12}
                    value={detected.studentId}
                    onChange={(e) => setDetected({ ...detected, studentId: e.target.value })}
                    placeholder="01024859"
                    className="w-full h-10 px-3 text-sm font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>
                <div>
                  <label htmlFor="detected-code" className="block text-xs font-medium text-slate-500 mb-1">
                    Mã đề (4 số)
                  </label>
                  <input
                    id="detected-code"
                    type="text"
                    maxLength={8}
                    value={detected.examCode}
                    onChange={(e) => setDetected({ ...detected, examCode: e.target.value })}
                    placeholder={matchedExam.examCode}
                    className="w-full h-10 px-3 text-sm font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="student-name-input" className="block text-xs font-medium text-slate-500 mb-1">
                    Họ tên thí sinh (tuỳ chọn)
                  </label>
                  <input
                    id="student-name-input"
                    type="text"
                    maxLength={100}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Nhập tên học sinh nếu muốn hiện trong bảng điểm..."
                    className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>
              </div>

              {/* Warnings */}
              {detected.warnings.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
                  <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                    Lưu ý hậu kiểm ({detected.warnings.length})
                  </div>
                  <ul className="text-xs text-amber-800 space-y-0.5 pl-5 list-disc">
                    {detected.warnings.slice(0, 4).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Interactive Review Tabs (Click any question to override smudged bubbles) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setReviewTab('part1')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        reviewTab === 'part1'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Phần I ({breakdown.part1CorrectCount}/{matchedExam.part1Count})
                    </button>
                    {matchedExam.part2Count > 0 && (
                      <button
                        type="button"
                        onClick={() => setReviewTab('part2')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          reviewTab === 'part2'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Phần II ({breakdown.part2Score.toFixed(2)}đ)
                      </button>
                    )}
                    {matchedExam.part3Count > 0 && (
                      <button
                        type="button"
                        onClick={() => setReviewTab('part3')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          reviewTab === 'part3'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Phần III ({breakdown.part3CorrectCount}/{matchedExam.part3Count})
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">Bấm ô để sửa tay</span>
                </div>

                {/* PART I REVIEW LIST */}
                {reviewTab === 'part1' && (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {breakdown.part1Details.map((item) => (
                      <div
                        key={item.question}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 font-mono font-semibold text-slate-700 tabular-nums">
                            C{item.question}
                          </span>
                          <span
                            className={`font-medium ${
                              item.isCorrect
                                ? 'text-emerald-700'
                                : item.isBlank
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {item.isCorrect ? 'Đúng' : item.isBlank ? 'Trống' : `Sai (ĐA: ${item.expected})`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                            const selected = item.actual === letter;
                            const isKey = item.expected === letter;
                            return (
                              <button
                                key={letter}
                                type="button"
                                aria-label={`Sửa Câu ${item.question} thành ${letter}`}
                                onClick={() => updatePart1Answer(item.question - 1, letter)}
                                className={`w-7 h-7 rounded-md font-mono font-semibold text-xs transition-colors ${
                                  selected
                                    ? isKey
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-red-600 text-white'
                                    : isKey
                                      ? 'bg-sky-50 text-sky-800 border border-sky-300'
                                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                              >
                                {letter}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* PART II REVIEW LIST */}
                {reviewTab === 'part2' && (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {breakdown.part2Details.map((item) => (
                      <div key={item.question} className="p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            Câu {item.question} · Đúng {item.correctCount}/4 ý
                          </span>
                          <span className="font-mono font-semibold text-slate-700 tabular-nums">
                            +{item.earned.toFixed(2)}đ
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {item.subResults.map((sr, subIdx) => (
                            <div
                              key={sr.sub}
                              className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-slate-50 rounded-lg"
                            >
                              <span className="font-mono text-slate-700">
                                {sr.sub}) <span className="text-slate-400">[{sr.expected}]</span>
                              </span>
                              <div className="flex gap-1">
                                {(['D', 'S'] as const).map((choice) => {
                                  const isSelected = sr.actual === choice;
                                  const isRight = sr.expected === choice;
                                  return (
                                    <button
                                      key={choice}
                                      type="button"
                                      onClick={() =>
                                        updatePart2SubAnswer(item.question - 1, subIdx, choice)
                                      }
                                      className={`w-7 h-7 rounded font-semibold text-[11px] ${
                                        isSelected
                                          ? isRight
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-red-600 text-white'
                                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      {choice === 'D' ? 'Đ' : 'S'}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* PART III REVIEW LIST */}
                {reviewTab === 'part3' && (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {breakdown.part3Details.map((item) => (
                      <div
                        key={item.question}
                        className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">
                            Câu {item.question} ·{' '}
                            <span className={item.isCorrect ? 'text-emerald-700' : 'text-red-700'}>
                              {item.isCorrect ? 'Đúng' : `ĐA: ${item.expected || '—'}`}
                            </span>
                          </div>
                        </div>
                        <input
                          type="text"
                          aria-label={`Đáp án Phần III Câu ${item.question}`}
                          value={item.actual}
                          onChange={(e) => updatePart3Answer(item.question - 1, e.target.value)}
                          placeholder="Trống"
                          className={`w-24 h-8 px-2 text-right font-mono font-semibold rounded-md border ${
                            item.isCorrect
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {savedNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>{savedNotice}</span>
                </div>
              )}

              {/* Primary Save + QR Actions */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveResult}
                  className="flex-1 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-sky-700 disabled:opacity-50 rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  {saving ? 'Đang lưu...' : 'Lưu vào bảng điểm'}
                </button>
                <button
                  type="button"
                  onClick={handleOpenQrTicket}
                  className="min-h-[44px] px-4 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                  QR Phiếu điểm
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
