/** Resuelve consultas e indicadores PMS con caché delimitada por identidad y alcance. */
import type { DataSource } from 'typeorm';
import type { RequestHandler, Response } from 'express';
import type { Identidad } from '../../seguridad/servicios/tokens.js';
import { identidadRequerida } from '../../seguridad/intermediarios/autenticacion.js';
import { idProyectoDto, listarProyectosDto } from '../dtos/proyectos.dto.js';
import { listarTareasDto } from '../dtos/tareas.dto.js';
import { ProyectosServicio } from './ProyectosServicio.js';
import { TareasServicio } from './TareasServicio.js';
import { CachePms } from '../../../compartido/cache/cache.js';
import { z } from 'zod';
const admin = (a:Identidad) => a.roles.some(r=>r==='ADMIN'||r==='SUPER_ADMIN');
const alcance = `(p.eliminado_en IS NULL AND ($1::boolean OR p.id_responsable = $2 OR EXISTS (SELECT 1 FROM miembros_proyecto mp WHERE mp.id_proyecto=p.id_proyecto AND mp.id_usuario=$2)))`;
export class LecturasCachePms {
  constructor(private db:DataSource, private cache:CachePms, private p:ProyectosServicio, private t:TareasServicio) {}
  private async contexto(a:Identidad, filtros:unknown, id?:number) {
    // La autenticación ya comprobó cuenta y roles en PostgreSQL. Se revalida el alcance de los recursos.
    if(id!==undefined) await this.p.verificarAcceso(id,a);
    const visibles = id!==undefined ? [id] : admin(a) ? 'todos' : (await this.db.query(`SELECT p.id_proyecto FROM proyectos p WHERE ${alcance} ORDER BY p.id_proyecto`,[false,a.id_usuario]) as {id_proyecto:number}[]).map(x=>x.id_proyecto);
    return {usuario:a.id_usuario,roles:[...a.roles].sort(),visibles,filtros};
  }
  private async responder<T>(res:Response,ruta:string,ctx:unknown,cargar:()=>Promise<T>) {
    const r=await this.cache.leer(ruta,ctx,cargar);
    res.set('X-Atlas-Cache',r.estado);
    res.json(r.datos);
  }
  listar:RequestHandler=async(req,res)=>{
    const a=identidadRequerida(req), f=listarProyectosDto.parse(req.query);
    await this.responder(res,'projects',await this.contexto(a,f),()=>this.p.listar(f,a));
  };
  detalle:RequestHandler=async(req,res)=>{
    const a=identidadRequerida(req), id=idProyectoDto.parse(req.params.id);
    await this.responder(res,'project',await this.contexto(a,id,id),()=>this.p.obtener(id,a));
  };
  tareas:RequestHandler=async(req,res)=>{
    const a=identidadRequerida(req), id=idProyectoDto.parse(req.params.id), f=listarTareasDto.parse(req.query);
    await this.responder(res,'tasks',await this.contexto(a,f,id),()=>this.t.listar(f,a));
  };
  private async conteos(a:Identidad,id:number|null) {
    const [r]=await this.db.query(`WITH visibles AS (SELECT p.id_proyecto,p.estado FROM proyectos p WHERE ${alcance} AND ($3::integer IS NULL OR p.id_proyecto=$3))
      SELECT (SELECT count(*)::int FROM visibles) AS proyectos,
      (SELECT count(*)::int FROM visibles WHERE estado='COMPLETED') AS proyectos_completados,
      count(t.id_tarea)::int AS tareas,
      count(t.id_tarea) FILTER (WHERE t.estado='TODO')::int AS pendientes,
      count(t.id_tarea) FILTER (WHERE t.estado='IN_PROGRESS')::int AS en_progreso,
      count(t.id_tarea) FILTER (WHERE t.estado='IN_REVIEW')::int AS en_revision,
      count(t.id_tarea) FILTER (WHERE t.estado='DONE')::int AS completadas
      FROM visibles v LEFT JOIN tareas t ON t.id_proyecto=v.id_proyecto AND t.eliminado_en IS NULL`,[admin(a),a.id_usuario,id]) as {proyectos:number;proyectos_completados:number;tareas:number;pendientes:number;en_progreso:number;en_revision:number;completadas:number}[];
    return {...r, avance_porcentaje:r.tareas?Math.round(r.completadas/r.tareas*100):0};
  }
  dashboard:RequestHandler=async(req,res)=>{
    z.strictObject({}).parse(req.query);
    const a=identidadRequerida(req),id=idProyectoDto.parse(req.params.id);
    await this.responder(res,'dashboard',await this.contexto(a,id,id),async()=>({id_proyecto:id,...await this.conteos(a,id)}));
  };
  metricas:RequestHandler=async(req,res)=>{
    z.strictObject({}).parse(req.query);
    const a=identidadRequerida(req);
    await this.responder(res,'metrics',await this.contexto(a,null),()=>this.conteos(a,null));
  };
}
