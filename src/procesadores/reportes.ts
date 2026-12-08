/** Ejecuta el despachador persistente y el consumidor PDF en un proceso independiente. */
import { z } from 'zod';
import { cargarConfiguracion } from '../configuracion/configuracion.js';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { ReportesGeneradosServicio } from '../modulos/reportes/servicios/ReportesGeneradosServicio.js';
import { crearProcesadorReportes } from '../compartido/colas/reportes.js';
import { crearDespachoReportes } from '../compartido/colas/despacho-reportes.js';

const e = z.object({ ATLAS_REPORTS_ENABLED: z.literal('true'), ATLAS_QUEUE_HOST: z.string().min(1).default('127.0.0.1'), ATLAS_QUEUE_PORT: z.coerce.number().int().min(1).max(65535).default(6380), ATLAS_QUEUE_PASSWORD: z.string().min(1).optional() }).safeParse(process.env);
if (!e.success) { console.error('Reportes PDF desactivados o configuracion invalida'); process.exitCode=1; }
else {
  const baseDatos = crearFuenteDatos(cargarConfiguracion());
  let procesador: ReturnType<typeof crearProcesadorReportes> | undefined;
  let despacho: ReturnType<typeof crearDespachoReportes> | undefined;
  let temporizador: ReturnType<typeof setInterval> | undefined;
  let cerrando = false;
  async function cerrar() {
    if (cerrando) return;
    cerrando = true;
    if (temporizador) clearInterval(temporizador);
    try { await Promise.allSettled([despacho?.cerrar(),procesador?.close()]); }
    finally { if (baseDatos.isInitialized) await baseDatos.destroy(); }
  }
  try {
    await baseDatos.initialize();
    await baseDatos.query('SELECT id_reporte FROM reportes_generados LIMIT 0');
    const servicio = new ReportesGeneradosServicio(baseDatos);
    const conexion = { host:e.data.ATLAS_QUEUE_HOST,port:e.data.ATLAS_QUEUE_PORT,...(e.data.ATLAS_QUEUE_PASSWORD ? {password:e.data.ATLAS_QUEUE_PASSWORD}:{}),connectTimeout:2000 };
    procesador = crearProcesadorReportes({...conexion,maxRetriesPerRequest:null},servicio);
    despacho = crearDespachoReportes({...conexion,maxRetriesPerRequest:1,enableOfflineQueue:false,commandTimeout:3000},servicio);
    for (const senal of ['SIGINT','SIGTERM'] as const) process.once(senal,() => { void cerrar().catch(() => { process.exitCode=1; }); });
    await procesador.waitUntilReady();
    const ciclo = () => { void despacho?.despachar().catch(() => console.error(JSON.stringify({componente:'reportes',evento:'fallo_despacho'}))); };
    ciclo(); temporizador=setInterval(ciclo,3000);
    console.log('Procesador de reportes operativo');
  } catch { console.error('No se pudo iniciar el procesador de reportes'); process.exitCode=1; await cerrar(); }
}
