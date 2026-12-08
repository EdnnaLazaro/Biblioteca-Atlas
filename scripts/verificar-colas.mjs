/** Comprueba el procesamiento y los reintentos de ambas colas en un espacio aislado. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { QueueEvents, Worker } from 'bullmq';
import { crearColas, nombresCola } from '../dist/compartido/colas/colas.js';

const prefijo = `atlas-prueba-${randomUUID()}`;
const conexion = { host: '127.0.0.1', port: 6380, maxRetriesPerRequest: 1, enableOfflineQueue: true };
const conexionProcesador = { ...conexion, maxRetriesPerRequest: null };
const colas = crearColas(conexion, prefijo);
const eventos = [];
const procesadores = [];
const registrarError = error => console.error(JSON.stringify({ componente: 'colas', error: error.message }));
colas.correo.on('error', registrarError);
colas.reportes.on('error', registrarError);
const limite = setTimeout(() => { console.error('Tiempo de espera agotado'); process.exit(1); }, 45000);

async function verificar(cola, nombre, datos, intentos) {
  const eventosCola = new QueueEvents(nombre, { connection: conexionProcesador, prefix: prefijo });
  eventos.push(eventosCola);
  eventosCola.on('error', registrarError);
  await eventosCola.waitUntilReady();
  const procesador = new Worker(nombre, async trabajo => {
    const intento = trabajo.attemptsMade + 1;
    if (intento < intentos) throw new Error('Fallo controlado de verificación');
    return { intento, datos: trabajo.data };
  }, { connection: conexionProcesador, prefix: prefijo });
  procesadores.push(procesador);
  procesador.on('error', registrarError);
  await procesador.waitUntilReady();
  const trabajo = await cola.add('verificacion', datos);
  const resultado = await trabajo.waitUntilFinished(eventosCola, 20000);
  assert.deepEqual(resultado, { intento: intentos, datos });
  assert.equal(await trabajo.getState(), 'completed');
  console.log(`${nombre}: OK (${intentos} intento(s))`);
}

try {
  await verificar(colas.correo, nombresCola.correo, { idUsuario: 1, tipo: 'bienvenida' }, 1);
  await verificar(colas.reportes, nombresCola.reportes, { idTrabajo: 1 }, 3);
} finally {
  try {
    await Promise.all(procesadores.map(procesador => procesador.close()));
    await Promise.all(eventos.map(evento => evento.close()));
    // El prefijo aleatorio pertenece únicamente a esta verificación.
    await Promise.all([colas.correo.obliterate({ force: true }), colas.reportes.obliterate({ force: true })]);
  } finally {
    await colas.cerrar();
    clearTimeout(limite);
  }
}
console.log('COLAS Y REINTENTOS VERIFICADOS');
