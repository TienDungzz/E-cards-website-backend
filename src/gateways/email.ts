import type { EmailSettings, EmailGateway, EmailProvider, EnabledEmail } from '../types/email.js';
import type { EmailFetcher } from './email/http.js';
import { createSendGridAdapter } from './email/sendgrid.js';
import { createResendAdapter } from './email/resend.js';

export { createSendGridAdapter } from './email/sendgrid.js';
export { createResendAdapter } from './email/resend.js';

const adapters: Readonly<Record<EmailProvider, (settings: EnabledEmail, fetcher: EmailFetcher) => EmailGateway>> = Object.freeze({
  sendgrid: createSendGridAdapter,
  resend: createResendAdapter
});

export function createEmailGateway(settings: EmailSettings, { fetcher = fetch }: { fetcher?: EmailFetcher } = {}): EmailGateway | undefined {
  if (!settings?.enabled) return undefined;
  if (!Object.hasOwn(adapters, settings.provider)) throw new Error('Unsupported email provider.');
  return adapters[settings.provider](settings, fetcher);
}
