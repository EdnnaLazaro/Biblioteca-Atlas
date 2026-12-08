/** Reconcilia solicitudes durables con BullMQ mediante identificadores estables. */
import type { ConnectionOptions } from 'bullmq';
import { crearColas } from './colas.js';
import type { ReportesGeneradosServicio } from '../../modulos/reportes/servicios/ReportesGeneradosServicio.js';

export function crearDespachoReportes(conexion: ConnectionOptions, servicio: ReportesGeneradosServicio, prefijo = 'atlas') {
  const colas = crearColas(conexion,prefijo);
  for (const cola of [colas.correo,colas.reportes]) cola.on('error',() => console.error(JSON.stringify({componente:'reportes',evento:'error_redis'})));
  let activo: Promise<void> | undefined;
  async function ejecutar() {
    await colas.reportes.waitUntilReady();
    for (const id of await servicio.pendientes()) {
      const jobId = `reporte-${id}`;
      const trabajo = await colas.reportes.getJob(jobId);
      if (!trabajo) {
        await colas.reportes.add('pdf',{ idTrabajo:id },{ jobId,removeOnFail:false });
      } else if (await trabajo.getState() === 'failed') {
        await servicio.marcarFallido(id);
        await trabajo.remove();
      }
    }
  }
  function despachar() {
    if (!activo) activo = ejecutar().finally(() => { activo = undefined; });
    return activo;
  }
  return { despachar, cerrar: async () => { try { await activo; } finally { await colas.cerrar(); } } };
}
