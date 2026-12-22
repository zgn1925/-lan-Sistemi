export async function parseApiJson<T>(
  res: Response,
  fallbackError = 'Sunucu yanıtı işlenemedi.'
): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    return {} as T;
  }

  const looksLikeHtml =
    trimmed.startsWith('<') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().includes('<html');

  if (looksLikeHtml) {
    if (res.status === 504 || trimmed.includes('504')) {
      throw new Error(
        'Sunucu taraması zaman aşımına uğradı (504). Lütfen birkaç saniye sonra tekrar deneyin.'
      );
    }
    throw new Error(
      `Sunucu geçici olarak yanıt veremedi (HTTP ${res.status || 502}). Birkaç saniye sonra tekrar deneyin.`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`${fallbackError} (Geçersiz sunucu yanıtı)`);
  }

  if (!res.ok) {
    const errObj = parsed as { error?: string; message?: string };
    throw new Error(
      errObj.error || errObj.message || `${fallbackError} (HTTP ${res.status})`
    );
  }

  return parsed as T;
}

export async function fetchApiJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallbackError = 'Sunucu isteği tamamlanamadı.'
): Promise<T> {
  let res = await fetch(input, init);
  const contentType = res.headers.get('content-type') || '';

  // Retry once automatically if gateway/restart briefly returned an HTML 502/503 page
  if ((res.status === 502 || res.status === 503) && contentType.includes('text/html')) {
    await new Promise((r) => setTimeout(r, 900));
    res = await fetch(input, init);
  }

  return parseApiJson<T>(res, fallbackError);
}
