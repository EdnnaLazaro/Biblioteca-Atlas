/** Inicializa PostgreSQL y Redis, inicia el servidor HTTP y administra su cierre. */
import { crearPublicadorCorreoDesdeEntorno } from './compartido/colas/publicacion-correo.js';
import { prepararCacheRedis } from './compartido/cache/redis.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { crearFuenteDatos } from './base-datos/fuente-datos.js';
import { crearAplicacion } from './aplicacion.js';
import { createServer } from 'node:http';
import { accesoPms, crearTiempoReal } from './compartido/tiempo-real/socket.js';

const c = cargarConfiguracion();
const baseDatos = crearFuenteDatos(c);
let correo: ReturnType<typeof crearPublicadorCorreoDesdeEntorno>;
try {
  await baseDatos.initialize();
  await baseDatos.query('SELECT id_rol FROM roles LIMIT 1');
  const cache = await prepararCacheRedis(c.redisUrl,c.redisTtl);
  correo = crearPublicadorCorreoDesdeEntorno(process.env);
  let tiempoReal: ReturnType<typeof crearTiempoReal> | undefined;
  const habilitado = process.env.ATLAS_WS_ENABLED === 'true';
  const aplicacion = crearAplicacion(baseDatos, c, cache, correo?.publicar, process.env.ATLAS_REPORTS_ENABLED === 'true',
    habilitado ? async evento => { await tiempoReal?.publicar(evento); } : undefined);
  const servidor = createServer(aplicacion);
  if (habilitado) tiempoReal = crearTiempoReal(servidor, c, accesoPms(baseDatos));
  const informarInicio = () => {
    process.stdout.write(`Biblioteca Atlas: http://localhost:${c.puerto} | Swagger: /api-docs\n`);
  };
  if (c.entorno === 'test') servidor.listen(c.puerto, '127.0.0.1', informarInicio);
  else servidor.listen(c.puerto, informarInicio);
  let cerrando = false;
  for (const senal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(senal, () => {
      if (cerrando) return;
      cerrando = true;
      const cerrarHttp = tiempoReal ? tiempoReal.cerrar() : new Promise<void>(resolve => servidor.close(() => resolve()));
      void Promise.resolve(cerrarHttp).finally(() => Promise.allSettled([cache.cerrar(), correo?.cerrar()]))
        .finally(() => baseDatos.destroy()).then(() => process.exit(0), () => process.exit(1));
    });
  }
} catch (e) {
  process.stderr.write(`No se puede iniciar: ${e instanceof Error ? e.message : String(e)}. Se requiere PostgreSQL disponible y las migraciones aplicadas (npm run db:migrate).\n`);
  await correo?.cerrar().catch(() => undefined);
  if (baseDatos.isInitialized) await baseDatos.destroy();
  process.exitCode = 1;
}
