import type { ExamConfig, GradedSubmission } from '../types/omr';
import { gradeSheet } from './scoring';

function padArray(arr: string[], len: number, fill = ''): string[] {
  return Array.from({ length: len }, (_, i) => arr[i] ?? fill);
}

/**
 * Bộ đề chuẩn cấu trúc mới nhất cho học sinh Lớp 10 (2k11) tại Đà Nẵng: Toán 10, Vật lý 10, Hóa học 10.
 * Dựa trên cấu trúc đề kiểm tra định kỳ các trường THPT Phan Châu Trinh, Nguyễn Trãi, Trần Phú — Đà Nẵng.
 */
export const DEMO_EXAMS: ExamConfig[] = [
  {
    id: 'dn_toan10_pct_1001',
    ownerId: 'local',
    title: 'Toán 10 Cuối HK1 — THPT Phan Châu Trinh (Đà Nẵng · 2k11)',
    subject: 'Toán 10',
    school: 'THPT Phan Châu Trinh, Đà Nẵng',
    term: 'Cuối HK1 · 2026–2027',
    examCode: '1001',
    preset: 'toan10_dn',
    part1Count: 12,
    part2Count: 4,
    part3Count: 6,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
    part1Key: padArray(['A', 'C', 'B', 'D', 'A', 'B', 'C', 'D', 'B', 'A', 'D', 'C'], 40),
    part2Key: padArray(['DSDS', 'SDDS', 'DDSS', 'SSDD'], 8, '----'),
    part3Key: padArray(['-1,5', '24,8', '12', '0,75', '18', '5,5'], 6, ''),
    questions: [
      {
        part: 1,
        number: 1,
        prompt: 'Cho tập hợp A = {x ∈ ℝ | -2 < x ≤ 5}. Khẳng định nào sau đây đúng?',
        options: ['A. A = (-2; 5]', 'B. A = [-2; 5)', 'C. A = (-2; 5)', 'D. A = [-2; 5]'],
        answerSummary: 'A',
      },
      {
        part: 1,
        number: 2,
        prompt: 'Cặp số (1; -1) là nghiệm của bất phương trình bậc nhất hai ẩn nào dưới đây?',
        options: ['A. x + y > 2', 'B. 2x - y < 1', 'C. x - 2y > 2', 'D. 3x + y ≤ 0'],
        answerSummary: 'C (1 - 2(-1) = 3 > 2)',
      },
      {
        part: 1,
        number: 3,
        prompt: 'Cho tam giác ABC có AB = 4, AC = 6, góc A = 60°. Độ dài cạnh BC bằng:',
        options: ['A. 2√13', 'B. 2√7', 'C. 4√3', 'D. 28'],
        answerSummary: 'B (BC² = 16 + 36 - 2·4·6·0,5 = 28 ⇒ BC = 2√7)',
      },
      {
        part: 1,
        number: 4,
        prompt: 'Trong mặt phẳng tọa độ Oxy, cho vectơ u = (3; -4). Độ dài của vectơ u là:',
        options: ['A. 7', 'B. 1', 'C. 25', 'D. 5'],
        answerSummary: 'D (|u| = √(3² + (-4)²) = 5)',
      },
      {
        part: 2,
        number: 1,
        prompt: 'Cho tam giác ABC với A(1; 2), B(4; 2), C(1; 6). Xét tính Đúng/Sai của các mệnh đề: a) AB = 3; b) AC = 5; c) Tam giác ABC vuông tại A; d) Diện tích S = 12.',
        answerSummary: 'a) Đ · b) S (AC=4) · c) Đ · d) S (S=6) → DSDS',
      },
      {
        part: 2,
        number: 2,
        prompt: 'Mẫu số liệu điểm kiểm tra Toán của tổ 1: 6, 7, 7, 8, 8, 9, 10. Xét các ý: a) Khoảng biến thiên R = 5; b) Trung vị Me = 8; c) Tứ phân vị Q1 = 7; d) Mốt là 9.',
        answerSummary: 'a) S (R=4) · b) Đ · c) Đ · d) S → SDDS',
      },
      {
        part: 3,
        number: 1,
        prompt: 'Tìm giá trị tham số m để hai vectơ a = (2; m) và b = (3; 4) vuông góc với nhau.',
        answerSummary: '-1,5 (2·3 + 4m = 0 ⇒ m = -1,5)',
      },
      {
        part: 3,
        number: 2,
        prompt: 'Từ hai điểm A, B cách nhau 20m dọc bờ sông Hàn (Đà Nẵng), đo góc đến ngọn tháp bên kia bờ được góc A = 60°, B = 45°. Tính khoảng cách từ tháp đến bờ AB (làm tròn 1 chữ số thập phân).',
        answerSummary: '24,8',
      },
    ],
    sources: [
      { title: 'ToanMath — Bộ đề Toán 10 THPT Đà Nẵng', uri: 'https://toanmath.com' },
      { title: 'VietJack — Đề thi HK1 Toán 10 THPT Phan Châu Trinh Đà Nẵng', uri: 'https://vietjack.com' },
    ],
    createdAt: '2026-12-10T08:00:00.000Z',
    updatedAt: '2026-12-10T08:00:00.000Z',
  },
  {
    id: 'dn_ly10_nt_1021',
    ownerId: 'local',
    title: 'Vật lý 10 Cuối HK1 — THPT Nguyễn Trãi (Đà Nẵng · 2k11)',
    subject: 'Vật lý 10',
    school: 'THPT Nguyễn Trãi, Đà Nẵng',
    term: 'Cuối HK1 · 2026–2027',
    examCode: '1021',
    preset: 'ly10_dn',
    part1Count: 12,
    part2Count: 2,
    part3Count: 4,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
    part1Key: padArray(['C', 'A', 'A', 'D', 'B', 'C', 'A', 'D', 'B', 'C', 'D', 'B'], 40),
    part2Key: padArray(['DSDS', 'DDSD'], 8, '----'),
    part3Key: padArray(['2', '31,6', '4,5', '12,5'], 6, ''),
    questions: [
      {
        part: 1,
        number: 1,
        prompt: 'Cách đúng để đảm bảo an toàn khi sử dụng thiết bị điện trong phòng thí nghiệm Vật lí là:',
        options: [
          'A. Dùng tay ướt rút phích cắm',
          'B. Cắm chung mọi thiết bị công suất lớn vào một ổ',
          'C. Chỉ cắm phích vào ổ cắm khi hiệu điện thế phù hợp',
          'D. Bỏ qua dây nối đất',
        ],
        answerSummary: 'C',
      },
      {
        part: 1,
        number: 2,
        prompt: 'Một vật được coi là chất điểm khi:',
        options: [
          'A. Kích thước của vật rất nhỏ so với phạm vi chuyển động của nó',
          'B. Vật có khối lượng rất nhỏ',
          'C. Vật chuyển động với tốc độ rất lớn',
          'D. Vật đứng yên',
        ],
        answerSummary: 'A',
      },
      {
        part: 1,
        number: 3,
        prompt: 'Trong chuyển động thẳng đều, đại lượng nào sau đây không thay đổi theo thời gian?',
        options: ['A. Vận tốc', 'B. Quãng đường', 'C. Tọa độ', 'D. Độ dịch chuyển'],
        answerSummary: 'A',
      },
      {
        part: 2,
        number: 1,
        prompt: 'Từ độ cao 49 m, ném ngang hòn đá với v0 = 10 m/s (g = 9,8 m/s²). a) Quỹ đạo là một nhánh parabol; b) Thời gian rơi là 5 s; c) Tầm bay xa khoảng 31,6 m; d) Tốc độ chạm đất là 30 m/s.',
        answerSummary: 'a) Đ · b) S (t≈3,16s) · c) Đ · d) S (v≈32,5m/s) → DSDS',
      },
      {
        part: 3,
        number: 1,
        prompt: 'Một vật bắt đầu chuyển động nhanh dần đều từ trạng thái đứng yên, đi được quãng đường 100 m trong 10 s. Tính gia tốc của vật (m/s²).',
        answerSummary: '2 (s = ½at² ⇒ a = 2 m/s²)',
      },
      {
        part: 3,
        number: 2,
        prompt: 'Tính tầm bay xa L (m) của vật ném ngang ở độ cao 49 m với v0 = 10 m/s, g = 9,8 m/s² (làm tròn 1 chữ số thập phân).',
        answerSummary: '31,6',
      },
    ],
    sources: [
      { title: 'VietJack — Đề thi HK1 Vật lí 10 THPT Nguyễn Trãi Đà Nẵng', uri: 'https://vietjack.com' },
      { title: 'VnDeThi — Bộ đề Vật lý 10 Đà Nẵng 2025–2026', uri: 'https://vndethi.com' },
    ],
    createdAt: '2026-12-11T09:00:00.000Z',
    updatedAt: '2026-12-11T09:00:00.000Z',
  },
  {
    id: 'dn_hoa10_tp_1031',
    ownerId: 'local',
    title: 'Hóa học 10 Cuối HK1 — THPT Trần Phú (Đà Nẵng · 2k11)',
    subject: 'Hóa học 10',
    school: 'THPT Trần Phú, Đà Nẵng',
    term: 'Cuối HK1 · 2026–2027',
    examCode: '1031',
    preset: 'hoa10_dn',
    part1Count: 12,
    part2Count: 2,
    part3Count: 4,
    part1PointEach: 0.25,
    part2MaxPerQ: 1.0,
    part3PointEach: 0.5,
    part1Key: padArray(['D', 'A', 'B', 'C', 'A', 'D', 'B', 'C', 'A', 'B', 'D', 'C'], 40),
    part2Key: padArray(['DDSD', 'DSDD'], 8, '----'),
    part3Key: padArray(['35,5', '17', '3', '24'], 6, ''),
    questions: [
      {
        part: 1,
        number: 1,
        prompt: 'Thành phần cấu tạo của hầu hết các nguyên tử gồm các hạt cơ bản là:',
        options: [
          'A. Proton và neutron',
          'B. Neutron và electron',
          'C. Proton và electron',
          'D. Proton, neutron và electron',
        ],
        answerSummary: 'D',
      },
      {
        part: 1,
        number: 2,
        prompt: 'Ký hiệu nguyên tử biểu thị đầy đủ số khối A và số hiệu nguyên tử Z của nguyên tố X là:',
        options: ['A. ᴬ_Z X', 'B. ᶻ_A X', 'C. ᴬ X', 'D. ᶻ X'],
        answerSummary: 'A',
      },
      {
        part: 1,
        number: 3,
        prompt: 'Cấu hình electron của nguyên tử nguyên tố Sodium (Na, Z = 11) là:',
        options: ['A. 1s²2s²2p⁶', 'B. 1s²2s²2p⁶3s¹', 'C. 1s²2s²2p⁶3s²', 'D. 1s²2s²2p⁵3s²'],
        answerSummary: 'B',
      },
      {
        part: 2,
        number: 1,
        prompt: 'Nguyên tố Chlorine (Cl) có Z = 17. a) Cl thuộc chu kì 3; b) Cl thuộc nhóm VIIA; c) Công thức oxide cao nhất là ClO₂; d) Cl là phi kim mạnh.',
        answerSummary: 'a) Đ · b) Đ · c) S (Cl₂O₇) · d) Đ → DDSD',
      },
      {
        part: 3,
        number: 1,
        prompt: 'Trong tự nhiên, Chlorine có 2 đồng vị ³⁵Cl (75%) và ³⁷Cl (25%). Tính nguyên tử khối trung bình của Cl.',
        answerSummary: '35,5',
      },
      {
        part: 3,
        number: 2,
        prompt: 'Tổng số hạt proton, neutron, electron trong nguyên tử X là 52, số hạt mang điện nhiều hơn không mang điện là 16. Tìm số hiệu nguyên tử Z của X.',
        answerSummary: '17',
      },
    ],
    sources: [
      { title: 'THPT Trần Phú Đà Nẵng — Ngân hàng đề Hóa học 10', uri: 'https://tranphudn.edu.vn' },
      { title: 'VietJack — Đề kiểm tra HK1 Hóa học 10 Đà Nẵng', uri: 'https://vietjack.com' },
    ],
    createdAt: '2026-12-11T10:15:00.000Z',
    updatedAt: '2026-12-11T10:15:00.000Z',
  },
];

function makeDemoSub(
  id: string,
  exam: ExamConfig,
  studentId: string,
  studentName: string,
  engine: 'local-omr' | 'gemini-vision',
  part1Answers: string[],
  part2Answers: string[],
  part3Answers: string[],
  confidence: number,
  createdAt: string
): GradedSubmission {
  const p1 = padArray(part1Answers, 40, '');
  const p2 = padArray(part2Answers, 8, '----');
  const p3 = padArray(part3Answers, 6, '');
  const result = gradeSheet(exam, { part1Answers: p1, part2Answers: p2, part3Answers: p3 });
  return {
    id,
    ownerId: 'local',
    examId: exam.id,
    examTitle: exam.title,
    examCode: exam.examCode,
    studentId,
    studentName,
    engine,
    totalScore: result.totalScore,
    maxScore: result.maxScore,
    part1Score: result.part1Score,
    part2Score: result.part2Score,
    part3Score: result.part3Score,
    part1Answers: p1,
    part2Answers: p2,
    part3Answers: p3,
    confidence,
    createdAt,
    updatedAt: createdAt,
  };
}

export const DEMO_SUBMISSIONS: GradedSubmission[] = [
  makeDemoSub(
    'sub_dn_1',
    DEMO_EXAMS[0],
    '10110001',
    'Nguyễn Gia Bảo (10/1)',
    'gemini-vision',
    ['A', 'C', 'B', 'D', 'A', 'B', 'C', 'D', 'B', 'A', 'D', 'C'],
    ['DSDS', 'SDDS', 'DDSS', 'SSDS'],
    ['-1,5', '24,8', '12', '0,75', '18', '5,5'],
    98,
    '2026-12-12T07:45:00.000Z'
  ),
  makeDemoSub(
    'sub_dn_2',
    DEMO_EXAMS[0],
    '10110002',
    'Lê Kim Lâm (10/2)',
    'local-omr',
    ['A', 'C', 'B', 'A', 'A', 'B', 'C', 'D', 'B', 'A', 'D', 'C'],
    ['DSDS', 'SDDS', 'DDSD', 'SSDD'],
    ['-1,5', '24,8', '12', '0,75', '18', '5,5'],
    96,
    '2026-12-12T07:52:00.000Z'
  ),
  makeDemoSub(
    'sub_dn_3',
    DEMO_EXAMS[1],
    '10110003',
    'Trần Khánh Linh (10/3)',
    'local-omr',
    ['C', 'A', 'A', 'D', 'B', 'C', 'A', 'C', 'B', 'C', 'D', 'B'],
    ['DSDS', 'DDSD'],
    ['2', '31,6', '4,5', '12'],
    95,
    '2026-12-12T08:05:00.000Z'
  ),
  makeDemoSub(
    'sub_dn_4',
    DEMO_EXAMS[2],
    '10110004',
    'Phạm Minh Khôi (10/4)',
    'gemini-vision',
    ['D', 'A', 'B', 'C', 'A', 'D', 'B', 'A', 'A', 'B', 'D', 'C'],
    ['DDSD', 'DSDS'],
    ['35,5', '17', '3', '24'],
    97,
    '2026-12-12T08:12:00.000Z'
  ),
];

/**
 * Sample student answers painted onto the Moon.vn demo sheet when clicking "Chấm thử phiếu mẫu đã tô"
 */
export const DEMO_SCAN_SAMPLE = {
  studentId: '10110207',
  examCode: '1001',
  part1Answers: padArray(['A', 'C', 'B', 'D', 'A', 'B', 'A', 'D', 'B', 'A', 'D', 'C'], 40),
  part2Answers: padArray(['DSDS', 'SDDS', 'DDSD', 'SSDD'], 8, '----'),
  part3Answers: padArray(['-1,5', '24,8', '12', '0,75', '18', '5,5'], 6, ''),
};
