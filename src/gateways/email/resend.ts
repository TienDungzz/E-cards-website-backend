import type { EmailGateway, EmailMessage, EnabledEmail } from '../../types/email.js';
import type { EmailFetcher } from './http.js';
import { parseRetryAfter, postJson, readBoundedJson } from './http.js';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

function extractMessageId(body: unknown) {
  if (typeof body !== 'object' || body === null || !('id' in body) || typeof body.id !== 'string') return null;
  const trimmed = body.id.trim();
  return trimmed ? trimmed.slice(0, 256) : null;
}

export function createResendAdapter(settings: EnabledEmail, fetcher: EmailFetcher = fetch): EmailGateway {
  return {
    async send(message: EmailMessage) {
      try {
        const headers: Record<string, string> = { Authorization: `Bearer ${settings.apiKey}` };
        if (message.id && message.id.length <= 256) headers['Idempotency-Key'] = message.id;
        const response = await postJson(fetcher, RESEND_ENDPOINT, headers, {
          from: settings.from,
          to: [message.to],
          subject: message.subject,
          text: message.text
        });
        if (response.status === 200 || response.status === 201) {
          return { status: 'accepted', providerMessageId: extractMessageId(await readBoundedJson(response)) };
        }
        await response.body?.cancel();
        if (response.status === 429) return { status: 'retry', retryAfter: parseRetryAfter(response.headers.get('retry-after')) };
        if (response.status === 409) return { status: 'unknown' };
        return { status: response.status >= 400 && response.status < 500 ? 'rejected' : 'unknown' };
      } catch { return { status: 'unknown' }; }
    }
  };
}
