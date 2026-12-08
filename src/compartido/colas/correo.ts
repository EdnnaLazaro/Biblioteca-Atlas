/** Procesa trabajos de correo sin almacenar direcciones ni mensajes en Redis. */
import { Worker, UnrecoverableError, type ConnectionOptions } from 'bullmq';
import { createRequire } from 'node:module';
import { z } from 'zod';
import { nombresCola, type TrabajoCorreo } from './colas.js';

const esquema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('bienvenida'), idUsuario: z.number().int().positive() }).strict(),
  z.object({ tipo: z.literal('asignacion'), idUsuario: z.number().int().positive(), idTarea: z.number().int().positive() }).strict()
]);
export type DatosCorreo = z.infer<typeof esquema>;
export type Destinatario = { correo: string; nombre: string; tituloTarea?: string };
export type MensajeCorreo = { from: string; to: string; subject: string; text: string };
export type TransporteCorreo = { sendMail(mensaje: MensajeCorreo): Promise<unknown> };
export type ResultadoCorreo = { estado: 'enviado' | 'omitido' };

// Adaptador acotado al contrato utilizado por el subsistema de correo.
const nodemailer = createRequire(import.meta.url)('nodemailer') as {
  createTransport(opciones: Record<string, unknown>): TransporteCorreo;
};
export function crearTransporteCorreo(opciones: Record<string, unknown>): TransporteCorreo {
  return nodemailer.createTransport(opciones);
}

export function crearProcesadorCorreo(conexion: ConnectionOptions, dependencias: {
  remitente: string;
  resolver: (datos: DatosCorreo) => Promise<Destinatario | null>;
  transporte: TransporteCorreo;
}, prefijo = 'atlas') {
  const procesador = new Worker<TrabajoCorreo, ResultadoCorreo>(nombresCola.correo, async trabajo => {
    const validacion = esquema.safeParse(trabajo.data);
    if (!validacion.success) throw new UnrecoverableError('Trabajo de correo invalido');
    const datos = validacion.data;
    const destino = await dependencias.resolver(datos);
    if (!destino || (datos.tipo === 'asignacion' && !destino.tituloTarea)) return { estado: 'omitido' };
    const bienvenida = datos.tipo === 'bienvenida';
    try {
      await dependencias.transporte.sendMail({
        from: dependencias.remitente, to: destino.correo,
        subject: bienvenida ? 'Bienvenida a Biblioteca Atlas' : 'Nueva tarea asignada',
        text: bienvenida ? `Hola ${destino.nombre}, tu cuenta de Biblioteca Atlas esta disponible.`
          : `Hola ${destino.nombre}, se te asigno la tarea: ${destino.tituloTarea}.`
      });
    } catch {
      // Evita almacenar respuestas SMTP que puedan contener datos personales.
      throw new Error('Fallo del transporte de correo');
    }
    return { estado: 'enviado' };
  }, { connection: conexion, prefix: prefijo, concurrency: 2 });
  procesador.on('failed', (trabajo) => console.error(JSON.stringify({ componente: 'correo', evento: 'fallo', idTrabajo: trabajo?.id, intentos: trabajo?.attemptsMade, maxIntentos: trabajo?.opts.attempts })));
  procesador.on('error', () => console.error(JSON.stringify({ componente: 'correo', evento: 'error_worker' })));
  return procesador;
}
