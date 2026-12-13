import React, { Suspense, lazy, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BarChart3, Camera, ClipboardCheck, LogIn, LogOut, QrCode } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScannerWorkspace } from './components/ScannerWorkspace';

const AnswerKeyManager = lazy(() =>
  import('./components/AnswerKeyManager').then((m) => ({ default: m.AnswerKeyManager }))
);
const GradebookAnalytics = lazy(() =>
  import('./components/GradebookAnalytics').then((m) => ({ default: m.GradebookAnalytics }))
);
const QrCenter = lazy(() =>
  import('./components/QrCenter').then((m) => ({ default: m.QrCenter }))
);
const ResultQrModal = lazy(() =>
  import('./components/ResultQrModal').then((m) => ({ default: m.ResultQrModal }))
);
import {
  auth,
  deleteExamFromFirestore,
  deleteSubmissionFromFirestore,
  saveExamToFirestore,
  saveSubmissionToFirestore,
  signInWithGoogle,
  signOutUser,
  subscribeUserExams,
  subscribeUserSubmissions,
  testFirestoreConnection,
} from './services/firebase';
import type { ExamConfig, GradedSubmission } from './types/omr';
import { DEMO_EXAMS, DEMO_SUBMISSIONS } from './utils/demoData';

type AppView = 'scan' | 'keys' | 'gradebook' | 'qr';

const LOCAL_EXAMS_KEY = 'chamnhanh2025_exams_2k11_dn_v2';
const LOCAL_SUBS_KEY = 'chamnhanh2025_subs_2k11_dn_v2';

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function AppShell() {
  const [view, setView] = useState<AppView>('scan');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [exams, setExams] = useState<ExamConfig[]>(() =>
    loadLocal<ExamConfig[]>(LOCAL_EXAMS_KEY, DEMO_EXAMS)
  );
  const [submissions, setSubmissions] = useState<GradedSubmission[]>(() =>
    loadLocal<GradedSubmission[]>(LOCAL_SUBS_KEY, DEMO_SUBMISSIONS)
  );
  const [selectedExamId, setSelectedExamId] = useState<string>(
    () => loadLocal<ExamConfig[]>(LOCAL_EXAMS_KEY, DEMO_EXAMS)[0]?.id ?? DEMO_EXAMS[0].id
  );
  const [qrTargetExamId, setQrTargetExamId] = useState<string | undefined>(undefined);
  const [modalSubmission, setModalSubmission] = useState<GradedSubmission | null>(null);

  // Startup Firestore connectivity test & auth state listener
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Live Firestore subscriptions when signed in
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubExams = subscribeUserExams(uid, (cloudExams) => {
      if (cloudExams.length > 0) {
        setExams(cloudExams);
        setSelectedExamId((prev) =>
          cloudExams.some((e) => e.id === prev) ? prev : cloudExams[0].id
        );
      } else {
        // Keep local demos available until teacher saves their first cloud exam
        setExams((prev) => (prev.length > 0 ? prev : DEMO_EXAMS));
      }
    });
    const unsubSubs = subscribeUserSubmissions(uid, (cloudSubs) => {
      setSubmissions(cloudSubs);
    });
    return () => {
      unsubExams();
      unsubSubs();
    };
  }, [authReady, uid]);

  // Persist local mode updates cleanly to localStorage
  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem(LOCAL_EXAMS_KEY, JSON.stringify(exams));
    } catch {
      // ignore storage quota errors
    }
  }, [exams, uid]);

  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem(LOCAL_SUBS_KEY, JSON.stringify(submissions));
    } catch {
      // ignore storage quota errors
    }
  }, [submissions, uid]);

  const handleAuthAction = async () => {
    setAuthError(null);
    try {
      if (user) {
        await signOutUser();
        setExams(loadLocal<ExamConfig[]>(LOCAL_EXAMS_KEY, DEMO_EXAMS));
        setSubmissions(loadLocal<GradedSubmission[]>(LOCAL_SUBS_KEY, DEMO_SUBMISSIONS));
      } else {
        await signInWithGoogle();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'tên miền hiện tại';
        setAuthError(
          `Tên miền "${host}" chưa được cấp phép trong Firebase Authentication (Authorized domains). Hãy thêm "${host}" vào Firebase Console để đồng bộ Google; dữ liệu hiện vẫn đang lưu cục bộ an toàn.`
        );
      } else {
        setAuthError(
          msg
            ? `Không thể đăng nhập Google (${msg}). Dữ liệu vẫn được lưu an toàn trên thiết bị.`
            : 'Không thể đăng nhập lúc này.'
        );
      }
    }
  };

  const handleSaveExam = async (exam: ExamConfig, isExisting: boolean) => {
    if (uid) {
      const savedId = await saveExamToFirestore(uid, exam, isExisting);
      setExams((prev) => {
        const exists = prev.some((e) => e.id === savedId);
        const updated = { ...exam, id: savedId, ownerId: uid };
        return exists ? prev.map((e) => (e.id === savedId ? updated : e)) : [updated, ...prev];
      });
      setSelectedExamId(savedId);
    } else {
      const now = new Date().toISOString();
      const updated = {
        ...exam,
        ownerId: 'local',
        createdAt: exam.createdAt || now,
        updatedAt: now,
      };
      setExams((prev) => {
        const exists = prev.some((e) => e.id === updated.id);
        return exists ? prev.map((e) => (e.id === updated.id ? updated : e)) : [updated, ...prev];
      });
      setSelectedExamId(updated.id);
    }
  };

  const handleDeleteExam = async (examId: string) => {
    if (uid && !examId.startsWith('demo_')) {
      await deleteExamFromFirestore(examId);
    }
    setExams((prev) => {
      const remaining = prev.filter((e) => e.id !== examId);
      if (remaining.length > 0 && selectedExamId === examId) {
        setSelectedExamId(remaining[0].id);
      }
      return remaining.length > 0 ? remaining : DEMO_EXAMS;
    });
  };

  const handleSaveSubmission = async (sub: GradedSubmission) => {
    if (uid) {
      // Ensure referenced exam exists in Firestore first (referential integrity rule)
      const linkedExam = exams.find((e) => e.id === sub.examId);
      let examIdForCloud = sub.examId;
      if (linkedExam && linkedExam.ownerId !== uid) {
        examIdForCloud = await saveExamToFirestore(uid, { ...linkedExam, ownerId: uid }, false);
      }
      const savedSub: GradedSubmission = {
        ...sub,
        ownerId: uid,
        examId: examIdForCloud,
      };
      await saveSubmissionToFirestore(uid, savedSub);
      setSubmissions((prev) => [savedSub, ...prev.filter((x) => x.id !== savedSub.id)]);
    } else {
      setSubmissions((prev) => [sub, ...prev]);
    }
  };

  const handleDeleteSubmission = async (subId: string) => {
    if (uid && !subId.startsWith('sub_demo_')) {
      await deleteSubmissionFromFirestore(subId);
    }
    setSubmissions((prev) => prev.filter((s) => s.id !== subId));
  };

  const handleShareExamQr = (exam: ExamConfig) => {
    setQrTargetExamId(exam.id);
    setView('qr');
  };

  const navItems: Array<{ id: AppView; label: string; shortLabel: string; icon: React.ReactNode }> = [
    { id: 'scan', label: 'Quét chấm bài', shortLabel: 'Chấm bài', icon: <Camera className="w-5 h-5" aria-hidden="true" /> },
    { id: 'keys', label: 'Đáp án & Đề', shortLabel: 'Đáp án', icon: <ClipboardCheck className="w-5 h-5" aria-hidden="true" /> },
    { id: 'gradebook', label: 'Bảng điểm', shortLabel: 'Bảng điểm', icon: <BarChart3 className="w-5 h-5" aria-hidden="true" /> },
    { id: 'qr', label: 'Trung tâm QR', shortLabel: 'Mã QR', icon: <QrCode className="w-5 h-5" aria-hidden="true" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Strict 1-Row 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('scan')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ChấmNhanh 2025
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links (Desktop) */}
          <nav aria-label="Điều hướng chính" className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#0284C7] text-[#0284C7] font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (Cloud Sync Sign-In / Sign-Out) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleAuthAction}
              className={`h-9 px-3.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                user
                  ? 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {user ? (
                <>
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="max-w-[120px] truncate">{user.displayName || 'Đăng xuất'}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  Đồng bộ Google
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10 space-y-5">
        {authError && (
          <div
            role="alert"
            className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-3 no-print"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="font-semibold underline shrink-0"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Contextual Page Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 no-print">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 text-balance">
              {view === 'scan' && 'Chấm phiếu trắc nghiệm Lớp 10 Đà Nẵng (2k11)'}
              {view === 'keys' && 'Kho đề Lớp 10 Đà Nẵng (Toán · Lý · Hóa) & đáp án'}
              {view === 'gradebook' && 'Bảng điểm Lớp 10 & thống kê phổ điểm'}
              {view === 'qr' && 'Trung tâm mã QR đáp án & phiếu điểm'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {view === 'scan' &&
                'Khớp mẫu phiếu Moon.vn · Chuyên đề Toán 10, Vật lý 10, Hóa học 10 Đà Nẵng (2k11)'}
              {view === 'keys' &&
                'Kho đề chuẩn Lớp 10 Đà Nẵng (2k11), nhập nhanh hoặc quét ảnh đáp án để tô phiếu và chấm tức thì'}
              {view === 'gradebook' &&
                `${user ? 'Đã kết nối đồng bộ đám mây Firebase' : 'Lưu cục bộ trên thiết bị · Bấm Đồng bộ Google để đồng bộ nhiều máy'}`}
              {view === 'qr' &&
                'Chia sẻ nhanh đáp án Toán/Lý/Hóa 10 qua mã QR, quét nhập đề bằng camera và in nhãn QR'}
            </p>
          </div>
        </div>

        {/* Active View */}
        {view === 'scan' && (
          <ScannerWorkspace
            exams={exams}
            selectedExamId={selectedExamId}
            onSelectExamId={setSelectedExamId}
            onSaveSubmission={handleSaveSubmission}
            onOpenResultQr={(sub) => setModalSubmission(sub)}
            ownerId={uid || 'local'}
          />
        )}

        <Suspense
          fallback={
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Đang tải giao diện...
            </div>
          }
        >
          {view === 'keys' && (
            <AnswerKeyManager
              exams={exams}
              selectedExamId={selectedExamId}
              onSelectExamId={setSelectedExamId}
              onSaveExam={handleSaveExam}
              onDeleteExam={handleDeleteExam}
              onShareExamQr={handleShareExamQr}
              onGoScanExam={(examId) => {
                setSelectedExamId(examId);
                setView('scan');
              }}
              ownerId={uid || 'local'}
            />
          )}

          {view === 'gradebook' && (
            <GradebookAnalytics
              exams={exams}
              submissions={submissions}
              onDeleteSubmission={handleDeleteSubmission}
              onOpenResultQr={(sub) => setModalSubmission(sub)}
            />
          )}

          {view === 'qr' && (
            <QrCenter
              exams={exams}
              submissions={submissions}
              initialExamId={qrTargetExamId || selectedExamId}
              onImportExamFromQr={async (newExam) => {
                await handleSaveExam(newExam, false);
              }}
              ownerId={uid || 'local'}
            />
          )}
        </Suspense>
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (56px height; total sticky <= 15% of 844px mobile viewport) */}
      <nav
        aria-label="Điều hướng di động"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center no-print"
      >
        {navItems.map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[#0284C7] font-semibold' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span className="text-[10px] leading-none whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Student Result Slip QR Modal */}
      {modalSubmission && (
        <Suspense fallback={null}>
          <ResultQrModal submission={modalSubmission} onClose={() => setModalSubmission(null)} />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
