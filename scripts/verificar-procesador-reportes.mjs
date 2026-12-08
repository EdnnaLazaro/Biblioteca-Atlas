/** Comprueba el consumidor real con datos sintéticos y persistencia en memoria. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { QueueEvents } from 'bullmq';
import { PDFDocument } from 'pdf-lib';
import { crearColas, nombresCola } from '../dist/compartido/colas/colas.js';
import { crearProcesadorReportes } from '../dist/compartido/colas/reportes.js';

const prefijo = `atlas-prueba-reportes-${randomUUID()}`;
const conexion = { host: '127.0.0.1', port: 6380, maxRetriesPerRequest: 1 };
const conexionProcesador = { ...conexion, maxRetriesPerRequest: null };
const colas = crearColas(conexion, prefijo);
const archivos = new Map();
const datos = {
  periodo: { fecha_desde: '2026-01-01', fecha_hasta: '2026-03-31' },
  biblioteca: { titulos: 4, prestamos_periodo: 12 }, pms: { tareas_completadas: 5 },
  actividad_biblioteca: Array.from({ length: 90 }, (_, i) => ({ fecha: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), prestamos: i, devoluciones: 0 })),
  asignaciones_por_persona: [{ id_usuario: 1, nombre: 'Persona ficticia Ñáé', por_hacer: 1, en_progreso: 2, en_revision: 3, completadas: 4, total_asignadas: 10 }],
  asignaciones_limitadas: false, max_personas_reporte: 500
};
let fallar = true;
const procesador = crearProcesadorReportes(conexionProcesador, {
  cargar: async id => id === 1 ? { tipo: 'biblioteca', datos } : id === 2 ? { tipo: 'pms', datos } : null,
  guardar: async (id, pdf) => {
    if (id === 2 && fallar) { fallar = false; throw new Error('Fallo sintetico'); }
    archivos.set(id, pdf);
  }
}, prefijo);
const eventos = new QueueEvents(nombresCola.reportes, { connection: conexionProcesador, prefix: prefijo });
const error = () => console.error('Error de conexion en prueba de reportes');
colas.correo.on('error', error); colas.reportes.on('error', error); eventos.on('error', error);
const limite = setTimeout(() => { console.error('Tiempo de espera agotado'); process.exit(1); }, 60000);
async function probar(idTrabajo, intentos, paginas) {
  const trabajo = await colas.reportes.add('pdf', { idTrabajo });
  assert.deepEqual(await trabajo.waitUntilFinished(eventos, 20000), { estado: 'generado' });
  assert.equal((await colas.reportes.getJob(trabajo.id)).attemptsMade, intentos);
  const bytes = archivos.get(idTrabajo);
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), '%PDF-');
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= paginas);
}
try {
  await eventos.waitUntilReady(); await procesador.waitUntilReady();
  await probar(1, 1, 2); console.log('PDF biblioteca y paginacion: OK');
  await probar(2, 2, 1); console.log('PDF PMS y reintento: OK');
  for (const datosTrabajo of [{ idTrabajo: -1 }, { idTrabajo: 999 }]) {
    const trabajo = await colas.reportes.add('pdf', datosTrabajo);
    await assert.rejects(trabajo.waitUntilFinished(eventos, 15000));
    const final = await colas.reportes.getJob(trabajo.id);
    assert.equal(await final.getState(), 'failed');
    assert.equal(final.attemptsMade, 1);
  }
  console.log('Trabajo invalido y solicitud inexistente: OK');
  console.log('PROCESADOR PDF VERIFICADO: SIN POSTGRESQL');
} finally {
  try {
    await procesador.close(); await eventos.close();
    await colas.reportes.obliterate({ force: true }); await colas.correo.obliterate({ force: true });
  } finally { await colas.cerrar(); clearTimeout(limite); }
}
