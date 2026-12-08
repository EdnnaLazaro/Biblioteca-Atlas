import { describe, it } from 'mocha';
import { expect } from 'chai';
import { asignacionRolesDto, registroDto, validarDominioInstitucional } from '../modulos/seguridad/dtos/seguridad.dto.js';

const valido = { nombre: 'Ana Pérez', correo: 'ANA@atlas.edu.mx', password: 'ContrasenaSegura1!' };

describe('Seguridad: validaciones Zod', () => {
  it('normaliza el correo a minúsculas', () => {
    expect(registroDto.parse(valido).correo).to.equal('ana@atlas.edu.mx');
  });
  it('rechaza contraseñas débiles', () => {
    expect(registroDto.safeParse({ ...valido, password: 'password' }).success).to.equal(false);
  });
  it('rechaza emails con formato inválido', () => {
    expect(registroDto.safeParse({ ...valido, correo: 'no_es_email' }).success).to.equal(false);
  });
  it('acepta solo dominios institucionales configurados', () => {
    expect(validarDominioInstitucional('ana@atlas.edu.mx', ['atlas.edu.mx'])).to.equal(true);
    expect(validarDominioInstitucional('ana@gmail.com', ['atlas.edu.mx'])).to.equal(false);
  });
  it('no acepta roles duplicados', () => {
    expect(asignacionRolesDto.safeParse({ roles: ['AUDITOR', 'AUDITOR'] }).success).to.equal(false);
  });
  it('permite retirar todos los roles de trabajo sin eliminar la cuenta', () => {
    expect(asignacionRolesDto.parse({ roles: [] }).roles).to.deep.equal([]);
  });
});
