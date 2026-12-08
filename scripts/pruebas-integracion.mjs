/** Ejecuta la suite completa con servicios locales aislados y sin admitir pruebas omitidas. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('../', import.meta.url));
const env = {
  ...process.env,
  NODE_ENV: 'test',
  TEST_DATABASE_URL: 'postgresql://atlas_test:atlas_test_local@127.0.0.1:55432/biblioteca_atlas_test',
  TEST_REDIS_URL: 'redis://127.0.0.1:56379/0'
};
function ejecutar(programa, args) {
  const r = spawnSync(programa, args, { cwd: raiz, env, stdio: 'inherit' });
  if (r.error) process.stderr.write(`${r.error.message}\n`);
  return r.status ?? 1;
}
const compose = ['compose', '-p', 'atlas-pruebas', '-f', 'compose.pruebas.yaml'];
const inicio = ejecutar('docker', [...compose, 'up', '-d', '--wait']);
if (inicio !== 0) {
  process.exitCode = inicio;
} else {
  try {
    process.exitCode = ejecutar(process.execPath, ['node_modules/mocha/bin/mocha.js', 'dist/pruebas', '--recursive', '--extension', 'js', '--timeout', '30000', '--forbid-pending']);
  } finally {
    const cierre = ejecutar('docker', [...compose, 'down']);
    if (cierre !== 0 && process.exitCode === 0) process.exitCode = cierre;
  }
}
