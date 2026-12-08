/** Canal Socket.IO autenticado y restringido a los proyectos autorizados. */
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../../configuracion/configuracion.js';
import { Usuario } from '../../base-datos/entidades/Usuario.js';
import { comprobarToken, type Identidad, type NombreRol } from '../../modulos/seguridad/servicios/tokens.js';
import { ProyectosServicio } from '../../modulos/pms/servicios/ProyectosServicio.js';
import { TareasServicio } from '../../modulos/pms/servicios/TareasServicio.js';
import type { EventoPms } from './eventos.js';

export interface AccesoPms {
  identidad(id: number): Promise<Identidad | null>;
  proyecto(id: number, actor: Identidad): Promise<void>;
  tarea(id: number, actor: Identidad): Promise<void>;
}
export function accesoPms(baseDatos: DataSource): AccesoPms {
  const proyectos = new ProyectosServicio(baseDatos);
  const tareas = new TareasServicio(baseDatos);
  return {
    async identidad(id) {
      const u = await baseDatos.getRepository(Usuario).findOne({ where: { id_usuario: id }, relations: { usuarioRoles: { rol: true } } });
      return u?.activo ? { id_usuario: u.id_usuario, correo: u.correo, roles: u.usuarioRoles.map(r => r.rol.nombre as NombreRol) } : null;
    },
    proyecto: (id, actor) => proyectos.verificarAcceso(id, actor),
    async tarea(id, actor) {
      const t = await tareas.obtener(id, actor);
      if (actor.roles.every(r => r === 'OPERATOR') && !t.asignados.some(a => a.id_usuario === actor.id_usuario)) throw new Error('Sin asignacion');
    }
  };
}
const sala = (id: number) => `proyecto:${id}`;
const idValido = (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
export function crearTiempoReal(http: HttpServer, c: Configuracion, acceso: AccesoPms) {
  const origenPermitido = (origen?: string) => !origen || c.origenesPermitidos.includes(origen);
  const io = new Server(http, {
    serveClient: false, maxHttpBufferSize: 16_384,
    cors: { origin: (origen, cb) => cb(null, origenPermitido(origen)) },
    allowRequest: (req, cb) => cb(null, origenPermitido(req.headers.origin))
  });
  io.use(async (socket, next) => {
    try {
      const token: unknown = socket.handshake.auth.token;
      if (typeof token !== 'string' || token.length > 8192) throw new Error('Token invalido');
      const carga = comprobarToken(token, 'access', c);
      if (!carga.exp || carga.exp * 1000 <= Date.now()) throw new Error('Token expirado');
      const id = Number(carga.sub);
      const actor = await acceso.identidad(id);
      if (!actor) throw new Error('Cuenta no disponible');
      socket.data.idUsuario = id;
      socket.data.expira = carga.exp * 1000;
      next();
    } catch { next(new Error('No autorizado')); }
  });
  async function identidad(socket: { data: Record<string, unknown> }) {
    const id = socket.data.idUsuario;
    const expira = socket.data.expira;
    if (!idValido(id) || typeof expira !== 'number' || expira <= Date.now()) return null;
    return acceso.identidad(id);
  }
  io.on('connection', socket => {
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, Number(socket.data.expira) - Date.now()));
    socket.once('disconnect', () => clearTimeout(timer));
    let enCurso = false;
    socket.on('project:join', async (id: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return;
      if (enCurso || !idValido(id) || socket.rooms.size >= 51) { ack({ ok: false }); return; }
      enCurso = true;
      try {
        const actor = await identidad(socket);
        if (!actor) { ack({ ok: false }); socket.disconnect(true); return; }
        await acceso.proyecto(id, actor);
        if (!socket.connected) return;
        await socket.join(sala(id));
        ack({ ok: true });
      } catch { ack({ ok: false }); }
      finally { enCurso = false; }
    });
    socket.on('project:leave', async (id: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return;
      if (!idValido(id)) { ack({ ok: false }); return; }
      try { await socket.leave(sala(id)); ack({ ok: true }); }
      catch { ack({ ok: false }); }
    });
  });
  async function publicar(evento: EventoPms) {
    const { tipo, ...datos } = evento;
    // Revalida permisos y vigencia antes de cada entrega; la sala no es una autorización permanente.
    const conexiones = await io.in(sala(evento.id_proyecto)).fetchSockets();
    await Promise.all(conexiones.map(async socket => {
      try {
        const actor = await identidad(socket);
        if (!actor) { socket.disconnect(true); return; }
        await acceso.proyecto(evento.id_proyecto, actor);
        if ('id_tarea' in evento) {
          try { await acceso.tarea(evento.id_tarea, actor); } catch { return; }
        }
        if (socket.rooms.has(sala(evento.id_proyecto))) socket.emit(tipo, datos);
      } catch { await socket.leave(sala(evento.id_proyecto)); }
    }));
  }
  return { publicar, cerrar: () => io.close() };
}
