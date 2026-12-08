import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { io } from 'socket.io-client';
import { crearTiempoReal } from '../dist/compartido/tiempo-real/socket.js';
import { emitirToken } from '../dist/modulos/seguridad/servicios/tokens.js';
import { publicarEvento } from '../dist/compartido/tiempo-real/eventos.js';
import { TareasControlador } from '../dist/modulos/pms/controladores/TareasControlador.js';
import { ProyectosControlador } from '../dist/modulos/pms/controladores/ProyectosControlador.js';

const c = { secretoAcceso: 'a'.repeat(48), secretoRenovacion: 'b'.repeat(48), emisor: 'atlas-pruebas', audiencia: 'atlas-api-pruebas', origenesPermitidos: ['http://localhost:3000'] };
const actor = id => ({ id_usuario:id, correo:`u${id}@example.invalid`, roles:['MANAGER'] });
const activos = new Set([1,2,3]);
const miembros = new Set([1,2]);
const acceso = {
  identidad: async id => activos.has(id) ? actor(id) : null,
  proyecto: async (id,u) => { if (id !== 10 || !miembros.has(u.id_usuario)) throw Error('denegado'); },
  tarea: async (_id,u) => { if(u.id_usuario===2) throw Error('sin tarea'); }
};
const http = createServer();
const ws = crearTiempoReal(http,c,acceso);
await new Promise(resolve => http.listen(0,'127.0.0.1',resolve));
const url = `http://127.0.0.1:${http.address().port}`;
const conexiones=[];
function cliente(token, origin) {
  const s=io(url,{autoConnect:false,forceNew:true,reconnection:false,timeout:2000,transports:['websocket'],auth:{token},...(origin ? {extraHeaders:{Origin:origin}} : {})});
  conexiones.push(s); return s;
}
function conectar(s, esperado=true) {
  return new Promise((resolve,reject) => {
    const timer=setTimeout(()=>reject(Error('Tiempo de conexion agotado')),3000);
    s.once('connect',()=>{clearTimeout(timer); esperado?resolve():reject(Error('Conexion no autorizada'));});
    s.once('connect_error',e=>{clearTimeout(timer); esperado?reject(e):resolve();});
    s.connect();
  });
}
const join=(s,id)=>s.timeout(2000).emitWithAck('project:join',id);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const eventos=[];
try {
  await conectar(cliente('invalido'),false);
  await conectar(cliente(emitirToken('refresh',actor(1),c)),false);
  await conectar(cliente(emitirToken('access',actor(4),c)),false);
  await conectar(cliente(emitirToken('access',actor(1),c),'https://no-permitido.example'),false);
  console.log('JWT invalido, refresh, cuenta inactiva y origen rechazados: OK');
  const a=cliente(emitirToken('access',actor(1),c));
  const b=cliente(emitirToken('access',actor(2),c));
  const fuera=cliente(emitirToken('access',actor(3),c));
  await Promise.all([conectar(a),conectar(b),conectar(fuera)]);
  assert.deepEqual(await join(a,10),{ok:true});
  assert.deepEqual(await join(b,10),{ok:true});
  assert.deepEqual(await join(fuera,10),{ok:false});
  assert.deepEqual(await join(a,'10'),{ok:false});
  assert.deepEqual(await join(a,11),{ok:false});
  assert.deepEqual(await a.timeout(2000).emitWithAck('project:leave',10),{ok:true});
  assert.deepEqual(await join(a,10),{ok:true});
  console.log('Salas por proyecto y autorizacion: OK');
  for(const [s,quien] of [[a,'a'],[b,'b'],[fuera,'fuera']]) for(const tipo of ['task:created','task:status_updated','project:member_added']) s.on(tipo,d=>eventos.push({quien,tipo,d}));
  await ws.publicar({tipo:'task:created',id_proyecto:10,id_tarea:20,estado:'TODO'});
  await ws.publicar({tipo:'task:status_updated',id_proyecto:10,id_tarea:20,estado:'DONE'});
  await ws.publicar({tipo:'project:member_added',id_proyecto:10,id_usuario:3});
  await delay(150);
  assert.deepEqual(eventos.filter(e=>e.quien==='a').map(e=>e.tipo),['task:created','task:status_updated','project:member_added']);
  assert.deepEqual(eventos.filter(e=>e.quien==='b').map(e=>e.tipo),['project:member_added']);
  assert.equal(eventos.filter(e=>e.quien==='fuera').length,0);
  miembros.delete(2); activos.delete(1);
  await ws.publicar({tipo:'project:member_added',id_proyecto:10,id_usuario:3});
  await delay(100);
  assert.equal(eventos.length,4);
  console.log('Tres eventos, aislamiento y revocacion de permisos: OK');
  const publicados=[];
  const publicar=async e=>{publicados.push(e);};
  const res={status(){return this;},json(){return this;}};
  const req={identidad:actor(1),params:{id:'20'},body:{estado:'DONE'}};
  const tareas=new TareasControlador({crear:async()=>({id_proyecto:10,id_tarea:20,estado:'TODO'}),cambiarEstado:async()=>({id_proyecto:10,id_tarea:20,estado:'DONE',estado_anterior:'TODO'})},publicar);
  await tareas.crear({...req,body:{id_proyecto:10,titulo:'Tarea de prueba'}},res);
  await tareas.cambiarEstado(req,res);
  await delay(0);
  assert.equal(publicados[0].tipo,'task:created');
  assert.equal(publicados[1].tipo,'task:status_updated');
  const proyectos=new ProyectosControlador({agregarMiembro:async()=>({id_proyecto:10,id_usuario:3})},publicar);
  await proyectos.agregarMiembro({...req,params:{id:'10'},body:{correo:'u3@example.invalid'}},res);
  await delay(0);
  assert.equal(publicados[2].tipo,'project:member_added');
  const rechazo=new TareasControlador({cambiarEstado:async()=>{throw Error('rechazo');}},publicar);
  await assert.rejects(()=>rechazo.cambiarEstado(req,res));
  await delay(0);
  assert.equal(publicados.length,3);
  publicarEvento(async()=>{throw Error('desconexion');},{tipo:'task:created',id_proyecto:10,id_tarea:20,estado:'TODO'});
  await delay(0);
  console.log('Publicacion posterior a operacion y rechazo sin evento: OK');
  console.log('WEBSOCKETS VERIFICADOS: JWT DE PRUEBA, SIN POSTGRESQL');
} finally { for(const s of conexiones) s.disconnect(); await ws.cerrar(); }
