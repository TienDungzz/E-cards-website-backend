import { buildApp } from './app.js';
import { loadConfig } from './config/index.js';

let app: ReturnType<typeof buildApp> | undefined;
try {
  const config = loadConfig();
  app = buildApp({ config });
  await app.listen({ host: config.host, port: config.port });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, shutdown);
} catch {
  process.stderr.write('Backend startup failed; check server configuration and service availability.\n');
  if (app) await app.close();
  process.exitCode = 1;
}

async function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 10000);
  deadline.unref();
  try { await app?.close(); } catch { process.exitCode = 1; }
  clearTimeout(deadline);
}
