import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { Libro } from '../base-datos/entidades/Libro.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://prueba:prueba@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const usuarioGeneral = {
  id_usuario: 8, nombre: 'Cuenta general', correo: 'persona@atlas.edu.mx',
  activo: true, usuarioRoles: []
};
const consulta = {
  andWhere: () => consulta, orderBy: () => consulta, skip: () => consulta,
  take: () => consulta, getManyAndCount: async () => [[], 0]
};
const baseDatos = {
  query: async () => [],
  getRepository: (entidad: unknown) => entidad === Libro
    ? { createQueryBuilder: () => consulta }
    : { findOne: async () => usuarioGeneral }
} as unknown as DataSource;
const aplicacion = crearAplicacion(baseDatos, configuracion);
const token = emitirToken('access', { id_usuario: 8, correo: usuarioGeneral.correo, roles: [] }, configuracion);
const bearer = { Authorization: `Bearer ${token}` };

describe('Seguridad: cuenta registrada sin rol de trabajo', () => {
  it('puede ver únicamente su perfil de cuenta', async () => {
    const r = await request(aplicacion).get('/api/auth/me').set('X-Atlas-Contrato', 'legacy').set(bearer);
    expect(r.status).to.equal(200);
    expect(r.body.roles).to.deep.equal([]);
  });
  it('puede consultar el catálogo autenticado', async () => {
    const r = await request(aplicacion).get('/api/libros').set('X-Atlas-Contrato', 'legacy').set(bearer);
    expect(r.status).to.equal(200);
  });
  it('no puede crear un libro ni un ejemplar', async () => {
    const libro = await request(aplicacion).post('/api/libros').set('X-Atlas-Contrato', 'legacy').set(bearer).send({ titulo: 'No autorizado' });
    const ejemplar = await request(aplicacion).post('/api/libros/1/ejemplares').set('X-Atlas-Contrato', 'legacy').set(bearer)
      .send({ codigo_inventario: 'NO-AUTORIZADO' });
    expect(libro.status).to.equal(403);
    expect(ejemplar.status).to.equal(403);
  });
  it('no puede listar usuarios o administrar lectores', async () => {
    const usuarios = await request(aplicacion).get('/api/usuarios').set('X-Atlas-Contrato', 'legacy').set(bearer);
    const lectores = await request(aplicacion).get('/api/miembros').set('X-Atlas-Contrato', 'legacy').set(bearer);
    expect(usuarios.status).to.equal(403);
    expect(lectores.status).to.equal(403);
  });
});
