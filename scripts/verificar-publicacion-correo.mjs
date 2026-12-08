/** Comprueba la publicación posterior a la confirmación sin usar datos reales. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { crearColas } from '../dist/compartido/colas/colas.js';
import { confirmarYPublicar, crearPublicadorCorreoDesdeEntorno } from '../dist/compartido/colas/publicacion-correo.js';

const prefijo = `atlas-prueba-publicacion-${randomUUID()}`;
const env = { ATLAS_EMAIL_ENABLED: 'true', ATLAS_QUEUE_HOST: '127.0.0.1', ATLAS_QUEUE_PORT: '6380' };
const productor = crearPublicadorCorreoDesdeEntorno(env, prefijo);
const colas = crearColas({ host: '127.0.0.1', port: 6380, maxRetriesPerRequest: 1 }, prefijo);
colas.correo.on('error', () => {});
colas.reportes.on('error', () => {});
const limite = setTimeout(() => { console.error('Tiempo de prueba agotado'); process.exit(1); }, 30000);
try {
  assert.equal(crearPublicadorCorreoDesdeEntorno({}), undefined);
  let confirmado = false;
  const r = await confirmarYPublicar(async () => { confirmado = true; return { id: 42 }; },
    resultado => [{ tipo: 'bienvenida', idUsuario: resultado.id }], async trabajos => {
      assert.equal(confirmado, true);
      await productor.publicar(trabajos);
    });
  assert.deepEqual(r, { id: 42 });
  const trabajos = await colas.correo.getWaiting();
  assert.equal(trabajos.length, 1);
  assert.deepEqual(trabajos[0].data, { tipo: 'bienvenida', idUsuario: 42 });
  console.log('Publicacion tras confirmacion: OK');
  await assert.rejects(confirmarYPublicar(async () => { throw new Error('Rollback simulado'); },
    () => [{ tipo: 'bienvenida', idUsuario: 99 }], productor.publicar), /Rollback simulado/);
  assert.equal(await colas.correo.getWaitingCount(), 1);
  console.log('Operacion rechazada sin publicacion: OK');
  const respuesta = await confirmarYPublicar(async () => 7, () => [{ tipo: 'bienvenida', idUsuario: 7 }],
    async () => { throw new Error('Redis no disponible simulado'); });
  assert.equal(respuesta, 7);
  console.log('Fallo de publicacion sin alterar respuesta: OK');
  await confirmarYPublicar(async () => 12, idTarea => [1, 2].map(idUsuario => ({ tipo: 'asignacion', idUsuario, idTarea })), productor.publicar);
  const asignaciones = (await colas.correo.getWaiting()).filter(j => j.data.tipo === 'asignacion');
  assert.deepEqual(asignaciones.map(j => j.data.idUsuario).sort(), [1, 2]);
  console.log('Asignaciones multiples: OK');
} finally {
  try { await productor.cerrar(); await colas.correo.obliterate({ force: true }); }
  finally { await colas.cerrar(); clearTimeout(limite); }
}
console.log('PUBLICACION DE CORREO VERIFICADA: SIN SMTP NI POSTGRESQL');
