/** Define las colas de procesamiento asíncrono y su política de reintentos. */
import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq';

export const nombresCola = {
  correo: 'email-queue',
  reportes: 'reports-queue'
} as const;

export type TrabajoCorreo = {
  idUsuario: number;
  tipo: 'bienvenida' | 'asignacion';
  idTarea?: number;
};
export type TrabajoReporte = { idTrabajo: number };

const politica: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: { age: 86400, count: 1000 },
  removeOnFail: { age: 604800, count: 5000 }
};

export function crearColas(conexion: ConnectionOptions, prefijo = 'atlas') {
  const opciones = { connection: conexion, prefix: prefijo, defaultJobOptions: politica };
  const correo = new Queue<TrabajoCorreo>(nombresCola.correo, opciones);
  const reportes = new Queue<TrabajoReporte>(nombresCola.reportes, opciones);
  return {
    correo,
    reportes,
    cerrar: async () => {
      const resultados = await Promise.allSettled([correo.close(), reportes.close()]);
      for (const resultado of resultados) {
        if (resultado.status === 'rejected') throw resultado.reason;
      }
    }
  };
}
