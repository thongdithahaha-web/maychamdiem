import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';
import {
  classifyGeminiError,
  extractJsonObject,
  isRetryableGeminiError,
} from '../src/utils/serverHelpers.ts';

export interface ApiRequest {
  method?: string;
  body?: unknown;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): unknown;
}

const MAX_IMAGE_DATA_URL_CHARS = 12_000_000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY chưa được cấu hình trên máy chủ.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`UNAVAILABLE: ${label} timed out after ${ms}ms`)),
      ms
    );
    promise.then(
      (val) => {
        if (timer) clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function generateWithFallback(
  ai: GoogleGenAI,
  buildRequest: (model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite') => GenerateContentParameters,
  primaryTimeoutMs = 15000
): Promise<GenerateContentResponse> {
  try {
    return await withTimeout(
      ai.models.generateContent(buildRequest('gemini-4-hydrogen')),
      primaryTimeoutMs,
      'gemini-4-hydrogen'
    );
  } catch (primaryError) {
    if (!isRetryableGeminiError(primaryError)) {
      throw primaryError;
    }
    await sleep(400);
    return await withTimeout(
      ai.models.generateContent(buildRequest('gemini-3.5-flash-lite')),
      20000,
      'gemini-3.5-flash-lite'
    );
  }
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function readJsonBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

/**
 * POST /api/omr/grade
 * Reads a Vietnamese 2025 THPTQG bubble sheet photo (Moon.vn format) via Gemini Vision.
 */
export async function handleOmrGrade(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ error: 'Chỉ hỗ trợ phương thức POST.' });
    return;
  }

  try {
    const body = readJsonBody(req.body);
    const { imageDataUrl, part1Count = 12, part2Count = 4, part3Count = 6 } = body;
    if (typeof imageDataUrl !== 'string' || !imageDataUrl) {
      res.status(400).json({ error: 'Thiếu dữ liệu hình ảnh phiếu trắc nghiệm.' });
      return;
    }
    if (imageDataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
      res.status(413).json({ error: 'Ảnh quá lớn. Vui lòng chụp lại hoặc chọn ảnh nhẹ hơn.' });
      return;
    }

    const parsed = parseDataUrl(imageDataUrl);
    if (!parsed) {
      res.status(400).json({ error: 'Định dạng ảnh không hợp lệ (cần base64 data URL).' });
      return;
    }

    const ai = getGeminiClient();
    const p1 = Math.max(0, Math.min(40, Number(part1Count) || 12));
    const p2 = Math.max(0, Math.min(8, Number(part2Count) || 4));
    const p3 = Math.max(0, Math.min(6, Number(part3Count) || 6));

    const prompt = `Bạn là hệ thống máy chấm phiếu trả lời trắc nghiệm chuẩn THPT Quốc gia Việt Nam 2025 (mẫu Moon.vn / Bộ GD&ĐT).
Hãy quan sát thật kỹ các ô tròn được TÔ ĐEN (bút chì / bút mực đậm) trên ảnh phiếu trả lời trắc nghiệm này và trích xuất chính xác:
1. "studentId": Số báo danh (mục 7, tối đa 8 chữ số từ 0-9 đọc theo từng cột từ trái sang phải). Nếu chưa tô, trả về chuỗi rỗng "".
2. "examCode": Mã đề thi (mục 8, tối đa 4 chữ số từ 0-9 đọc theo từng cột từ trái sang phải). Nếu chưa tô, trả về "".
3. "part1": Mảng gồm ĐÚNG ${p1} phần tử ứng với Câu 1 đến Câu ${p1} ở PHẦN I. Mỗi phần tử là "A", "B", "C", "D", "" (nếu bỏ trống), hoặc "MULTI" (nếu tô >= 2 ô).
4. "part2": Mảng gồm ĐÚNG ${p2} phần tử ứng với Câu 1 đến Câu ${p2} ở PHẦN II (Đúng/Sai). Mỗi phần tử là chuỗi ĐÚNG 4 ký tự ứng với ý a, b, c, d: "D" (tô ô Đúng), "S" (tô ô Sai), "-" (bỏ trống), "X" (tô cả hai). Ví dụ: "DSDS".
5. "part3": Mảng gồm ĐÚNG ${p3} phần tử ứng với Câu 1 đến Câu ${p3} ở PHẦN III (Trả lời ngắn). Mỗi câu có 4 cột (hàng dấu "-", hàng dấu ",", và các hàng 0-9). Ghép các ký tự được tô theo thứ tự từ trái sang phải thành chuỗi số (ví dụ "-1,5", "24,8", "1250"). Nếu bỏ trống trả về "".
6. "confidence": Độ tin cậy tổng thể từ 0 đến 100.
7. "warnings": Danh sách cảnh báo ngắn bằng tiếng Việt nếu ảnh bị mờ, nghiêng, phiếu trắng hoặc có câu tô không rõ.

QUAN TRỌNG: Chỉ báo ô đã TÔ ĐEN THỰC SỰ. Nếu phiếu là phiếu trắng chưa tô, hãy trả về chuỗi rỗng "" / "----" và thêm cảnh báo "Phiếu trắng chưa được tô đáp án".`;

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: {
        parts: [
          { inlineData: { mimeType: parsed.mimeType, data: parsed.data } },
          { text: prompt },
        ],
      },
      config: {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            studentId: { type: Type.STRING },
            examCode: { type: Type.STRING },
            part1: { type: Type.ARRAY, items: { type: Type.STRING } },
            part2: { type: Type.ARRAY, items: { type: Type.STRING } },
            part3: { type: Type.ARRAY, items: { type: Type.STRING } },
            confidence: { type: Type.NUMBER },
            warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['studentId', 'examCode', 'part1', 'part2', 'part3', 'confidence', 'warnings'],
        },
      },
    }));

    const json = extractJsonObject<Record<string, unknown>>(response.text ?? '') ?? {};

    const part1Raw = Array.isArray(json.part1) ? json.part1 : [];
    const part2Raw = Array.isArray(json.part2) ? json.part2 : [];
    const part3Raw = Array.isArray(json.part3) ? json.part3 : [];

    const part1Answers = Array.from({ length: 40 }, (_, i) => {
      const val = String(part1Raw[i] ?? '').trim().toUpperCase();
      return ['A', 'B', 'C', 'D', 'MULTI'].includes(val) ? val : '';
    });
    const part2Answers = Array.from({ length: 8 }, (_, i) => {
      const val = String(part2Raw[i] ?? '----')
        .toUpperCase()
        .replace(/Đ/g, 'D')
        .replace(/[^DSX-]/g, '');
      return val.padEnd(4, '-').slice(0, 4);
    });
    const part3Answers = Array.from({ length: 6 }, (_, i) =>
      String(part3Raw[i] ?? '').trim().slice(0, 8)
    );

    res.status(200).json({
      studentId: String(json.studentId ?? '').replace(/[^0-9]/g, '').slice(0, 8),
      examCode: String(json.examCode ?? '').replace(/[^0-9]/g, '').slice(0, 4),
      part1Answers,
      part2Answers,
      part3Answers,
      confidence: Math.max(0, Math.min(100, Number(json.confidence ?? 90))),
      warnings: Array.isArray(json.warnings) ? json.warnings.map(String) : [],
      engine: 'gemini-vision',
    });
  } catch (error) {
    const classified = classifyGeminiError(error, 'chấm bài bằng AI Vision');
    if (classified.status === 429 || classified.status === 503) {
      console.warn(`[/api/omr/grade] upstream ${classified.status}`);
    } else {
      console.error('[/api/omr/grade] error:', classified.userMessage);
    }
    res.status(classified.status).json({ error: classified.userMessage, code: classified.code });
  }
}

/**
 * POST /api/omr/scan-answer-key
 * Reads a photo of a printed answer key table or master filled sheet to auto-fill ExamConfig.
 */
export async function handleScanAnswerKey(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ error: 'Chỉ hỗ trợ phương thức POST.' });
    return;
  }

  try {
    const body = readJsonBody(req.body);
    const { imageDataUrl } = body;
    if (typeof imageDataUrl !== 'string' || !imageDataUrl) {
      res.status(400).json({ error: 'Thiếu ảnh bảng đáp án.' });
      return;
    }
    if (imageDataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
      res.status(413).json({ error: 'Ảnh bảng đáp án quá lớn. Vui lòng chọn ảnh nhẹ hơn.' });
      return;
    }
    const parsed = parseDataUrl(imageDataUrl);
    if (!parsed) {
      res.status(400).json({ error: 'Định dạng ảnh không hợp lệ.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `Trích xuất bảng đáp án chuẩn THPT Quốc gia 2025 từ ảnh này (có thể là bảng đáp án in chữ hoặc phiếu đáp án mẫu đã tô).
Trả về JSON gồm:
- examCode: mã đề (chuỗi 3-4 chữ số nếu có, mặc định "1001")
- part1Key: mảng đáp án Phần I ("A"|"B"|"C"|"D"), theo đúng số câu tìm thấy
- part2Key: mảng đáp án Phần II Đúng/Sai, mỗi câu 4 ký tự gồm "D" (Đúng) và "S" (Sai), ví dụ ["DSDS", "SDDS"]
- part3Key: mảng đáp án Phần III Trả lời ngắn dạng số, ví dụ ["-1,5", "24,8"]`;

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: {
        parts: [
          { inlineData: { mimeType: parsed.mimeType, data: parsed.data } },
          { text: prompt },
        ],
      },
      config: {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            examCode: { type: Type.STRING },
            part1Key: { type: Type.ARRAY, items: { type: Type.STRING } },
            part2Key: { type: Type.ARRAY, items: { type: Type.STRING } },
            part3Key: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['examCode', 'part1Key', 'part2Key', 'part3Key'],
        },
      },
    }));

    const json = extractJsonObject<Record<string, unknown>>(response.text ?? '') ?? {};
    res.status(200).json({
      examCode: String(json.examCode ?? '1001').replace(/[^0-9A-Za-z]/g, '').slice(0, 8) || '1001',
      part1Key: Array.isArray(json.part1Key)
        ? json.part1Key.slice(0, 40).map((v: unknown) => {
            const c = String(v ?? '').trim().toUpperCase();
            return ['A', 'B', 'C', 'D'].includes(c) ? c : '';
          })
        : [],
      part2Key: Array.isArray(json.part2Key)
        ? json.part2Key.slice(0, 8).map((v: unknown) =>
            String(v ?? '----')
              .toUpperCase()
              .replace(/Đ/g, 'D')
              .replace(/[^DS-]/g, '')
              .padEnd(4, '-')
              .slice(0, 4)
          )
        : [],
      part3Key: Array.isArray(json.part3Key)
        ? json.part3Key.slice(0, 6).map((v: unknown) => String(v ?? '').trim().slice(0, 8))
        : [],
    });
  } catch (error) {
    const classified = classifyGeminiError(error, 'quét ảnh bảng đáp án');
    if (classified.status === 429 || classified.status === 503) {
      console.warn(`[/api/omr/scan-answer-key] upstream ${classified.status}`);
    } else {
      console.error('[/api/omr/scan-answer-key] error:', classified.userMessage);
    }
    res.status(classified.status).json({ error: classified.userMessage, code: classified.code });
  }
}
