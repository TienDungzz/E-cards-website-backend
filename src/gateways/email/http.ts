export type EmailFetcher = typeof fetch;

const EMAIL_HTTP_TIMEOUT_MS = 5000;

export function parseRetryAfter(header: string | null) {
  if (header === null || header.trim() === '') return 30;
  const retry = Number(header);
  return Number.isFinite(retry) ? Math.min(300, Math.max(5, Math.ceil(retry))) : 30;
}

export function postJson(fetcher: EmailFetcher, url: string, headers: Readonly<Record<string, string>>, payload: unknown) {
  return fetcher(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(EMAIL_HTTP_TIMEOUT_MS),
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload)
  });
}

export async function readBoundedJson(response: Response, maxBytes = 4096): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); return undefined; }
      chunks.push(value);
    }
  } catch { return undefined; }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return undefined; }
}
