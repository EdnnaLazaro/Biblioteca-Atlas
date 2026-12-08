/** Prueba HTTP, PostgreSQL y BullMQ con una base temporal y prefijo exclusivos. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import request from 'supertest';
import { PDFDocument } from 'pdf-lib';
import { crearFuenteDatos } from '../dist/base-datos/fuente-datos.js';
import { crearAplicacion } from '../dist/aplicacion.js';
import { Usuario } from '../dist/base-datos/entidades/Usuario.js';
import { UsuarioRol } from '../dist/base-datos/entidades/UsuarioRol.js';
import { Rol } from '../dist/base-datos/entidades/Rol.js';
import { emitirToken } from '../dist/modulos/seguridad/servicios/tokens.js';
import { ReportesGeneradosServicio } from '../dist/modulos/reportes/servicios/ReportesGeneradosServicio.js';
import { crearDespachoReportes } from '../dist/compartido/colas/despacho-reportes.js';
import { crearProcesadorReportes } from '../dist/compartido/colas/reportes.js';
import { crearColas } from '../dist/compartido/colas/colas.js';
const url = process.env.ATLAS_REPORT_TEST_URL;
assert.ok(url);
const u = new URL(url);
assert.equal(u.hostname,'127.0.0.1'); assert.equal(u.port,'55433'); assert.equal(u.pathname,'/atlas_reportes_test');
const c = { entorno:'test', puerto:3000, urlBaseDatos:url, secretoAcceso:'acceso0123456789abcdefghijklmnopqrstuv', secretoRenovacion:'renovar0123456789abcdefghijklmnopqrst', emisor:'atlas-test', audiencia:'atlas-api-test', rondasBcrypt:10, dominiosInstitucionales:['atlas.edu.mx'], origenesPermitidos:['http://localhost:3000'] };
const baseDatos=crearFuenteDatos(c);
const prefijo=`atlas-prueba-persistencia-${randomUUID()}`;
const conn={host:'127.0.0.1',port:6380,maxRetriesPerRequest:1};
const colas=crearColas(conn,prefijo);
const limite=setTimeout(()=>{console.error('Tiempo de prueba agotado');process.exit(1);},90000);
let procesador,despacho;
const error=()=>console.error('Error de conexion en prueba');
colas.correo.on('error',error); colas.reportes.on('error',error);
try {
  await baseDatos.initialize();
  await baseDatos.runMigrations({transaction:'all'});
  assert.equal(await baseDatos.showMigrations(),false);
  console.log('Migracion aditiva en PostgreSQL temporal: OK');
  async function cuenta(nombre,rol) {
    const repo=baseDatos.getRepository(Usuario);
    const usuario=await repo.save(repo.create({nombre,correo:`${nombre}@atlas.edu.mx`,password_hash:'HASH_TEST',activo:true}));
    const r=await baseDatos.getRepository(Rol).findOneByOrFail({nombre:rol});
    await baseDatos.getRepository(UsuarioRol).save({id_usuario:usuario.id_usuario,id_rol:r.id_rol});
    return {usuario,token:emitirToken('access',{id_usuario:usuario.id_usuario,correo:usuario.correo,roles:[rol]},c)};
  }
  const a=await cuenta('reportes-admin','ADMIN'), b=await cuenta('reportes-auditor','AUDITOR'), op=await cuenta('reportes-operador','OPERATOR');
  const aplicacion=crearAplicacion(baseDatos,c,undefined,undefined,true);
  const base='/api/reportes/pdf';
  const auth=(r,token)=>r.set('Authorization',`Bearer ${token}`).set('X-Atlas-Contrato','legacy');
  const cuerpo={tipo:'biblioteca',filtros:{fecha_desde:'2026-01-01',fecha_hasta:'2026-01-31'}};
  assert.equal((await request(aplicacion).post(base).send(cuerpo)).status,401);
  assert.equal((await auth(request(aplicacion).post(base),op.token).send(cuerpo)).status,403);
  assert.equal((await auth(request(aplicacion).post(base),a.token).send({tipo:'otro'})).status,400);
  const alta=await auth(request(aplicacion).post(base),a.token).send(cuerpo);
  assert.equal(alta.status,202); assert.equal(alta.body.estado,'PENDIENTE');
  const id=alta.body.id_reporte;
  assert.ok(Number.isInteger(id));
  assert.equal((await auth(request(aplicacion).get(`${base}/${id}`),b.token)).status,404);
  assert.equal((await auth(request(aplicacion).get(`${base}/${id}/archivo`),a.token)).status,409);
  console.log('Solicitud y autorizacion por propietario: OK');
  const servicio=new ReportesGeneradosServicio(baseDatos);
  procesador=crearProcesadorReportes({...conn,maxRetriesPerRequest:null},servicio,prefijo);
  despacho=crearDespachoReportes(conn,servicio,prefijo);
  await procesador.waitUntilReady();
  await despacho.despachar(); await despacho.despachar();
  async function estado(id,esperado,token) {
    for(let n=0;n<60;n++) {
      await despacho.despachar();
      const r=await auth(request(aplicacion).get(`${base}/${id}`),token);
      assert.equal(r.status,200);
      if(r.body.estado===esperado) return;
      await esperar(250);
    }
    throw new Error(`Estado esperado no alcanzado: ${esperado}`);
  }
  await estado(id,'GENERADO',a.token);
  const pdf=await auth(request(aplicacion).get(`${base}/${id}/archivo`),a.token).buffer(true).parse((res,cb)=>{const partes=[];res.on('data',p=>partes.push(p));res.on('end',()=>cb(null,Buffer.concat(partes)));res.on('error',cb);});
  assert.equal(pdf.status,200); assert.match(pdf.headers['content-type'],/application\/pdf/); assert.ok((await PDFDocument.load(pdf.body)).getPageCount()>0);
  assert.equal((await auth(request(aplicacion).get(`${base}/${id}/archivo`),b.token)).status,404);
  assert.equal((await colas.reportes.getJob(`reporte-${id}`)).attemptsMade,1);
  console.log('PDF durable y descarga privada: OK');
  const r=await auth(request(aplicacion).post(base),b.token).send({tipo:'pms'}); assert.equal(r.status,202);
  await baseDatos.getRepository(Usuario).update(b.usuario.id_usuario,{activo:false});
  // Se consulta el estado directamente porque la cuenta desactivada ya no puede autenticarse.
  for(let n=0;n<60;n++){await despacho.despachar();if((await servicio.consultar(b.usuario.id_usuario,r.body.id_reporte)).estado==='FALLIDO')break;await esperar(250);}
  assert.equal((await servicio.consultar(b.usuario.id_usuario,r.body.id_reporte)).estado,'FALLIDO');
  console.log('Fallo terminal y estado durable: OK');
  console.log('REPORTES PERSISTENTES Y API VERIFICADOS EN ENTORNO AISLADO');
} finally {
  try { await despacho?.cerrar(); await procesador?.close(); await colas.reportes.obliterate({force:true}); await colas.correo.obliterate({force:true}); }
  finally { await colas.cerrar(); if(baseDatos.isInitialized) await baseDatos.destroy(); clearTimeout(limite); }
}
