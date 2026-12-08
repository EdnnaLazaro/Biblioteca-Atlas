import { describe, it } from 'mocha';
import { expect } from 'chai';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { crearAplicacion } from '../aplicacion.js';
import { emitirToken } from '../modulos/seguridad/servicios/tokens.js';
import { altaPrestamoDto, consultaPrestamosDto, consultaPropiosDto, devolucionDto } from '../modulos/biblioteca/dtos/prestamos.dto.js';

const configuracion: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
function crearUsuario(roles: string[]) {
  return { id_usuario: 12, correo: 'lector@atlas.edu.mx', activo: true,
    usuarioRoles: roles.map(nombre => ({ rol: { nombre } })) };
}
const cuentaGeneral = crearUsuario([]);
const administrador = crearUsuario(['ADMIN']);
function appPara(usuario: ReturnType<typeof crearUsuario>) {
  return crearAplicacion({
    getRepository: () => ({ findOne: async () => usuario }),
    query: async () => []
  } as unknown as DataSource, configuracion);
}
const tokenGeneral = emitirToken('access', { id_usuario: 12, correo: cuentaGeneral.correo, roles: [] }, configuracion);
const tokenAdmin = emitirToken('access', { id_usuario: 12, correo: administrador.correo, roles: ['ADMIN'] }, configuracion);

describe('Préstamos: reglas DTO y seguridad de acceso', () => {
  it('requiere IDs positivos del lector y ejemplar', () => {
    expect(altaPrestamoDto.safeParse({ id_miembro: -1, id_ejemplar: 2 }).success).equals(false);
    expect(altaPrestamoDto.safeParse({ id_miembro: 1, id_ejemplar: 2 }).success).equals(true);
  });
  it('impide que el navegador especifique fecha o estado', () => {
    expect(altaPrestamoDto.safeParse({ id_miembro: 1, id_ejemplar: 2, fecha_limite: '2100-01-01' }).success).equals(false);
    expect(altaPrestamoDto.safeParse({ id_miembro: 1, id_ejemplar: 2, estado: 'RETURNED' }).success).equals(false);
  });
  it('rechaza datos ajenos en la devolución', () => {
    expect(devolucionDto.safeParse({ estado: 'RETURNED' }).success).equals(false);
    expect(devolucionDto.safeParse({ observaciones: 'Recibido' }).success).equals(true);
  });
  it('limita observaciones y paginación', () => {
    expect(devolucionDto.safeParse({ observaciones: 'x'.repeat(501) }).success).equals(false);
    expect(consultaPrestamosDto.safeParse({ limite: 51 }).success).equals(false);
    expect(consultaPrestamosDto.parse({}).pagina).equals(1);
  });
  it('impide filtrar los préstamos propios por otro miembro', () => {
    expect(consultaPropiosDto.safeParse({ id_miembro: 99 }).success).equals(false);
  });
  it('requiere inicio de sesión para registrar un préstamo', async () => {
    expect((await request(appPara(cuentaGeneral)).post('/api/prestamos').set('X-Atlas-Contrato', 'legacy').send({ id_miembro: 1, id_ejemplar: 2 })).status).equals(401);
  });
  it('impide que una cuenta general registre préstamos', async () => {
    const r = await request(appPara(cuentaGeneral)).post('/api/prestamos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenGeneral}`).send({ id_miembro: 1, id_ejemplar: 2 });
    expect(r.status).equals(403);
  });
  it('impide que una cuenta general registre devoluciones', async () => {
    const r = await request(appPara(cuentaGeneral)).post('/api/prestamos/1/devolucion').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenGeneral}`).send({});
    expect(r.status).equals(403);
  });
  it('impide a la cuenta general ver el listado administrativo', async () => {
    const r = await request(appPara(cuentaGeneral)).get('/api/prestamos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenGeneral}`);
    expect(r.status).equals(403);
  });
  it('impide a la cuenta general ver opciones de préstamo', async () => {
    const r = await request(appPara(cuentaGeneral)).get('/api/prestamos/opciones').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenGeneral}`);
    expect(r.status).equals(403);
  });
  it('valida los datos inválidos de administrador antes de consultar PostgreSQL', async () => {
    const r = await request(appPara(administrador)).post('/api/prestamos').set('X-Atlas-Contrato', 'legacy')
      .set('Authorization', `Bearer ${tokenAdmin}`).send({ id_miembro: '1', id_ejemplar: 2 });
    expect(r.status).equals(400);
  });
});
