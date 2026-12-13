import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ExamConfig, GradedSubmission } from '../types/omr';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function timestampToIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts) {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

export function sanitizeExamCode(raw: string): string {
  const cleaned = raw.replace(/[^0-9A-Za-z_-]/g, '').slice(0, 12);
  return cleaned || '0101';
}

export function subscribeUserExams(
  uid: string,
  onData: (exams: ExamConfig[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'exams';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ExamConfig[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? ''),
          subject: String(data.subject ?? ''),
          examCode: String(data.examCode ?? '0101'),
          preset: data.preset ?? 'custom',
          part1Count: Number(data.part1Count ?? 12),
          part2Count: Number(data.part2Count ?? 4),
          part3Count: Number(data.part3Count ?? 6),
          part1PointEach: Number(data.part1PointEach ?? 0.25),
          part2MaxPerQ: Number(data.part2MaxPerQ ?? 1),
          part3PointEach: Number(data.part3PointEach ?? 0.5),
          part1Key: Array.isArray(data.part1Key) ? data.part1Key.map(String) : [],
          part2Key: Array.isArray(data.part2Key) ? data.part2Key.map(String) : [],
          part3Key: Array.isArray(data.part3Key) ? data.part3Key.map(String) : [],
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeUserSubmissions(
  uid: string,
  onData: (subs: GradedSubmission[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'submissions';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: GradedSubmission[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          examId: String(data.examId ?? ''),
          examTitle: String(data.examTitle ?? ''),
          examCode: String(data.examCode ?? ''),
          studentId: String(data.studentId ?? ''),
          studentName: String(data.studentName ?? ''),
          engine: data.engine ?? 'local-omr',
          totalScore: Number(data.totalScore ?? 0),
          maxScore: Number(data.maxScore ?? 10),
          part1Score: Number(data.part1Score ?? 0),
          part2Score: Number(data.part2Score ?? 0),
          part3Score: Number(data.part3Score ?? 0),
          part1Answers: Array.isArray(data.part1Answers) ? data.part1Answers.map(String) : [],
          part2Answers: Array.isArray(data.part2Answers) ? data.part2Answers.map(String) : [],
          part3Answers: Array.isArray(data.part3Answers) ? data.part3Answers.map(String) : [],
          confidence: Number(data.confidence ?? 90),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveExamToFirestore(
  uid: string,
  exam: ExamConfig,
  isExisting: boolean
): Promise<string> {
  const examId = sanitizeId(exam.id);
  const path = `exams/${examId}`;
  const payload = {
    title: exam.title.trim().slice(0, 160) || 'Đề trắc nghiệm mới',
    subject: exam.subject.trim().slice(0, 64) || 'Tổng hợp',
    examCode: sanitizeExamCode(exam.examCode),
    preset: exam.preset,
    part1Count: Math.max(0, Math.min(40, Math.floor(exam.part1Count))),
    part2Count: Math.max(0, Math.min(8, Math.floor(exam.part2Count))),
    part3Count: Math.max(0, Math.min(6, Math.floor(exam.part3Count))),
    part1PointEach: Number(exam.part1PointEach),
    part2MaxPerQ: Number(exam.part2MaxPerQ),
    part3PointEach: Number(exam.part3PointEach),
    part1Key: exam.part1Key.slice(0, 40).map((v) => String(v).slice(0, 5)),
    part2Key: exam.part2Key.slice(0, 8).map((v) => String(v).slice(0, 4)),
    part3Key: exam.part3Key.slice(0, 6).map((v) => String(v).slice(0, 8)),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isExisting) {
      await updateDoc(doc(db, 'exams', examId), payload);
    } else {
      await setDoc(doc(db, 'exams', examId), {
        ...payload,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return examId;
  } catch (error) {
    handleFirestoreError(error, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteExamFromFirestore(examId: string): Promise<void> {
  const safeId = sanitizeId(examId);
  const path = `exams/${safeId}`;
  try {
    await deleteDoc(doc(db, 'exams', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSubmissionToFirestore(
  uid: string,
  sub: GradedSubmission
): Promise<string> {
  const subId = sanitizeId(sub.id);
  const path = `submissions/${subId}`;
  try {
    await setDoc(doc(db, 'submissions', subId), {
      ownerId: uid,
      examId: sanitizeId(sub.examId),
      examTitle: sub.examTitle.trim().slice(0, 160) || 'Bài thi',
      examCode: sub.examCode.trim().slice(0, 12),
      studentId: sub.studentId.trim().slice(0, 16),
      studentName: sub.studentName.trim().slice(0, 100),
      engine: sub.engine,
      totalScore: Number(sub.totalScore),
      maxScore: Number(sub.maxScore),
      part1Score: Number(sub.part1Score),
      part2Score: Number(sub.part2Score),
      part3Score: Number(sub.part3Score),
      part1Answers: sub.part1Answers.slice(0, 40).map((v) => String(v).slice(0, 5)),
      part2Answers: sub.part2Answers.slice(0, 8).map((v) => String(v).slice(0, 4)),
      part3Answers: sub.part3Answers.slice(0, 6).map((v) => String(v).slice(0, 8)),
      confidence: Math.max(0, Math.min(100, Number(sub.confidence))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return subId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSubmissionFromFirestore(subId: string): Promise<void> {
  const safeId = sanitizeId(subId);
  const path = `submissions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'submissions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
