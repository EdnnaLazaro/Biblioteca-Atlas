import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { crearAplicacion } from '../aplicacion.js';
import type { Configuracion } from '../configuracion/configuracion.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';
import { altaLibroDto, altaEjemplarDto, edicionEjemplarDto, consultaLibrosDto } from '../modulos/biblioteca/dtos/catalogo.dto.js';
import { Libro } from '../base-datos/entidades/Libro.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://prueba:prueba@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const consultaMock = {
  andWhere: () => consultaMock,
  orderBy: () => consultaMock,
  skip: () => consultaMock,
  take: () => consultaMock,
  getManyAndCount: async () => [[], 0]
};
const baseDatos = {
  query: async () => [],
  getRepository: (entidad: unknown) => entidad === Libro
    ? { createQueryBuilder: () => consultaMock }
    : { findOne: async () => ({ id_usuario: 1, activo: true, correo: 'operador@atlas.edu.mx',
      usuarioRoles: [{ rol: { nombre: 'OPERATOR' } }] }) }
} as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const token = emitirToken('access', { id_usuario: 1, correo: 'operador@atlas.edu.mx', roles: ['OPERATOR'] }, configuracion);

describe('catálogo, validaciones y acceso', () => {
  it('rechaza libros sin título', () => {
    expect(altaLibroDto.safeParse({ titulo: '   ' }).success).to.equal(false);
  });
  it('limita página y cantidad de resultados', () => {
    expect(consultaLibrosDto.safeParse({ pagina: 0 }).success).to.equal(false);
    expect(consultaLibrosDto.safeParse({ limite: 51 }).success).to.equal(false);
    expect(consultaLibrosDto.parse({}).limite).to.equal(10);
  });
  it('no permite crear ejemplares directamente prestados', () => {
    expect(altaEjemplarDto.safeParse({ codigo_inventario: 'ABC', estado: 'ON_LOAN' }).success).to.equal(false);
  });
  it('no permite poner ON_LOAN manualmente desde el módulo catálogo', () => {
    expect(edicionEjemplarDto.safeParse({ estado: 'ON_LOAN' }).success).to.equal(false);
  });
  it('requiere autenticación para listar libros', async () => {
    const r = await request(aplicacion).get('/api/libros').set('X-Atlas-Contrato', 'legacy');
    expect(r.status).to.equal(401);
  });
  it('permite a OPERATOR consultar libros autenticados', async () => {
    const r = await request(aplicacion).get('/api/libros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`);
    expect(r.status).to.equal(200);
    expect(r.body.datos).to.deep.equal([]);
  });
  it('impide a OPERATOR registrar libros', async () => {
    const r = await request(aplicacion).post('/api/libros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`).send({ titulo: 'Libro' });
    expect(r.status).to.equal(403);
  });
  it('impide a OPERATOR registrar ejemplares', async () => {
    const r = await request(aplicacion).post('/api/libros/1/ejemplares').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`)
      .send({ codigo_inventario: 'INV-1' });
    expect(r.status).to.equal(403);
  });
  it('rechaza páginas inválidas en catálogo', async () => {
    const r = await request(aplicacion).get('/api/libros?pagina=-2').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`);
    expect(r.status).to.equal(400);
  });
});
