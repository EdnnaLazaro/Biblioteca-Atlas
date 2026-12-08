/** Publica trabajos de correo después de confirmar la operación de negocio. */
import { crearColas, type TrabajoCorreo } from './colas.js';

export type PublicadorCorreo = (trabajos: TrabajoCorreo[]) => Promise<void>;

export async function confirmarYPublicar<T>(operacion: () => Promise<T>,
  trabajos: (resultado: T) => TrabajoCorreo[], publicar?: PublicadorCorreo): Promise<T> {
  const resultado = await operacion();
  if (publicar) {
    try {
      const pendientes = trabajos(resultado);
      if (pendientes.length) await publicar(pendientes);
    } catch {
      // Conserva la respuesta de éxito de la transacción confirmada.
      console.error(JSON.stringify({ componente: 'correo', evento: 'fallo_publicacion' }));
    }
  }
  return resultado;
}

export function crearPublicadorCorreoDesdeEntorno(env: NodeJS.ProcessEnv, prefijo = 'atlas') {
  if (env.ATLAS_EMAIL_ENABLED !== 'true') return undefined;
  const puerto = Number(env.ATLAS_QUEUE_PORT ?? '6380');
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw new Error('Puerto de colas invalido');
  const colas = crearColas({ host: env.ATLAS_QUEUE_HOST ?? '127.0.0.1', port: puerto,
    ...(env.ATLAS_QUEUE_PASSWORD ? { password: env.ATLAS_QUEUE_PASSWORD } : {}),
    connectTimeout: 2000, commandTimeout: 2000, maxRetriesPerRequest: 1,
    enableOfflineQueue: false }, prefijo);
  for (const cola of [colas.correo, colas.reportes]) {
    cola.on('error', () => console.error(JSON.stringify({ componente: 'correo', evento: 'error_redis' })));
  }
  const publicar: PublicadorCorreo = async trabajos => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let agotado = false;
    try {
      await Promise.race([
        (async () => {
          await colas.correo.waitUntilReady();
          if (agotado) return;
          await colas.correo.addBulk(trabajos.map(data => ({ name: 'correo', data })));
        })(),
        new Promise<never>((_, reject) => { temporizador = setTimeout(() => { agotado = true; reject(new Error('Tiempo de publicacion agotado')); }, 3000); })
      ]);
    } finally { if (temporizador) clearTimeout(temporizador); }
  };
  return { publicar, cerrar: colas.cerrar };
}
