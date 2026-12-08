/** Verifica el procesador real con Redis aislado y transporte JSON sin SMTP ni PostgreSQL. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { QueueEvents } from 'bullmq';
import { crearColas, nombresCola } from '../dist/compartido/colas/colas.js';
import { crearTransporteCorreo, crearProcesadorCorreo } from '../dist/compartido/colas/correo.js';

const prefijo = `atlas-prueba-correo-${randomUUID()}`;
const conexion = { host: '127.0.0.1', port: 6380, maxRetriesPerRequest: 1 };
const conexionProcesador = { ...conexion, maxRetriesPerRequest: null };
const colas = crearColas(conexion, prefijo);
const mensajes = [];
const transporte = crearTransporteCorreo({ jsonTransport: true });
let fallo = true;
const procesador = crearProcesadorCorreo(conexionProcesador, {
  remitente: 'atlas@example.invalid',
  resolver: async datos => {
    if (datos.idUsuario === 3) return null;
    if (datos.tipo === 'asignacion' && datos.idTarea !== 2) return null;
    return { correo: 'prueba@example.invalid', nombre: 'Usuario ficticio', tituloTarea: 'Tarea ficticia' };
  },
  transporte: { sendMail: async mensaje => {
    if (mensaje.subject === 'Nueva tarea asignada' && fallo) { fallo = false; throw new Error('Fallo sintetico'); }
    const resultado = await transporte.sendMail(mensaje);
    mensajes.push(JSON.parse(resultado.message.toString()));
    return resultado;
  } }
}, prefijo);
const eventos = new QueueEvents(nombresCola.correo, { connection: conexionProcesador, prefix: prefijo });
const error = () => console.error('Error de conexion en verificacion');
colas.correo.on('error', error);
colas.reportes.on('error', error);
eventos.on('error', error);
const limite = setTimeout(() => { console.error('Tiempo de espera agotado'); process.exit(1); }, 45000);
async function probar(datos, estado, intentos) {
  const trabajo = await colas.correo.add('correo', datos);
  assert.deepEqual(await trabajo.waitUntilFinished(eventos, 15000), { estado });
  const final = await colas.correo.getJob(trabajo.id);
  assert.equal(final.attemptsMade, intentos);
}
try {
  await eventos.waitUntilReady();
  await procesador.waitUntilReady();
  await probar({ idUsuario: 1, tipo: 'bienvenida' }, 'enviado', 1);
  assert.equal(mensajes[0].subject, 'Bienvenida a Biblioteca Atlas');
  assert.equal(mensajes[0].to[0].address, 'prueba@example.invalid');
  console.log('Bienvenida: OK');
  await probar({ idUsuario: 2, tipo: 'asignacion', idTarea: 2 }, 'enviado', 2);
  assert.equal(mensajes[1].subject, 'Nueva tarea asignada');
  assert.match(mensajes[1].text, /Tarea ficticia/);
  console.log('Asignacion y reintento: OK');
  await probar({ idUsuario: 3, tipo: 'bienvenida' }, 'omitido', 1);
  await probar({ idUsuario: 2, tipo: 'asignacion', idTarea: 99 }, 'omitido', 1);
  assert.equal(mensajes.length, 2);
  console.log('Destinatario inactivo y asignacion inexistente: OK');
  const invalido = await colas.correo.add('correo', { idUsuario: 1, tipo: 'asignacion' });
  await assert.rejects(invalido.waitUntilFinished(eventos, 15000), /Trabajo de correo invalido/);
  assert.equal((await colas.correo.getJob(invalido.id)).attemptsMade, 1);
  console.log('Trabajo invalido: OK');
} finally {
  try {
    await procesador.close();
    await eventos.close();
    await colas.correo.obliterate({ force: true });
    await colas.reportes.obliterate({ force: true });
  } finally { await colas.cerrar(); clearTimeout(limite); }
}
console.log('PROCESADOR DE CORREO VERIFICADO: SIN ENVÍOS REALES');
