/** Ejecuta el consumidor de correo como proceso independiente del servidor HTTP. */
import 'reflect-metadata';
import { z } from 'zod';
import { cargarConfiguracion } from '../configuracion/configuracion.js';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { Tarea } from '../base-datos/entidades/Tarea.js';
import { AsignacionTarea } from '../base-datos/entidades/AsignacionTarea.js';
import { crearTransporteCorreo, crearProcesadorCorreo } from '../compartido/colas/correo.js';

const entorno = z.object({
  ATLAS_SMTP_HOST: z.string().min(1),
  ATLAS_SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  ATLAS_SMTP_USER: z.string().min(1),
  ATLAS_SMTP_PASSWORD: z.string().min(1),
  ATLAS_SMTP_FROM: z.email(),
  ATLAS_QUEUE_HOST: z.string().min(1).default('127.0.0.1'),
  ATLAS_QUEUE_PORT: z.coerce.number().int().min(1).max(65535).default(6380),
  ATLAS_QUEUE_PASSWORD: z.string().min(1).optional()
}).safeParse(process.env);

if (!entorno.success) {
  console.error('Configuracion SMTP o de colas incompleta. Procesador no iniciado.');
  process.exitCode = 1;
} else {
  const e = entorno.data;
  const baseDatos = crearFuenteDatos(cargarConfiguracion());
  let procesador: ReturnType<typeof crearProcesadorCorreo> | undefined;
  let cerrando = false;
  async function cerrar() {
    if (cerrando) return;
    cerrando = true;
    try { await procesador?.close(); }
    finally { if (baseDatos.isInitialized) await baseDatos.destroy(); }
  }
  try {
    await baseDatos.initialize();
    const transporte = crearTransporteCorreo({ host: e.ATLAS_SMTP_HOST, port: e.ATLAS_SMTP_PORT,
      secure: e.ATLAS_SMTP_PORT === 465, requireTLS: e.ATLAS_SMTP_PORT !== 465,
      auth: { user: e.ATLAS_SMTP_USER, pass: e.ATLAS_SMTP_PASSWORD },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000 });
    procesador = crearProcesadorCorreo({ host: e.ATLAS_QUEUE_HOST, port: e.ATLAS_QUEUE_PORT,
      ...(e.ATLAS_QUEUE_PASSWORD ? { password: e.ATLAS_QUEUE_PASSWORD } : {}), maxRetriesPerRequest: null }, {
      remitente: e.ATLAS_SMTP_FROM, transporte,
      resolver: async datos => {
        const usuario = await baseDatos.getRepository(Usuario).findOne({
          where: { id_usuario: datos.idUsuario, activo: true }, select: { correo: true, nombre: true }
        });
        if (!usuario) return null;
        if (datos.tipo === 'bienvenida') return { correo: usuario.correo, nombre: usuario.nombre };
        const asignado = await baseDatos.getRepository(AsignacionTarea).existsBy({ id_usuario: datos.idUsuario, id_tarea: datos.idTarea });
        if (!asignado) return null;
        const tarea = await baseDatos.getRepository(Tarea).findOne({ where: { id_tarea: datos.idTarea }, select: { titulo: true } });
        return tarea ? { correo: usuario.correo, nombre: usuario.nombre, tituloTarea: tarea.titulo } : null;
      }
    });
    for (const senal of ['SIGINT', 'SIGTERM'] as const) process.once(senal, () => {
      void cerrar().catch(() => { process.exitCode = 1; });
    });
    await procesador.waitUntilReady();
    console.log('Procesador de correo operativo');
  } catch {
    console.error('No se pudo iniciar el procesador de correo');
    process.exitCode = 1;
    await cerrar();
  }
}
