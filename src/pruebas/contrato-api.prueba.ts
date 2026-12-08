import { describe, it } from 'mocha';
import { expect } from 'chai';
import express from 'express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { crearAplicacion } from '../aplicacion.js';
import type { Configuracion } from '../configuracion/configuracion.js';
import { contratoApi } from '../compartido/intermediarios/contrato.js';
import { manejarErrores } from '../compartido/intermediarios/errores.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';

const c: Configuracion = { entorno:'test',puerto:3000,urlBaseDatos:'postgresql://test:test@localhost/atlas_test',
  secretoAcceso:'acceso0123456789abcdefghijklmnopqrstuv',secretoRenovacion:'renovar0123456789abcdefghijklmnopqrst',
  emisor:'atlas-test',audiencia:'atlas-api-test',rondasBcrypt:10,dominiosInstitucionales:['atlas.edu.mx'],origenesPermitidos:['http://localhost:3000'] };
const usuario = {id_usuario:1,correo:'prueba@atlas.edu.mx',activo:true,usuarioRoles:[{rol:{nombre:'OPERATOR'}}]};
const baseDatos = { query:async()=>[{ok:1}],getRepository:()=>({findOne:async()=>usuario}) } as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos,c);
const token = `Bearer ${emitirToken('access',{id_usuario:1,correo:usuario.correo,roles:['OPERATOR']},c)}`;

describe('Contrato HTTP y persistencia',()=>{
  it('devuelve éxito homogéneo en /api/health',async()=>{
    const r=await request(aplicacion).get('/api/health'); expect(r.status).to.equal(200);
    expect(r.body).to.have.all.keys('success','data','message','meta'); expect(r.body.data.postgres).to.equal('OK'); expect(r.body.meta).to.equal(null);
  });
  it('devuelve error estructurado si PostgreSQL no está disponible',async()=>{
  const caido = crearAplicacion({
    ...baseDatos,
    query: async () => {
        throw new Error('secreto-db');
    }
} as unknown as DataSource, c);
    const r=await request(caido).get('/api/health');expect(r.status).to.equal(503);expect(r.headers['content-type']).to.include('application/problem+json');expect(r.text).not.to.include('secreto-db');
  });
  it('conserva el formato de compatibilidad explícito',async()=>{
    const r=await request(aplicacion).get('/api/health').set('X-Atlas-Contrato','legacy'); expect(r.body.postgres).to.equal('OK');
  });
  it('normaliza paginación sin cambiar registros',async()=>{
    const a=express();a.use(contratoApi);a.get('/',(_req,res)=>{res.json({datos:[{id:1}],meta:{pagina:2,limite:10,total:11,paginas:2}});});
    const r=await request(a).get('/'); expect(r.body.data).to.deep.equal([{id:1}]);
    expect(r.body.meta).to.deep.equal({page:2,limit:10,totalPages:2,totalRecords:11});
  });
  it('no altera descargas ni respuestas 204',async()=>{
    const a=express();a.use(contratoApi);a.get('/csv',(_req,res)=>{res.type('text/csv').send('id,nombre\n1,Atlas');});a.delete('/',(_req,res)=>{res.status(204).send();});
    expect((await request(a).get('/csv')).text).to.equal('id,nombre\n1,Atlas'); expect((await request(a).delete('/')).status).to.equal(204);
  });
  it('los endpoints académicos requieren sesión y roles',async()=>{
    expect((await request(aplicacion).put('/api/projects/1').send({})).status).to.equal(401);
    expect((await request(aplicacion).put('/api/projects/1').set('Authorization',token).send({})).status).to.equal(403);
    expect((await request(aplicacion).post('/api/projects/1/tasks').set('Authorization',token).send({})).status).to.equal(403);
    expect((await request(aplicacion).get('/api/projects?page=0').set('Authorization',token)).status).to.equal(400);
    expect((await request(aplicacion).patch('/api/tasks/1/status').set('Authorization',token).send({status:'BAD'})).status).to.equal(400);
  });
  it('no filtra datos del controlador PostgreSQL ni parámetros URL en errores',async()=>{
    const a=express();a.get('/',(_req,_res,next)=>next({driverError:{code:'23505',detail:'dato-confidencial'}}));a.use(manejarErrores);
    const r=await request(a).get('/?token=secreto'); expect(r.status).to.equal(409);expect(r.headers['content-type']).to.include('application/problem+json');
    expect(r.text).not.to.include('dato-confidencial');expect(r.text).not.to.include('secreto');
  });
  it('documenta los contratos académicos y las respuestas',async()=>{
    const r=await request(aplicacion).get('/openapi.json');
    expect(r.body.paths['/api/projects/{id}']).to.have.property('put');
    expect(r.body.paths['/api/projects/{id}/tasks']).to.have.all.keys('get','post');
    expect(r.body.paths['/api/tasks/{id}/status']).to.have.property('patch');
    expect(r.body.components.schemas).to.have.property('Exito');
    expect(r.body.paths['/api/projects'].get.responses['400'].content).to.have.property('application/problem+json');
  });
});
