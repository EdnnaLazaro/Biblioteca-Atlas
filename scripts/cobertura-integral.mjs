/** Mide la regresión Mocha y seis suites complementarias en una misma ejecución de c8. */
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import assert from 'node:assert/strict';
import path from 'node:path';

const raiz = process.cwd();
const esteArchivo = fileURLToPath(import.meta.url);
const pruebas = [
  'verificar-colas.mjs',
  'verificar-procesador-correo.mjs',
  'verificar-publicacion-correo.mjs',
  'verificar-procesador-reportes.mjs',
  'verificar-reportes-persistentes.mjs',
  'verificar-websocket.mjs',
];

// El proceso hijo hereda NODE_V8_COVERAGE de c8, al igual que cada suite.
// No utiliza las credenciales de desarrollo ni cambia los archivos de prueba originales.
if (process.argv[2] === '--ejecutar-suites') {
  const ejecutarSuite = (args) => {
    const resultado = spawnSync(process.execPath, args, { cwd: raiz, env: process.env, stdio: 'inherit' });
    if (resultado.error || resultado.status !== 0) throw new Error(`Fallo en ${args[0]} (${resultado.status ?? resultado.error?.message})`);
  };
  const temporales = [];
  try {
    assert.equal(process.env.NODE_ENV, 'test');
    const puertoRedis = Number(process.env.ATLAS_QUEUE_PORT);
    assert.ok(Number.isInteger(puertoRedis) && puertoRedis > 0 && ![6379,6380,56379].includes(puertoRedis));
    const baseReportes = new URL(process.env.ATLAS_REPORT_TEST_URL);
    assert.equal(baseReportes.hostname, '127.0.0.1');
    assert.equal(baseReportes.pathname, '/atlas_reportes_test');
    assert.ok(!['5432','55432'].includes(baseReportes.port));
    assert.ok(process.env.NODE_V8_COVERAGE, 'Ejecutar bajo c8');
    ejecutarSuite(['node_modules/mocha/bin/mocha.js', 'dist/pruebas', '--recursive', '--extension', 'js', '--timeout', '30000', '--forbid-pending']);
    for (const nombre of pruebas) {
      let codigo = readFileSync(path.join(raiz, 'scripts', nombre), 'utf8');
      if (nombre !== 'verificar-websocket.mjs') {
        const coincidencias = [...codigo.matchAll(/port:\s*6380\b/g)];
        assert.equal(coincidencias.length, 1, `Revisar puerto en ${nombre}`);
        codigo = codigo.replace(/port:\s*6380\b/g, `port: ${puertoRedis}`);
      }
      if (nombre === 'verificar-publicacion-correo.mjs') {
        assert.ok(codigo.includes("ATLAS_QUEUE_PORT: '6380'"));
        codigo = codigo.replace("ATLAS_QUEUE_PORT: '6380'", `ATLAS_QUEUE_PORT: '${puertoRedis}'`);
      }
      if (nombre === 'verificar-reportes-persistentes.mjs') {
        assert.ok(codigo.includes("assert.equal(u.port,'55433')"));
        codigo = codigo.replace("assert.equal(u.port,'55433')", `assert.equal(u.port,'${baseReportes.port}')`);
      }
      const temporal = path.join(raiz, 'scripts', `.atlas-cobertura-${randomUUID()}-${nombre}`);
      writeFileSync(temporal, codigo, { encoding: 'utf8', flag: 'wx' });
      temporales.push(temporal);
      console.log(`\nSUITE COMPLEMENTARIA: ${nombre}`);
      ejecutarSuite([temporal]);
    }
    console.log('SEIS SUITES COMPLEMENTARIAS APROBADAS');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    for (const temporal of temporales) unlinkSync(temporal);
  }
} else {

const paquete = JSON.parse(readFileSync(path.join(raiz, 'package.json'), 'utf8'));
assert.equal(paquete.name, 'biblioteca-atlas-2', 'Ejecutar desde Biblioteca_Atlas_2.0');
assert.equal(paquete.dependencies.bullmq, '5.70.2');
const hash = () => createHash('sha256').update(readFileSync(path.join(raiz, '.env'))).digest('hex');
const original = hash();
const id = randomUUID().slice(0, 12);
const pg = `atlas-regresion-pg-${id}`;
const redis = `atlas-regresion-redis-${id}`;
const creados = [];
const captura = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: raiz, encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`${cmd} ${args[0]}: ${r.error?.message ?? r.stderr.trim()}`);
  return r.stdout.trim();
};
const ejecutar = (args, env) => {
  const r = spawnSync(process.execPath, args, { cwd: raiz, env, stdio: 'inherit' });
  if (r.error || r.status !== 0) throw new Error(`Fallo de compilacion o pruebas (${r.status ?? r.error?.message})`);
};
async function listo(nombre, args) {
  for (let i = 0; i < 60; i++) {
    const r = spawnSync('docker', ['exec', nombre, ...args], { stdio: 'ignore' });
    if (r.status === 0) return;
    await esperar(1000);
  }
  throw new Error(`Servicio temporal no disponible: ${nombre}`);
}
function puerto(nombre, interno) {
  const salida = captura('docker', ['port', nombre, `${interno}/tcp`]);
  const match = /^127\.0\.0\.1:(\d+)$/.exec(salida);
  assert.ok(match, 'El servicio temporal debe escuchar solo en localhost');
  return match[1];
}
try {
  assert.equal(captura('git', ['status', '--porcelain']), '', 'El repositorio debe estar limpio');
  for (const nombre of pruebas) assert.ok(existsSync(path.join(raiz, 'scripts', nombre)), `Falta ${nombre}`);
  const contrasena = randomBytes(20).toString('hex');
  captura('docker', ['run', '-d', '--name', pg, '-p', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_USER=atlas_test', '-e', `POSTGRES_PASSWORD=${contrasena}`, '-e', 'POSTGRES_DB=biblioteca_atlas_test', 'postgres:16']);
  creados.push(pg);
  captura('docker', ['run', '-d', '--name', redis, '-p', '127.0.0.1::6379', 'redis:7-alpine', 'redis-server', '--save', '', '--appendonly', 'no']);
  creados.push(redis);
  await listo(pg, ['pg_isready', '-h', '127.0.0.1', '-U', 'atlas_test', '-d', 'biblioteca_atlas_test']);
  await listo(redis, ['redis-cli', 'ping']);
  const puertoPostgres = puerto(pg, 5432), redisPort = puerto(redis, 6379);
  assert.ok(!['5432','55432'].includes(puertoPostgres) && !['6379','6380','56379'].includes(redisPort));
  captura('docker', ['exec', pg, 'createdb', '-U', 'atlas_test', 'atlas_reportes_test']);
  const baseDatos = `postgresql://atlas_test:${contrasena}@127.0.0.1:${puertoPostgres}/biblioteca_atlas_test`;
  const cache = `redis://127.0.0.1:${redisPort}/0`;
  const entornoSeguro = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ATLAS_|SMTP_|BOOTSTRAP_|DATABASE_|REDIS_|JWT_|TEST_|DOTENV_|NODE_V8_COVERAGE$)/i.test(k)));
  const env = { ...entornoSeguro, ATLAS_REPORT_TEST_URL: `postgresql://atlas_test:${contrasena}@127.0.0.1:${puertoPostgres}/atlas_reportes_test`, DOTENV_CONFIG_PATH: path.join(raiz, `.env.regresion-inexistente-${id}`), NODE_ENV: 'test', TEST_DATABASE_URL: baseDatos, DATABASE_URL: baseDatos, DATABASE_SSL_MODE: 'disable', TEST_REDIS_URL: cache, REDIS_URL: cache, JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex'), INSTITUTIONAL_EMAIL_DOMAINS: 'example.invalid', CORS_ORIGINS: 'http://127.0.0.1:3301', PORT: '3301', ATLAS_EMAIL_ENABLED: 'false', ATLAS_REPORTS_ENABLED: 'false', ATLAS_WS_ENABLED: 'false', ATLAS_QUEUE_HOST: '127.0.0.1', ATLAS_QUEUE_PORT: redisPort };
  assert.ok(!existsSync(env.DOTENV_CONFIG_PATH));
  console.log(`ENTORNO AISLADO: PostgreSQL ${puertoPostgres}, Redis ${redisPort}`);
  ejecutar(['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], env);
  ejecutar(['node_modules/c8/bin/c8.js', '--all', '--include=dist/**/*.js', '--exclude=dist/pruebas/**', '--exclude=dist/base-datos/migraciones/**', '--exclude=dist/base-datos/scripts/**', '--exclude=dist/servidor.js', '--reporter=text', '--reporter=html', '--reporter=json-summary', '--reports-dir=coverage/integral', process.execPath, esteArchivo, '--ejecutar-suites'], env);
  const total = JSON.parse(readFileSync(path.join(raiz, 'coverage/integral/coverage-summary.json'), 'utf8')).total;
  console.log('COBERTURA COMBINADA:', JSON.stringify(Object.fromEntries(['statements','branches','functions','lines'].map(k => [k,total[k].pct]))));
  for (const k of ['statements','branches','functions','lines']) assert.ok(total[k].pct > 80, `Cobertura de ${k} no supera 80 %`);
  console.log('REGRESION Y COBERTURA COMBINADAS APROBADAS');
  console.log('Cobertura: coverage/integral/index.html');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  for (const nombre of creados.reverse()) {
    try { captura('docker', ['rm', '-f', '-v', nombre]); }
    catch (error) { console.error(`No se pudo retirar ${nombre}: ${error.message}`); process.exitCode = 1; }
  }
  if (hash() === original) console.log('CONFIGURACION ORIGINAL INTACTA');
  else { console.error('ALERTA: .env cambio durante la prueba'); process.exitCode = 1; }
}

}
