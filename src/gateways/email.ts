import type { EmailSettings, EmailGateway, EmailMessage } from '../types/email.js';
export function createEmailGateway(settings: EmailSettings, { fetcher = fetch } = {}): EmailGateway | undefined {
  if (!settings?.enabled) return undefined;
  return {
    async send(message: EmailMessage) {
      try {
        const response = await fetcher('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: { email: settings.from }, personalizations: [{ to: [{ email: message.to }] }],
            subject: message.subject, content: [{ type: 'text/plain', value: message.text }] })
        });
        const providerMessageId = response.headers.get('x-message-id')?.slice(0, 256) || null;
        await response.body?.cancel();
        if (response.status === 202) return { status: 'accepted', providerMessageId };
        if (response.status === 429) {
          const retry = Number(response.headers.get('retry-after'));
          return { status: 'retry', retryAfter: Number.isFinite(retry) ? Math.min(300, Math.max(5, Math.ceil(retry))) : 30 };
        }
        return { status: response.status >= 400 && response.status < 500 ? 'rejected' : 'unknown' };
      } catch { return { status: 'unknown' }; }
    }
  };
}
