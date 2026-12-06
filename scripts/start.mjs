import { spawn } from 'node:child_process';

const environment = process.argv[2] ?? 'production';
const service = process.argv[3] ?? 'api';
if (!['staging', 'production'].includes(environment)) {
  throw new Error(`Unsupported environment: ${environment}`);
}
if (!['api', 'worker'].includes(service)) throw new Error('Unsupported service.');

const args = [`--env-file-if-exists=.env.${environment}`];
args.push(service === 'worker' ? 'dist/worker.js' : 'dist/server.js');

const child = spawn(process.execPath, args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    APP_ENV: environment,
    NODE_ENV: 'production'
  }
});
child.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
