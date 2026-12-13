/**
 * Pure server-side helpers for parsing Gemini JSON responses and classifying API errors.
 */

export interface ClassifiedApiError {
  status: number;
  code: 'RESOURCE_EXHAUSTED' | 'SERVICE_UNAVAILABLE' | 'AUTH_ERROR' | 'UPSTREAM_ERROR';
  userMessage: string;
}

/**
 * Extracts a JSON object from raw model output that may include markdown code fences
 * or conversational text around a JSON payload.
 */
export function extractJsonObject<T = Record<string, unknown>>(rawText: string): T | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  // 1. Direct JSON parse
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') return parsed as T;
  } catch {
    // Continue to fenced extraction
  }

  // 2. Markdown ```json ... ``` or ``` ... ``` block
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === 'object') return parsed as T;
    } catch {
      // Continue to brace extraction
    }
  }

  // 3. Outermost { ... } slice
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === 'object') return parsed as T;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Checks whether an error from @google/genai indicates a 429 quota / rate limit error.
 */
export function isRateLimitError(error: unknown): boolean {
  const status = (error as { status?: number; code?: number })?.status ??
    (error as { status?: number; code?: number })?.code;
  if (status === 429) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('"code":429') ||
    msg.includes('429') ||
    /exceeded your current quota/i.test(msg)
  );
}

/**
 * Checks whether an error indicates a transient 503 UNAVAILABLE / high-demand error.
 */
export function isUnavailableError(error: unknown): boolean {
  const status = (error as { status?: number; code?: number })?.status ??
    (error as { status?: number; code?: number })?.code;
  if (status === 503) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('UNAVAILABLE') ||
    msg.includes('"code":503') ||
    /high demand|overloaded|try again later/i.test(msg)
  );
}

/**
 * Checks whether an error should trigger model fallback / retry (429 or 503).
 */
export function isRetryableGeminiError(error: unknown): boolean {
  return isRateLimitError(error) || isUnavailableError(error);
}

/**
 * Checks whether an error indicates an invalid/missing API key or permission failure.
 */
export function isAuthApiError(error: unknown): boolean {
  const status = (error as { status?: number; code?: number })?.status ??
    (error as { status?: number; code?: number })?.code;
  if (status === 401 || status === 403) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('GEMINI_API_KEY')
  );
}

/**
 * Maps upstream Gemini API errors to clean HTTP status codes and plain-Vietnamese messages.
 */
export function classifyGeminiError(error: unknown, featureLabel: string): ClassifiedApiError {
  if (isRateLimitError(error)) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      userMessage:
        `Hạn mức gọi AI cho "${featureLabel}" tạm thời đã hết (lỗi 429 - RESOURCE_EXHAUSTED). ` +
        `Bạn có thể đợi khoảng 1 phút rồi thử lại, hoặc vào Settings > Secrets để chọn API key có bật thanh toán (paid tier) nhằm tăng hạn mức. ` +
        `Trong lúc đó, 3 bộ đề Lớp 10 Đà Nẵng cài sẵn, nhập nhanh đáp án và máy chấm OMR Siêu Tốc vẫn hoạt động bình thường không tốn quota AI.`,
    };
  }

  if (isUnavailableError(error)) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      userMessage:
        `Hệ thống AI cho "${featureLabel}" đang tạm quá tải (503). Vui lòng thử bấm lại sau vài giây, hoặc mở ngay 3 bộ đề Lớp 10 Đà Nẵng cài sẵn ở bên dưới.`,
    };
  }

  if (isAuthApiError(error)) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      userMessage:
        `Không thể xác thực API key cho "${featureLabel}". Vui lòng kiểm tra lại GEMINI_API_KEY trong mục Settings > Secrets.`,
    };
  }

  const rawMsg = error instanceof Error ? error.message : 'Lỗi không xác định.';
  const shortMsg = rawMsg.length > 200 ? `${rawMsg.slice(0, 200)}…` : rawMsg;
  return {
    status: 500,
    code: 'UPSTREAM_ERROR',
    userMessage: `Không thể thực hiện "${featureLabel}": ${shortMsg}`,
  };
}
