import type { LecturasCachePms } from '../servicios/LecturasCachePms.js';
import { ErrorAplicacion } from '../../../compartido/errores/ErrorAplicacion.js';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { rolesPermitidos } from '../../seguridad/intermediarios/autenticacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';
import { estadoProyectoDto, idProyectoDto } from '../dtos/proyectos.dto.js';
import { estadoTareaDto } from '../dtos/tareas.dto.js';
import type { ProyectosControlador } from '../controladores/ProyectosControlador.js';
import type { TareasControlador } from '../controladores/TareasControlador.js';

const nombre = z.string().trim().min(5).max(180);
const proyectoCompleto = z.strictObject({ nombre, descripcion: z.string().trim().max(3000).nullable(),
  fecha_inicio: z.iso.date().nullable(), fecha_fin: z.iso.date().nullable(), estado: estadoProyectoDto });
const pag = { page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(50).optional(), pagina: z.coerce.number().int().min(1).optional(), limite: z.coerce.number().int().min(1).max(50).optional() };
function paginacion(q: {page?:number;limit?:number;pagina?:number;limite?:number}) {
  if ((q.page !== undefined && q.pagina !== undefined && q.page !== q.pagina) || (q.limit !== undefined && q.limite !== undefined && q.limit !== q.limite)) throw new ErrorAplicacion(400,'Paginación inconsistente','No combines valores distintos para la misma opción');
  return {pagina:String(q.page ?? q.pagina ?? 1),limite:String(q.limit ?? q.limite ?? 10)};
}
const consultaProyectos = z.strictObject({...pag, status: estadoProyectoDto.optional(), estado: estadoProyectoDto.optional(), buscar: z.string().trim().max(120).optional()});
const consultaTareas = z.strictObject({...pag, status: estadoTareaDto.optional(), estado: estadoTareaDto.optional()});
const cambioEstado = z.strictObject({ status: estadoTareaDto });

export function rutasContratoPms(p: ProyectosControlador, t: TareasControlador, proteger: RequestHandler, lecturas: LecturasCachePms) {
  const r = Router();
  const leer = rolesPermitidos('SUPER_ADMIN','ADMIN','MANAGER','OPERATOR','AUDITOR');
  const gestionar = rolesPermitidos('SUPER_ADMIN','ADMIN','MANAGER');
  r.get('/projects', proteger, leer, (req,_res,next) => {
    const q = consultaProyectos.parse(req.query);
    if (q.status && q.estado && q.status !== q.estado) throw new ErrorAplicacion(400,'Filtro inconsistente','Indica un solo estado');
    req.query = { ...paginacion(q), ...((q.status ?? q.estado) ? {estado:q.status ?? q.estado} : {}), ...(q.buscar !== undefined ? {buscar:q.buscar} : {}) }; next();
  }, asincrono(lecturas.listar));
  r.get('/projects/:id', proteger, leer, asincrono(lecturas.detalle));
  r.get('/projects/:id/dashboard', proteger, leer, asincrono(lecturas.dashboard));
  r.get('/metrics', proteger, leer, asincrono(lecturas.metricas));
  r.post('/projects', proteger, gestionar, (req,_res,next) => { nombre.parse(req.body?.nombre); next(); }, asincrono(p.crear));
  r.put('/projects/:id', proteger, gestionar, (req,_res,next) => { req.body = proyectoCompleto.parse(req.body); next(); }, asincrono(p.editar));
  r.get('/projects/:id/tasks', proteger, leer, (req,_res,next) => {
    const q = consultaTareas.parse(req.query);
    if (q.status && q.estado && q.status !== q.estado) throw new ErrorAplicacion(400,'Filtro inconsistente','Indica un solo estado');
    req.query = { id_proyecto:String(idProyectoDto.parse(req.params.id)), ...paginacion(q), ...((q.status ?? q.estado) ? {estado:q.status ?? q.estado} : {}) }; next();
  }, asincrono(lecturas.tareas));
  r.post('/projects/:id/tasks', proteger, gestionar, (req,_res,next) => {
    const id = idProyectoDto.parse(req.params.id);
    const cuerpo = z.object({id_proyecto: idProyectoDto.optional()}).passthrough().parse(req.body);
    if (cuerpo.id_proyecto !== undefined && cuerpo.id_proyecto !== id) { throw new ErrorAplicacion(400,'Proyecto inconsistente','El proyecto del cuerpo no coincide con la ruta'); }
    req.body = {...cuerpo,id_proyecto:id}; next();
  }, asincrono(t.crear));
  r.patch('/tasks/:id/status', proteger, rolesPermitidos('SUPER_ADMIN','ADMIN','MANAGER','OPERATOR'), (req,_res,next) => { req.body = {estado:cambioEstado.parse(req.body).status}; next(); }, asincrono(t.cambiarEstado));
  return r;
}
