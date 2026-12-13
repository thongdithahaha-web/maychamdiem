import type { ExamConfig, ExamPresetId, GradedSubmission } from '../types/omr';

export interface DecodedExamQr {
  kind: 'exam-key';
  exam: Omit<ExamConfig, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
  checksum: string;
}

export interface DecodedResultQr {
  kind: 'student-result';
  studentId: string;
  studentName: string;
  examCode: string;
  examTitle: string;
  totalScore: number;
  maxScore: number;
  part1Score: number;
  part2Score: number;
  part3Score: number;
  gradedAt: string;
  checksum: string;
}

export type DecodedQrPayload = DecodedExamQr | DecodedResultQr;

function computeChecksum(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeExamKeyQr(exam: ExamConfig): string {
  const compact = {
    t: exam.title.slice(0, 80),
    s: exam.subject.slice(0, 40),
    c: exam.examCode.slice(0, 12),
    p: exam.preset,
    n: [exam.part1Count, exam.part2Count, exam.part3Count],
    w: [exam.part1PointEach, exam.part2MaxPerQ, exam.part3PointEach],
    k1: exam.part1Key.slice(0, exam.part1Count).map((v) => v || '-').join(''),
    k2: exam.part2Key.slice(0, exam.part2Count).join('.'),
    k3: exam.part3Key.slice(0, exam.part3Count).join('|'),
  };
  const json = JSON.stringify(compact);
  const encoded = toBase64Url(json);
  const sum = computeChecksum(encoded);
  return `CN25:KEY:${sum}:${encoded}`;
}

export function encodeResultSlipQr(sub: GradedSubmission): string {
  const compact = {
    id: sub.studentId,
    nm: sub.studentName.slice(0, 50),
    ec: sub.examCode,
    et: sub.examTitle.slice(0, 60),
    sc: [sub.totalScore, sub.maxScore, sub.part1Score, sub.part2Score, sub.part3Score],
    at: sub.createdAt,
  };
  const json = JSON.stringify(compact);
  const encoded = toBase64Url(json);
  const sum = computeChecksum(encoded);
  return `CN25:RES:${sum}:${encoded}`;
}

export function decodeChamNhanhQr(raw: string): DecodedQrPayload | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed.startsWith('CN25:')) return null;
  const parts = trimmed.split(':');
  if (parts.length !== 4) return null;

  const [, kind, checksum, payload] = parts;
  if (computeChecksum(payload) !== checksum) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(payload));
    if (kind === 'KEY') {
      const part1Count = Math.max(0, Math.min(40, Number(parsed.n?.[0] ?? 12)));
      const part2Count = Math.max(0, Math.min(8, Number(parsed.n?.[1] ?? 4)));
      const part3Count = Math.max(0, Math.min(6, Number(parsed.n?.[2] ?? 6)));

      const k1Str = String(parsed.k1 ?? '');
      const part1Key = Array.from({ length: 40 }, (_, i) => {
        const ch = k1Str[i] ?? '';
        return ['A', 'B', 'C', 'D'].includes(ch) ? ch : '';
      });
      const k2Arr = String(parsed.k2 ?? '').split('.');
      const part2Key = Array.from({ length: 8 }, (_, i) => k2Arr[i] || '----');
      const k3Arr = String(parsed.k3 ?? '').split('|');
      const part3Key = Array.from({ length: 6 }, (_, i) => k3Arr[i] || '');

      return {
        kind: 'exam-key',
        checksum,
        exam: {
          title: String(parsed.t || 'Đề nhập từ QR'),
          subject: String(parsed.s || 'Tổng hợp'),
          examCode: String(parsed.c || '0101'),
          preset: (parsed.p || 'custom') as ExamPresetId,
          part1Count,
          part2Count,
          part3Count,
          part1PointEach: Number(parsed.w?.[0] ?? 0.25),
          part2MaxPerQ: Number(parsed.w?.[1] ?? 1.0),
          part3PointEach: Number(parsed.w?.[2] ?? 0.5),
          part1Key,
          part2Key,
          part3Key,
        },
      };
    }

    if (kind === 'RES') {
      return {
        kind: 'student-result',
        checksum,
        studentId: String(parsed.id || ''),
        studentName: String(parsed.nm || ''),
        examCode: String(parsed.ec || ''),
        examTitle: String(parsed.et || ''),
        totalScore: Number(parsed.sc?.[0] ?? 0),
        maxScore: Number(parsed.sc?.[1] ?? 10),
        part1Score: Number(parsed.sc?.[2] ?? 0),
        part2Score: Number(parsed.sc?.[3] ?? 0),
        part3Score: Number(parsed.sc?.[4] ?? 0),
        gradedAt: String(parsed.at || ''),
      };
    }
    return null;
  } catch {
    return null;
  }
}
