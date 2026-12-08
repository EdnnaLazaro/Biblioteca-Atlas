import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const dbSimulada = {
  query: async () => [{ '?column?': 1 }],
  getRepository: () => ({ findOne: async () => null })
} as unknown as DataSource;
const aplicacion = crearAplicacion(dbSimulada, configuracion);

describe('Interfaz web y sesión', () => {
  it('sirve el panel HTML en la ruta principal', async () => {
    const respuesta = await request(aplicacion).get('/').set('X-Atlas-Contrato', 'legacy');
    expect(respuesta.status).to.equal(200);
    expect(respuesta.headers['content-type']).to.include('text/html');
    expect(respuesta.text).to.include('Biblioteca Atlas');
    expect(respuesta.text).to.include('formAcceso');
  });
  it('sirve los recursos de la interfaz', async () => {
    const respuesta = await request(aplicacion).get('/assets/atlas.js').set('X-Atlas-Contrato', 'legacy');
    expect(respuesta.status).to.equal(200);
    expect(respuesta.text).to.include('/web/sesion/login');
  });
  it('incluye encabezado JSON en solicitudes autenticadas', async () => {
    const r = await request(aplicacion).get('/assets/atlas.js').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(200);
    expect(r.text).to.include("encabezados['Content-Type'] = 'application/json'");
  });
  it('procesa la respuesta paginada de usuarios correctamente', async () => {
    const r = await request(aplicacion).get('/assets/atlas.js').set('X-Atlas-Contrato', 'legacy');
    expect(r.text).to.include("const { datos: usuarios } = await solicitarAutorizado('/api/usuarios')");
  });
  it('muestra un selector de personal para proyectos, no un campo de correo libre', async () => {
    const r = await request(aplicacion).get('/').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(200);
    expect(r.text).to.include('<select class="field search" id="correoMiembroProyecto"');
    expect(r.text).to.include('id="actualizarOpcionesProyecto"');
    const js = await request(aplicacion).get('/assets/atlas.js').set('X-Atlas-Contrato', 'legacy');
    expect(js.text).to.include('/usuarios-disponibles');
    expect(js.text).to.include('cargarOpcionesIntegrantesProyecto');
  });
  it('exige cookie para renovar sesión web', async () => {
    const respuesta = await request(aplicacion).post('/web/sesion/renovar').set('X-Atlas-Contrato', 'legacy');
    expect(respuesta.status).to.equal(401);
  });
  it('valida los datos antes de iniciar sesión web', async () => {
    const respuesta = await request(aplicacion).post('/web/sesion/login').set('X-Atlas-Contrato', 'legacy').send({ correo: 'invalido', password: '' });
    expect(respuesta.status).to.equal(400);
  });
  it('rechaza origen ajeno al efectuar operaciones de sesión con HTTP 403', async () => {
    const respuesta = await request(aplicacion).post('/web/sesion/renovar').set('X-Atlas-Contrato', 'legacy').set('Origin', 'https://otro-sitio.example');
    expect(respuesta.status).to.equal(403);
    expect(respuesta.body.title).to.equal('Origen no autorizado');
  });
});
