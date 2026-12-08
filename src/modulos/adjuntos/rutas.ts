/** Gestiona carga, consulta, descarga y baja lógica de archivos privados por recurso. */
import express, { Router, type RequestHandler } from 'express';
import type { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { z } from 'zod';
import { identidadRequerida, rolesPermitidos } from '../seguridad/intermediarios/autenticacion.js';
import { ProyectosServicio } from '../pms/servicios/ProyectosServicio.js';
import { TareasServicio } from '../pms/servicios/TareasServicio.js';
import { ErrorAplicacion, errorProhibido } from '../../compartido/errores/ErrorAplicacion.js';
import { asincrono } from '../../compartido/utilidades/manejador-asincrono.js';
import { validarArchivo, LIMITE } from './validacion.js';
const idDto = z.coerce.number().int().positive().max(2147483647);
const tipoDto = z.enum(['proyecto','tarea']);
const metadatos = 'id_archivo,id_usuario,nombre_archivo,tipo_mime,tamano_bytes,fecha_creacion';
const noExiste = () => new ErrorAplicacion(404,'Adjunto no encontrado','Archivo no disponible');
export function rutasAdjuntos(baseDatos: DataSource, proteger: RequestHandler) {
  const r = Router();
  const carpeta = resolve(process.env.ATLAS_ARCHIVOS_DIR || 'storage/adjuntos');
  const proyectos = new ProyectosServicio(baseDatos), tareas = new TareasServicio(baseDatos);
  r.use(proteger, rolesPermitidos('SUPER_ADMIN','ADMIN','MANAGER','OPERATOR','AUDITOR'));
  async function permiso(tipo: 'proyecto'|'tarea', id: number, actor: ReturnType<typeof identidadRequerida>) {
    if (tipo === 'proyecto') { const p = await proyectos.obtener(id,actor); return { gestionar: p.puede_editar, escribir: p.puede_editar && p.estado !== 'COMPLETED' }; }
    const t = await tareas.obtener(id,actor); return { gestionar: t.puede_editar, escribir: t.puede_cambiar_estado && t.estado_proyecto !== 'COMPLETED' };
  }
  const raw = express.raw({type: () => true, limit: LIMITE, inflate: false});
  r.get('/:tipo/:id', asincrono(async (req,res) => {
    const tipo = tipoDto.parse(req.params.tipo), id = idDto.parse(req.params.id), actor = identidadRequerida(req);
    const p = await permiso(tipo,id,actor);
    const datos = await baseDatos.query(`SELECT ${metadatos} FROM archivos_adjuntos WHERE id_${tipo}=$1 AND eliminado_en IS NULL ORDER BY id_archivo DESC`,[id]);
    res.json({ puede_subir: p.escribir, datos: datos.map((a: {id_usuario:number}) => ({...a, puede_eliminar: p.gestionar || (p.escribir && a.id_usuario === actor.id_usuario)})) });
  }));
  r.post('/:tipo/:id', asincrono(async (req,_res,next) => {
    if (!(await permiso(tipoDto.parse(req.params.tipo),idDto.parse(req.params.id),identidadRequerida(req))).escribir) throw errorProhibido();
    next();
  }), (req,res,next) => raw(req,res,(err?: {status?:number}) => next(err ? new ErrorAplicacion(err.status === 413 ? 413 : 400,'Carga inválida','Archivo demasiado grande o cuerpo inválido') : undefined)), asincrono(async (req,res) => {
    const tipo = tipoDto.parse(req.params.tipo), id = idDto.parse(req.params.id), actor = identidadRequerida(req);
    if (!(await permiso(tipo,id,actor)).escribir) throw errorProhibido();
    let nombre: string; try { nombre = decodeURIComponent(req.header('x-nombre-archivo') || ''); } catch { throw new ErrorAplicacion(400,'Nombre inválido','Codificación inválida'); }
    const mime = req.header('content-type') || '';
    validarArchivo(nombre,mime,req.body);
    const clave = randomUUID(); await mkdir(carpeta,{recursive:true,mode:0o700});
    const ruta = join(carpeta,clave); await writeFile(ruta,req.body,{flag:'wx',mode:0o600});
    try {
      const a = await baseDatos.transaction(async m => {
        const [fila] = await m.query(`INSERT INTO archivos_adjuntos(id_usuario,nombre_archivo,tipo_mime,tamano_bytes,id_${tipo},ruta_almacenamiento) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${metadatos}`,[actor.id_usuario,nombre,mime,req.body.length,id,clave]);
        await m.query('INSERT INTO auditoria(id_usuario,accion,entidad,id_entidad,detalle) VALUES ($1,$2,$3,$4,$5)',[actor.id_usuario,'CREAR_ADJUNTO','archivos_adjuntos',fila.id_archivo,JSON.stringify({tipo,id,nombre})]); return fila;
      }); res.status(201).json(a);
    } catch(e) { await unlink(ruta).catch(()=>{}); throw e; }
  }));
  async function archivo(id: number, actor: ReturnType<typeof identidadRequerida>) {
    const [a] = await baseDatos.query('SELECT * FROM archivos_adjuntos WHERE id_archivo=$1 AND eliminado_en IS NULL',[id]);
    if (!a) throw noExiste();
    const p = await permiso(a.id_tarea !== null ? 'tarea':'proyecto',a.id_tarea ?? a.id_proyecto,actor);
    return {a,p};
  }
  r.get('/:id/descarga/archivo', asincrono(async (req,res) => {
    const {a} = await archivo(idDto.parse(req.params.id),identidadRequerida(req));
    const datos = await readFile(join(carpeta,a.ruta_almacenamiento)).catch(()=>{throw noExiste();});
    res.set('Cache-Control','no-store').attachment(a.nombre_archivo).type('application/octet-stream').send(datos);
  }));
  r.delete('/:id', asincrono(async (req,res) => {
    const actor = identidadRequerida(req), id = idDto.parse(req.params.id), {a,p} = await archivo(id,actor);
    if (!(p.gestionar || (p.escribir && a.id_usuario === actor.id_usuario))) throw errorProhibido();
    await baseDatos.transaction(async m => {
      const filas = await m.query('UPDATE archivos_adjuntos SET eliminado_en=now() WHERE id_archivo=$1 AND eliminado_en IS NULL RETURNING id_archivo',[id]);
      if (!filas[0]?.length) throw noExiste();
      await m.query('INSERT INTO auditoria(id_usuario,accion,entidad,id_entidad,detalle) VALUES ($1,$2,$3,$4,$5)',[actor.id_usuario,'ELIMINAR_ADJUNTO','archivos_adjuntos',id,JSON.stringify({nombre:a.nombre_archivo})]);
    }); res.status(204).end();
  }));
  return r;
}
