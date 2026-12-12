import { buildApp } from './app.js';
import { loadConfig } from './config/index.js';

let app: ReturnType<typeof buildApp> | undefined;
let closing: Promise<void> | undefined;
try {
  const config = loadConfig();
  app = buildApp({ config });
  await app.listen({ host: config.host, port: config.port });
  // Launchers and terminals may deliver the same signal twice; keep handlers so a
  // repeated signal cannot fall back to Node's default immediate exit.
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, requestShutdown);
} catch {
  process.stderr.write('Backend startup failed; check server configuration and service availability.\n');
  if (app) await app.close();
  process.exitCode = 1;
}

function requestShutdown() {
  closing ??= shutdown();
}

async function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 10000);
  deadline.unref();
  try { await app?.close(); } catch { process.exitCode = 1; }
  clearTimeout(deadline);
}
