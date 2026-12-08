import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { crearFuenteDatos } from '../base-datos/fuente-datos.js';
import { crearAplicacion } from '../aplicacion.js';
import type { Configuracion } from '../configuracion/configuracion.js';
import { Usuario } from '../base-datos/entidades/Usuario.js';
import { UsuarioRol } from '../base-datos/entidades/UsuarioRol.js';
import { Rol } from '../base-datos/entidades/Rol.js';
import { Miembro } from '../base-datos/entidades/Miembro.js';
import { Libro } from '../base-datos/entidades/Libro.js';
import { Ejemplar } from '../base-datos/entidades/Ejemplar.js';
import { Prestamo } from '../base-datos/entidades/Prestamo.js';
import { Devolucion } from '../base-datos/entidades/Devolucion.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('integración real y concurrencia PostgreSQL', () => {
  const configuracion: Configuracion = {
    entorno: 'test', puerto: 3000, urlBaseDatos: url ?? 'postgresql://test:test@localhost/atlas_test',
    secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
    secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
    emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
    dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
  };
  const baseDatos = crearFuenteDatos(configuracion);
  const aplicacion = crearAplicacion(baseDatos, configuracion);
  const codigo = randomUUID().slice(0, 8);
  let adminToken = '';
  let lectorToken = '';
  let idLector = 0;
  let ejemplares: number[] = [];
  let prestamoInicial = 0;
  const auth = (token: string) => `Bearer ${token}`;
  const registrar = (copia: number, lector = idLector) => request(aplicacion).post('/api/prestamos').set('X-Atlas-Contrato', 'legacy')
    .set('Authorization', auth(adminToken)).send({ id_miembro: lector, id_ejemplar: copia });

  before(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL solo puede apuntar a una base aislada terminada en _test');
    }
    await baseDatos.initialize();
    await baseDatos.runMigrations({ transaction: 'all' });
    const repo = baseDatos.getRepository(Usuario);
    const [admin, lector] = await repo.save([
      repo.create({ nombre: 'Admin Préstamos', correo: `prest-admin-${codigo}@atlas.edu.mx`, password_hash: 'HASH_TEST', activo: true }),
      repo.create({ nombre: 'Lector Préstamos', correo: `prest-lector-${codigo}@atlas.edu.mx`, password_hash: 'HASH_TEST', activo: true })
    ]);
    const rol = await baseDatos.getRepository(Rol).findOneByOrFail({ nombre: 'ADMIN' });
    await baseDatos.getRepository(UsuarioRol).save({ id_usuario: admin.id_usuario, id_rol: rol.id_rol });
    const miembro = await baseDatos.getRepository(Miembro).save(baseDatos.getRepository(Miembro).create({
      id_usuario: lector.id_usuario, matricula: `ATL-TEST-${codigo}`, activo: true,
      estado_solicitud: 'APROBADA', telefono: null
    }));
    idLector = miembro.id_miembro;
    const libro = await baseDatos.getRepository(Libro).save(baseDatos.getRepository(Libro).create({ titulo: `Prueba préstamos ${codigo}` }));
    const copias = await baseDatos.getRepository(Ejemplar).save(Array.from({ length: 7 }, (_, i) => baseDatos.getRepository(Ejemplar).create({
      id_libro: libro.id_libro, codigo_inventario: `${codigo}-${i}`, estado: 'AVAILABLE'
    })));
    ejemplares = copias.map(e => e.id_ejemplar);
    adminToken = emitirToken('access', { id_usuario: admin.id_usuario, correo: admin.correo, roles: ['ADMIN'] }, configuracion);
    lectorToken = emitirToken('access', { id_usuario: lector.id_usuario, correo: lector.correo, roles: [] }, configuracion);
  });
  after(async () => { if (baseDatos.isInitialized) await baseDatos.destroy(); });

  it('registra un préstamo y fija exactamente 14 días', async () => {
    const r = await registrar(ejemplares[0]);
    expect(r.status).equals(201);
    prestamoInicial = r.body.id_prestamo;
    expect(r.body.estado).equals('ACTIVE');
    const p = await baseDatos.getRepository(Prestamo).findOneByOrFail({ id_prestamo: prestamoInicial });
    const [{ correcto }] = await baseDatos.query(`SELECT ($1::date = $2::date + 14) AS correcto`, [p.fecha_limite, p.fecha_prestamo]);
    expect(correcto).equals(true);
  });
  it('cambia el ejemplar a ON_LOAN', async () => {
    expect((await baseDatos.getRepository(Ejemplar).findOneByOrFail({ id_ejemplar: ejemplares[0] })).estado).equals('ON_LOAN');
  });
  it('rechaza un segundo préstamo del mismo ejemplar', async () => {
    expect((await registrar(ejemplares[0])).status).equals(409);
  });
  it('impide que lector cree préstamos y vea la lista global', async () => {
    expect((await request(aplicacion).post('/api/prestamos').set('X-Atlas-Contrato', 'legacy').set('Authorization', auth(lectorToken))
      .send({ id_miembro: idLector, id_ejemplar: ejemplares[1] })).status).equals(403);
    expect((await request(aplicacion).get('/api/prestamos').set('X-Atlas-Contrato', 'legacy').set('Authorization', auth(lectorToken))).status).equals(403);
  });
  it('muestra al lector únicamente su historial', async () => {
    const r = await request(aplicacion).get('/api/prestamos/mios').set('X-Atlas-Contrato', 'legacy').set('Authorization', auth(lectorToken));
    expect(r.status).equals(200);
    expect(r.body.datos.map((p: { id_miembro: number }) => p.id_miembro)).to.deep.equal([idLector]);
  });
  it('impide usar un ejemplar en mantenimiento', async () => {
    const copia = await baseDatos.getRepository(Ejemplar).findOneByOrFail({ id_ejemplar: ejemplares[1] });
    copia.estado = 'MAINTENANCE';
    await baseDatos.getRepository(Ejemplar).save(copia);
    expect((await registrar(ejemplares[1])).status).equals(409);
  });
  it('permite hasta tres préstamos activos, pero rechaza el cuarto', async () => {
    expect((await registrar(ejemplares[2])).status).equals(201);
    expect((await registrar(ejemplares[3])).status).equals(201);
    expect((await registrar(ejemplares[4])).status).equals(409);
  });
  it('dos solicitudes concurrentes del mismo ejemplar no generan duplicados', async () => {
    // Utiliza otro lector para verificar el límite de tres préstamos.
    const lector = await baseDatos.getRepository(Usuario).save({ nombre: 'Lector paralelo', correo: `prest-par-${codigo}@atlas.edu.mx`, password_hash: 'HASH_TEST', activo: true });
    const perfil = await baseDatos.getRepository(Miembro).save({ id_usuario: lector.id_usuario, matricula: `PAR-${codigo}`, activo: true, estado_solicitud: 'APROBADA' });
    const resultados = await Promise.all([registrar(ejemplares[5], perfil.id_miembro), registrar(ejemplares[5], perfil.id_miembro)]);
    expect(resultados.map(r => r.status).sort()).to.deep.equal([201, 409]);
    expect(await baseDatos.getRepository(Prestamo).countBy({ id_ejemplar: ejemplares[5], estado: 'ACTIVE' })).equals(1);
  });
  it('dos solicitudes concurrentes para copias distintas respetan límite de tres', async () => {
    // El lector tiene un préstamo activo y solicita tres ejemplares adicionales.
    const perfil = await baseDatos.getRepository(Miembro).findOneByOrFail({ matricula: `PAR-${codigo}` });
    const resultados = await Promise.all([registrar(ejemplares[4], perfil.id_miembro), registrar(ejemplares[6], perfil.id_miembro)]);
    expect(resultados.map(r => r.status).sort()).to.deep.equal([201, 201]);
    // La devolución libera un cupo de préstamo.
    expect(await baseDatos.getRepository(Prestamo).countBy({ id_miembro: perfil.id_miembro, estado: 'ACTIVE' })).equals(3);
  });
  it('registra devolución y libera el ejemplar en la misma transacción', async () => {
    const r = await request(aplicacion).post(`/api/prestamos/${prestamoInicial}/devolucion`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', auth(adminToken)).send({ observaciones: 'Recibido en buen estado' });
    expect(r.status).equals(200);
    expect(r.body.estado).equals('RETURNED');
    expect(r.body.estado_ejemplar).equals('AVAILABLE');
    expect(await baseDatos.getRepository(Devolucion).countBy({ id_prestamo: prestamoInicial })).equals(1);
  });
  it('impide registrar dos veces la misma devolución', async () => {
    expect((await request(aplicacion).post(`/api/prestamos/${prestamoInicial}/devolucion`).set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', auth(adminToken)).send({})).status).equals(409);
  });
  it('al devolver libera un cupo y puede prestarse nuevamente el ejemplar', async () => {
    const r = await registrar(ejemplares[0]);
    expect(r.status).equals(201);
    expect(r.body.id_prestamo).not.equals(prestamoInicial);
  });
  it('deja trazabilidad del préstamo y devolución', async () => {
    const auditoria = await baseDatos.query(`SELECT accion FROM auditoria WHERE entidad = 'prestamos' AND id_entidad = $1`, [prestamoInicial]);
    expect(auditoria.map((x: { accion: string }) => x.accion)).to.include('PRESTAMO_REGISTRADO');
    expect(auditoria.map((x: { accion: string }) => x.accion)).to.include('PRESTAMO_DEVUELTO');
  });
});
