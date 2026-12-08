import { describe, it } from 'mocha';
import { expect } from 'chai';
import { comprobarToken, emitirToken, hashToken } from '../modulos/seguridad/servicios/tokens.js';
import type { Configuracion } from '../configuracion/configuracion.js';

const c: Configuracion = {
  entorno: 'test', puerto: 3000, urlBaseDatos: 'postgresql://test:test@localhost/atlas_test',
  secretoAcceso: 'acceso0123456789abcdefghijklmnopqrstuv',
  secretoRenovacion: 'renovar0123456789abcdefghijklmnopqrst',
  emisor: 'atlas-test', audiencia: 'atlas-api-test', rondasBcrypt: 10,
  dominiosInstitucionales: ['atlas.edu.mx'], origenesPermitidos: ['http://localhost:3000']
};
const identidad = { id_usuario: 4, correo: 'ana@atlas.edu.mx', roles: ['OPERATOR'] as const };

describe('JWT', () => {
  it('emite access token válido con identificador', () => {
    const token = emitirToken('access', { ...identidad, roles: [...identidad.roles] }, c);
    const contenido = comprobarToken(token, 'access', c);
    expect(contenido.sub).to.equal('4');
    expect(contenido.tipo).to.equal('access');
    expect(contenido.exp! - contenido.iat!).to.equal(900);
  });
  it('emite refresh token de siete días', () => {
    const token = emitirToken('refresh', { ...identidad, roles: [...identidad.roles] }, c);
    const contenido = comprobarToken(token, 'refresh', c);
    expect(contenido.exp! - contenido.iat!).to.equal(7 * 24 * 60 * 60);
  });
  it('rechaza un refreshToken usado como accessToken', () => {
    const token = emitirToken('refresh', { ...identidad, roles: [...identidad.roles] }, c);
    expect(() => comprobarToken(token, 'access', c)).to.throw();
  });
  it('distingue el hash de la representación en claro', () => {
    const token = emitirToken('refresh', { ...identidad, roles: [...identidad.roles] }, c);
    expect(hashToken(token)).to.have.length(64);
    expect(hashToken(token)).not.to.equal(token);
  });
});
