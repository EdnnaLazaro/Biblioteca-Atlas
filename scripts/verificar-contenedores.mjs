/** Verifica el despliegue local con servicios y credenciales desechables. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { setTimeout as esperar } from 'node:timers/promises';
import { io } from 'socket.io-client';
import { PDFDocument } from 'pdf-lib';

const hex = () => randomBytes(24).toString('hex');
const proyecto = `atlas-iso-${randomBytes(6).toString('hex')}`;
const imagen = `${proyecto}:local`;
const original = readFileSync('.env');
const dir = mkdtempSync(join(tmpdir(),'atlas-iso-'));
const archivo = join(dir,'compose.env');
const reserva = createServer();
await new Promise((ok,fail)=>{reserva.once('error',fail);reserva.listen(0,'127.0.0.1',ok);});
const puerto = reserva.address().port;
await new Promise(ok=>reserva.close(ok));
const base = `http://127.0.0.1:${puerto}`;
const correo = 'admin@example.invalid';
const contrasena = `Aa1!${hex()}`;
const variables = {ATLAS_ISO_IMAGE:imagen,ATLAS_ISO_PORT:String(puerto),ATLAS_ISO_PG_PASSWORD:hex(),ATLAS_ISO_ACCESS:hex(),ATLAS_ISO_REFRESH:hex()};
writeFileSync(archivo,Object.entries(variables).map(([k,v])=>`${k}=${v}`).join('\n')+'\n',{mode:0o600});
const entorno={...process.env,...variables};
const prefijo=['compose','--env-file',archivo,'-p',proyecto,'-f','compose.aislado.yaml'];
function docker(args,{quiet=false,check=true}={}) {
  const r=spawnSync('docker',args,{env:entorno,stdio:quiet?'pipe':'inherit',encoding:'utf8',timeout:600000});
  if(check && (r.error||r.status!==0)) throw Error(`Docker: ${args[0]} fallo (${r.status??r.error?.code})`);
  return r;
}
const compose=(args,opts)=>docker([...prefijo,...args],opts);
let iniciado=false, socket;
async function http(ruta,{method='GET',token,body,status=200}={}) {
  const r=await fetch(base+ruta,{method,headers:{'X-Atlas-Contrato':'legacy',...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(5000)});
  assert.equal(r.status,status,`${method} ${ruta}`); return r;
}
try {
  docker(['info'],{quiet:true});
  const check=compose(['config','--quiet'],{quiet:true});
  assert.equal(check.status,0);
  iniciado=true;
  compose(['build','api']);
  compose(['up','-d','nginx','reportes']);
  for(let i=0;;i++){
    try { await http('/api/health'); break; }
    catch(e){if(i===39)throw e;await esperar(1000);}
  }
  console.log('API, PostgreSQL, Redis y Nginx: OK');
  // La cuenta sintética se crea exclusivamente en el servicio postgres del proyecto aleatorio.
  // Las credenciales no se imprimen en la consola.
  compose(['run','--rm','--no-deps','-e',`BOOTSTRAP_ADMIN_EMAIL=${correo}`,'-e','BOOTSTRAP_ADMIN_NAME=Administrador de prueba','-e',`BOOTSTRAP_ADMIN_PASSWORD=${contrasena}`,'api','node','dist/base-datos/scripts/inicializar-administrador.js'],{quiet:true});
  const login=await (await http('/api/auth/login',{method:'POST',body:{correo,password: contrasena}})).json();
  const token=login.tokens.accessToken; assert.ok(token);
  console.log('Inicio de sesion con cuenta sintetica: OK');
  const alta=await (await http('/api/reportes/pdf',{method:'POST',token,body:{tipo:'biblioteca'},status:202})).json();
  assert.ok(Number.isInteger(alta.id_reporte));
  for(let i=0;;i++){
    const estado=await (await http(`/api/reportes/pdf/${alta.id_reporte}`,{token})).json();
    if(estado.estado==='GENERADO')break;
    assert.notEqual(estado.estado,'FALLIDO');if(i===39)throw Error('PDF no disponible');await esperar(1000);
  }
  const pdf=await http(`/api/reportes/pdf/${alta.id_reporte}/archivo`,{token});
  assert.match(pdf.headers.get('content-type'),/application\/pdf/);
  assert.ok((await PDFDocument.load(await pdf.arrayBuffer())).getPageCount()>0);
  console.log('Procesador PDF independiente, persistencia y descarga por Nginx: OK');
  socket=io(base,{auth:{token},transports:['websocket'],autoConnect:false,reconnection:false,timeout:4000});
  await new Promise((ok,fail)=>{const t=setTimeout(()=>fail(Error('WebSocket timeout')),5000);socket.once('connect',()=>{clearTimeout(t);ok();});socket.once('connect_error',e=>{clearTimeout(t);fail(e);});socket.connect();});
  assert.equal(socket.connected,true);
  assert.deepEqual(await socket.timeout(3000).emitWithAck('project:join',2147483647),{ok:false});
  console.log('WebSocket a traves de Nginx, JWT y rechazo de sala inexistente: OK');
} finally {
  socket?.disconnect();
  let limpio=true;
  if(iniciado){
    const r=compose(['down','--volumes','--remove-orphans'],{check:false});limpio=r.status===0&&!r.error;
    docker(['image','rm',imagen],{quiet:true,check:false});
  }
  rmSync(dir,{recursive:true,force:true});
  assert.deepEqual(readFileSync('.env'),original,'Configuracion original modificada');
  if(!limpio)throw Error(`No se pudo limpiar el proyecto temporal ${proyecto}`);
}
console.log('DESPLIEGUE LOCAL AISLADO VERIFICADO; CONFIGURACION ORIGINAL INTACTA');
