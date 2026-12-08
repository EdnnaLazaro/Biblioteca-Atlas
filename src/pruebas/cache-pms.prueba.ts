import { describe,it } from 'mocha';
import { expect } from 'chai';
import express from 'express';
import request from 'supertest';
import { CachePms, invalidarEscriturasPms, type AlmacenCache } from '../compartido/cache/cache.js';
function memoria() {
  const claves=new Map<string,string>(); let disponible=true; let ttl=0;
  const almacen:AlmacenCache={get:async k=>claves.get(k)??null,set:async(k,v,t)=>{claves.set(k,v);ttl=t;},disponible:()=>disponible,cerrar:async()=>{}};
  return {almacen,claves,caer:()=>{disponible=false;},volver:()=>{disponible=true;},ttl:()=>ttl};
}
describe('caché PMS',()=>{
  it('produce MISS/HIT y conserva TTL',async()=>{
    const m=memoria(), c=new CachePms(m.almacen,120);let llamadas=0;
    const cargar=async()=>++llamadas;
    expect(await c.leer('projects',{usuario:1},cargar)).to.deep.equal({datos:1,estado:'MISS'});
    expect(await c.leer('projects',{usuario:1},cargar)).to.deep.equal({datos:1,estado:'HIT'});
    expect(m.ttl()).to.equal(120);expect(llamadas).to.equal(1);
  });
  it('aísla cuentas, roles, filtros, recursos y alcance de membresía',async()=>{
    const m=memoria(), c=new CachePms(m.almacen);let n=0;const cargar=async()=>++n;
    const base={usuario:1,roles:['OPERATOR'],visibles:[1,2],filtros:{pagina:1}};
    for(const contexto of [base,{...base,usuario:2},{...base,roles:['ADMIN']},{...base,visibles:[1]},{...base,filtros:{pagina:2}}])
      expect((await c.leer('projects',contexto,cargar)).estado).to.equal('MISS');
    expect((await c.leer('metrics',base,cargar)).estado).to.equal('MISS');
    expect(n).to.equal(6);
  });
  it('invalida escrituras exitosas por alias, no errores ni otros dominios',async()=>{
    const m=memoria(), c=new CachePms(m.almacen);const a=express();let n=0;
    a.use('/api',invalidarEscriturasPms(c));
    a.post('/api/tasks/1',(_q,r)=>{r.json({ok:true});});
    a.post('/api/proyectos/1',(_q,r)=>{r.status(403).json({error:true});});
    a.post('/api/libros',(_q,r)=>{r.json({ok:true});});
    const leer=()=>c.leer('metrics',1,async()=>++n);
    await leer();await request(a).post('/api/proyectos/1');await request(a).post('/api/libros');
    expect((await leer()).estado).to.equal('HIT');await request(a).post('/api/tasks/1');
    expect(await leer()).to.deep.equal({datos:2,estado:'MISS'});
  });
  it('continúa sin Redis y no recupera una clave anterior a una escritura durante la caída',async()=>{
    const m=memoria(), c=new CachePms(m.almacen);let n=0;const leer=()=>c.leer('metrics',1,async()=>++n);
    await leer();m.caer();c.invalidar();expect((await leer()).estado).to.equal('BYPASS');
    m.volver();expect(await leer()).to.deep.equal({datos:3,estado:'MISS'});
  });
  it('no almacena excepciones ni resultados de consultas fallidas',async()=>{
    const m=memoria(), c=new CachePms(m.almacen);let fallo=false;
    try{await c.leer('projects',1,async()=>{throw new Error('rechazado');});}catch{fallo=true;}
    expect(fallo).to.equal(true);expect(m.claves.size).to.equal(0);
  });
});

import { prepararCacheRedis } from '../compartido/cache/redis.js';
const redisPrueba=process.env.TEST_REDIS_URL;
(redisPrueba?describe:describe.skip)('integración Redis real',()=>{
  it('guarda y recupera un valor con el cliente Redis',async function(){
    this.timeout(10000);
    const c=await prepararCacheRedis(redisPrueba,60);
    try{
      for(let i=0;i<40 && c.estado()!=='OK';i++) await new Promise(r=>setTimeout(r,100));
      expect(c.estado()).to.equal('OK');
      expect(await c.comprobarEstado()).to.equal('OK');
      expect((await c.leer('test',1,async()=>1)).estado).to.equal('MISS');
      expect(await c.leer('test',1,async()=>2)).to.deep.equal({datos:1,estado:'HIT'});
      await c.invalidar();expect(await c.leer('test',1,async()=>2)).to.deep.equal({datos:2,estado:'MISS'});
    }finally{await c.cerrar();}
  });
});


describe('invalidación distribuida PMS',()=>{
  it('invalida una segunda instancia antes de responder a una escritura',async()=>{
    const m=memoria(); let generacion='inicial'; let n=0;
    m.almacen.revisionCompartida=async()=>generacion;
    m.almacen.rotarRevision=async()=>{generacion=String(++n);};
    const a=new CachePms(m.almacen),b=new CachePms(m.almacen); let valor=1;
    const leer=()=>b.leer('metrics',1,async()=>valor);
    expect((await leer()).estado).to.equal('MISS');
    expect((await leer()).estado).to.equal('HIT');
    const api=express();api.use('/api',invalidarEscriturasPms(a));
    api.post('/api/tasks/1',(_q,r)=>{valor=2;r.json({ok:true});});
    api.post('/api/tasks/2',(_q,r)=>{r.status(403).json({error:true});});
    await request(api).post('/api/tasks/2').expect(403);
    expect((await leer()).estado).to.equal('HIT');
    await request(api).post('/api/tasks/1').expect(200);
    expect(await leer()).to.deep.equal({datos:2,estado:'MISS'});
    expect((await leer()).estado).to.equal('HIT');
  });
  it('no reutiliza una generación anterior cuando falla una invalidación local',async()=>{
    const m=memoria();let generacion='a',fallar=true,valor=1;
    m.almacen.revisionCompartida=async()=>generacion;
    m.almacen.rotarRevision=async()=>{if(fallar)throw new Error('Redis');generacion='b';};
    const a=new CachePms(m.almacen), b=new CachePms(m.almacen);
    const leer=(c:CachePms)=>c.leer('metrics',1,async()=>valor);
    await leer(a);await leer(b);valor=2;await a.invalidar();
    expect(await leer(a)).to.deep.equal({datos:2,estado:'BYPASS'});
    fallar=false;
    expect(await leer(a)).to.deep.equal({datos:2,estado:'MISS'});
    expect(await leer(b)).to.deep.equal({datos:2,estado:'MISS'});
  });
  it('una lectura en curso no repuebla la generación nueva con datos anteriores',async()=>{
    const m=memoria();let generacion='a';
    m.almacen.revisionCompartida=async()=>generacion;
    m.almacen.rotarRevision=async()=>{generacion='b';};
    const a=new CachePms(m.almacen),b=new CachePms(m.almacen);
    let liberar!: (v:number)=>void, iniciada!: ()=>void;
    const inicio=new Promise<void>(r=>{iniciada=r;});
    const pendiente=b.leer('metrics',1,()=>new Promise<number>(r=>{liberar=r;iniciada();}));
    await inicio;await a.invalidar();liberar(1);await pendiente;
    expect(await b.leer('metrics',1,async()=>2)).to.deep.equal({datos:2,estado:'MISS'});
  });
});
(redisPrueba?describe:describe.skip)('invalidación distribuida con Redis real',()=>{
  it('propaga la invalidación entre dos conexiones independientes',async function(){
    this.timeout(10000);
    const a=await prepararCacheRedis(redisPrueba,60), b=await prepararCacheRedis(redisPrueba,60);
    try {
      for(let i=0;i<40 && (a.estado()!=='OK'||b.estado()!=='OK');i++)await new Promise(r=>setTimeout(r,100));
      expect(a.estado()).to.equal('OK');expect(b.estado()).to.equal('OK');
      expect((await b.leer('metrics',1,async()=>1)).estado).to.equal('MISS');
      expect((await b.leer('metrics',1,async()=>2)).estado).to.equal('HIT');
      await a.invalidar();
      expect(await b.leer('metrics',1,async()=>2)).to.deep.equal({datos:2,estado:'MISS'});
      expect((await b.leer('metrics',1,async()=>3)).estado).to.equal('HIT');
    } finally {await Promise.all([a.cerrar(),b.cerrar()]);}
  });
});
