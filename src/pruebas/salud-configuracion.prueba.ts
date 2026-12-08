import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { crearAplicacion } from '../aplicacion.js';
import { cargarConfiguracion } from '../configuracion/configuracion.js';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { CachePms, type AlmacenCache } from '../compartido/cache/cache.js';

const variables = {
  NODE_ENV: 'test', DATABASE_URL: 'postgresql://atlas:local@localhost/atlas_test',
  JWT_ACCESS_SECRET: 'acceso0123456789abcdefghijklmnopqrstuv',
  JWT_REFRESH_SECRET: 'renovar0123456789abcdefghijklmnopqrst',
  INSTITUTIONAL_EMAIL_DOMAINS: 'atlas.edu.mx', CORS_ORIGINS: 'http://localhost:3000'
};
const c = cargarConfiguracion(variables);
const baseDatos = { query: async () => [{ ok: 1 }] } as unknown as DataSource;
const almacen = (ping: () => Promise<unknown>, disponible = true): AlmacenCache => ({
  get: async () => null, set: async () => {}, cerrar: async () => {}, disponible: () => disponible, ping
});

describe('Diagnóstico y configuración de servicios', () => {
  it('comprueba Redis mediante PING antes de confirmar salud', async () => {
    let llamadas = 0;
    const cache = new CachePms(almacen(async () => { llamadas++; return 'PONG'; }));
    const r = await request(crearAplicacion(baseDatos, c, cache)).get('/api/health');
    expect(r.status).to.equal(200);
    expect(r.body.data.redis).to.equal('OK');
    expect(llamadas).to.equal(1);
    expect(r.body.data.memoria_mb).to.be.a('number');
    expect(r.body.data.uptime_segundos).to.be.a('number');
  });
  it('responde 503 si PING falla aunque el cliente figure conectado', async () => {
    const cache = new CachePms(almacen(async () => { throw new Error('dato-privado'); }));
    const r = await request(crearAplicacion(baseDatos, c, cache)).get('/api/health');
    expect(r.status).to.equal(503);
    expect(r.headers['content-type']).to.include('application/problem+json');
    expect(r.text).not.to.include('dato-privado');
  });
  it('rechaza una respuesta distinta de PONG', async () => {
    expect(await new CachePms(almacen(async () => 'error')).comprobarEstado()).to.equal('NO_DISPONIBLE');
  });
  it('no consulta un cliente Redis desconectado', async () => {
    let llamadas = 0;
    const cache = new CachePms(almacen(async () => { llamadas++; return 'PONG'; }, false));
    expect(await cache.comprobarEstado()).to.equal('NO_DISPONIBLE');
    expect(llamadas).to.equal(0);
  });
  it('admite Redis desactivado solo cuando no se configura', async () => {
    const r = await request(crearAplicacion(baseDatos, c)).get('/api/health');
    expect(r.status).to.equal(200);
    expect(r.body.data.redis).to.equal('DESACTIVADO');
    expect((await request(crearAplicacion(baseDatos, { ...c, redisUrl: 'redis://localhost:6379' })).get('/api/health')).status).to.equal(503);
  });
  it('mantiene verificación TLS en producción por defecto', () => {
    const prod = cargarConfiguracion({ ...variables, NODE_ENV: 'production' });
    expect(crearFuenteDatos(prod).options).to.have.property('ssl').deep.equal({ rejectUnauthorized: true });
    expect(crearFuenteDatos(c).options).to.have.property('ssl', false);
    expect(crearFuenteDatos(prod).options).to.have.property('synchronize', false);
  });
  it('permite configurar TLS explícitamente y rechaza modos inseguros no definidos', () => {
    const local = cargarConfiguracion({ ...variables, DATABASE_SSL_MODE: 'disable' });
    expect(crearFuenteDatos(local).options).to.have.property('ssl', false);
    expect(() => cargarConfiguracion({ ...variables, DATABASE_SSL_MODE: 'require' })).to.throw();
  });
});

describe('Limitación de solicitudes por entorno', () => {
  it('conserva el límite de 1000 solicitudes en desarrollo y producción', async function () {
    this.timeout(30000);
    for (const entorno of ['development', 'production'] as const) {
      const api = request(crearAplicacion(baseDatos, { ...c, entorno }));
      for (let i = 0; i < 1000; i++) {
        expect((await api.get('/api/health')).status).to.equal(200);
      }
      expect((await api.get('/api/health')).status).to.equal(429);
    }
  });
  it('admite más de 100 solicitudes en el entorno de pruebas', async () => {
    const api = request(crearAplicacion(baseDatos, c));
    for (let i = 0; i < 101; i++) {
      expect((await api.get('/api/health')).status).to.equal(200);
    }
  });
});
