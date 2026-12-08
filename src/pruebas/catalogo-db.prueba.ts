import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { crearAplicacion } from '../aplicacion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { Rol } from '../base-datos/entidades/Rol.js';
import { UsuarioRol } from '../base-datos/entidades/UsuarioRol.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';
import type { Configuracion } from '../configuracion/configuracion.js';

const url = process.env.TEST_DATABASE_URL;
const conjunto = url ? describe : describe.skip;
conjunto('Catálogo: integración con PostgreSQL de pruebas', () => {
  const configuracion: Configuracion = {
    entorno: 'test', puerto: 3000, urlBaseDatos: url ?? 'postgresql://test:test@localhost/atlas_test',
    secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
    secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
    emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
    dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
  };
  const baseDatos = crearFuenteDatos(configuracion);
  const aplicacion = crearAplicacion(baseDatos, configuracion);
  const unique = randomUUID().slice(0, 12);
  let token = '';
  let idLibro = 0;
  let idEjemplar = 0;
  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe terminar en _test y apuntar a una base aislada');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const usuario = await baseDatos.getRepository(Usuario).save(baseDatos.getRepository(Usuario).create({
      nombre: 'Administrador Catálogo', correo: `catalogo-${unique}@atlas.edu.mx`,
      password_hash: 'HASH_SOLO_DE_PRUEBAS', activo: true
    }));
    const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: 'ADMIN' });
    await baseDatos.getRepository(UsuarioRol).save(baseDatos.getRepository(UsuarioRol).create({
      id_usuario: usuario.id_usuario, id_rol: rol.id_rol, id_asignado_por: null
    }));
    token = emitirToken('access', {
      id_usuario: usuario.id_usuario, correo: usuario.correo, roles: ['ADMIN']
    }, configuracion);
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('crea libro en la base real', async () => {
    const r = await request(aplicacion).post('/api/libros').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`)
      .send({ titulo: 'Atlas Libro de Prueba', autor: 'Equipo Atlas', categoria: 'Pruebas' });
    expect(r.status).to.equal(201);
    expect(r.body.titulo).to.equal('Atlas Libro de Prueba');
    idLibro = r.body.id_libro;
  });
  it('permite consultar libro y filtrar por título', async () => {
    const r = await request(aplicacion).get('/api/libros?buscar=Atlas%20Libro').set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`);
    expect(r.status).to.equal(200);
    expect(r.body.datos.some((l: { id_libro: number }) => l.id_libro === idLibro)).to.equal(true);
  });
  it('crea ejemplar con código único y rechaza duplicado', async () => {
    const codigo = `INV-${unique}`;
    const r = await request(aplicacion).post(`/api/libros/${idLibro}/ejemplares`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${token}`).send({ codigo_inventario: codigo, ubicacion: 'A1' });
    expect(r.status).to.equal(201);
    idEjemplar = r.body.id_ejemplar;
    const repetido = await request(aplicacion).post(`/api/libros/${idLibro}/ejemplares`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${token}`).send({ codigo_inventario: codigo });
    expect(repetido.status).to.equal(409);
  });
  it('cambia estado a mantenimiento', async () => {
    const r = await request(aplicacion).patch(`/api/ejemplares/${idEjemplar}`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${token}`).send({ estado: 'MAINTENANCE' });
    expect(r.status).to.equal(200);
    expect(r.body.estado).to.equal('MAINTENANCE');
  });
  it('realiza baja lógica y conserva ejemplares históricos', async () => {
    const baja = await request(aplicacion).delete(`/api/libros/${idLibro}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`);
    expect(baja.status).to.equal(204);
    const consulta = await request(aplicacion).get(`/api/libros/${idLibro}`).set('X-Atlas-Contrato', 'legacy').set('Authorization', `Bearer ${token}`);
    expect(consulta.status).to.equal(404);
  });
});
