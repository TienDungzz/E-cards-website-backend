import type { EmailGateway, EmailMessage, EnabledEmail } from '../../types/email.js';
import type { EmailFetcher } from './http.js';
import { parseRetryAfter, postJson } from './http.js';

const SENDGRID_ENDPOINT = 'https://api.sendgrid.com/v3/mail/send';

export function createSendGridAdapter(settings: EnabledEmail, fetcher: EmailFetcher = fetch): EmailGateway {
  return {
    async send(message: EmailMessage) {
      try {
        const response = await postJson(fetcher, SENDGRID_ENDPOINT, { Authorization: `Bearer ${settings.apiKey}` }, {
          from: { email: settings.from },
          personalizations: [{ to: [{ email: message.to }] }],
          subject: message.subject,
          content: [{ type: 'text/plain', value: message.text }]
        });
        const providerMessageId = response.headers.get('x-message-id')?.slice(0, 256) || null;
        await response.body?.cancel();
        if (response.status === 202) return { status: 'accepted', providerMessageId };
        if (response.status === 429) return { status: 'retry', retryAfter: parseRetryAfter(response.headers.get('retry-after')) };
        return { status: response.status >= 400 && response.status < 500 ? 'rejected' : 'unknown' };
      } catch { return { status: 'unknown' }; }
    }
  };
}
