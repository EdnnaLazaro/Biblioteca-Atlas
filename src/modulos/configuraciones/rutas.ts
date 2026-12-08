/** Consulta y actualiza preferencias generales del sistema. */
import { Router, type RequestHandler } from 'express';
import type { DataSource, EntityManager } from 'typeorm';
import { z } from 'zod';
import { asincrono } from '../../compartido/utilidades/manejador-asincrono.js';
import { identidadRequerida, rolesPermitidos } from '../seguridad/intermediarios/autenticacion.js';
import { auditar } from '../seguridad/servicios/auditoria.js';
export const configuracionDto = z.object({
  mensaje_bienvenida: z.string().trim().min(1).max(180),
  intervalo_notificaciones: z.number().int().min(30).max(300)
}).strict();
async function leer(m: EntityManager) {
  const filas: {clave:string;valor:string}[] = await m.query('SELECT clave, valor FROM configuraciones');
  const valores = Object.fromEntries(filas.map(f=>[f.clave,f.valor]));
  return configuracionDto.parse({mensaje_bienvenida: valores.mensaje_bienvenida, intervalo_notificaciones:Number(valores.intervalo_notificaciones)});
}
export function rutasConfiguraciones(baseDatos: DataSource, proteger: RequestHandler) {
  const r=Router(); r.use(proteger);
  r.get('/', asincrono(async (_req,res)=>{res.json(await leer(baseDatos.manager));}));
  r.put('/',rolesPermitidos('ADMIN','SUPER_ADMIN'),asincrono(async(req,res)=>{
    const datos=configuracionDto.parse(req.body), actor=identidadRequerida(req);
    const resultado=await baseDatos.transaction(async m=>{
      await m.query('SELECT id_configuracion FROM configuraciones ORDER BY id_configuracion FOR UPDATE');
      const anterior=await leer(m);
      for(const clave of ['mensaje_bienvenida','intervalo_notificaciones'] as const){
        if(anterior[clave]===datos[clave]) continue;
        const [fila]=await m.query('SELECT id_configuracion FROM configuraciones WHERE clave=$1',[clave]);
        await m.query('UPDATE configuraciones SET valor=$1,id_usuario=$2,fecha_actualizacion=now() WHERE clave=$3',[String(datos[clave]),actor.id_usuario,clave]);
        await auditar(m,actor.id_usuario,'CONFIGURACION_ACTUALIZADA','configuraciones',fila.id_configuracion,{clave,anterior:anterior[clave],nuevo:datos[clave]});
      }
      return datos;
    }); res.json(resultado);
  })); return r;
}
