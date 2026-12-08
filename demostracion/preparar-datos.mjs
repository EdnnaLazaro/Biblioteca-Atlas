/** Prepara recursos de demostración mediante la API y los retira al finalizar. */
import { request } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export default async function prepararDatos(configuracion) {
  const baseURL = configuracion.projects[0].use.baseURL;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('La demostración automatizada requiere una API local de pruebas.');
  }
  const env = process.env;
  for (const rol of ['ADMIN', 'OPERATOR']) {
    if (!env[`ATLAS_${rol}_EMAIL`] || !env[`ATLAS_${rol}_PASSWORD`]) {
      throw new Error(`Credenciales de prueba ausentes para ${rol}.`);
    }
  }
  const api = await request.newContext({ baseURL, extraHTTPHeaders: { 'X-Atlas-Contrato': 'legacy' } });
  let idProyecto, idTarea, admin, operador;
  async function datos(metodo, ruta, estado, opciones = {}) {
    const r = await api.fetch(ruta, { method: metodo, ...opciones });
    if (r.status() !== estado) throw new Error(`${metodo} ${ruta}: HTTP ${r.status()} (esperado ${estado})`);
    return estado === 204 ? undefined : r.json();
  }
  const auth = () => ({ Authorization: `Bearer ${admin.tokens.accessToken}` });
  async function limpiar() {
    const errores = [];
    const intento = async (accion) => { try { await accion(); } catch (e) { errores.push(e.message); } };
    try {
      if (idTarea) await intento(() => datos('DELETE', `/api/tareas/${idTarea}`, 200, { headers: auth() }));
      if (idProyecto) await intento(() => datos('DELETE', `/api/proyectos/${idProyecto}`, 200, { headers: auth() }));
      for (const sesion of [admin, operador]) {
        if (sesion) await intento(() => datos('POST', '/api/auth/logout', 204, { data: { refreshToken: sesion.tokens.refreshToken } }));
      }
    } finally { await api.dispose(); }
    if (errores.length) throw new Error(`Limpieza de demostración: ${errores.join('; ')}`);
  }
  try {
    const salud = await datos('GET', '/api/health', 200);
    if (salud.redis !== 'OK') throw new Error('La demostración requiere Redis operativo.');
    admin = await datos('POST', '/api/auth/login', 200, { data: { correo: env.ATLAS_ADMIN_EMAIL, password: env.ATLAS_ADMIN_PASSWORD } });
    operador = await datos('POST', '/api/auth/login', 200, { data: { correo: env.ATLAS_OPERATOR_EMAIL, password: env.ATLAS_OPERATOR_PASSWORD } });
    if (!admin.usuario.roles.some(r => ['ADMIN', 'SUPER_ADMIN'].includes(r)) ||
        operador.usuario.roles.length !== 1 || operador.usuario.roles[0] !== 'OPERATOR') {
      throw new Error('La demostración requiere una cuenta administrativa y una cuenta con rol exclusivo OPERATOR.');
    }
    const sufijo = randomUUID().slice(0, 12);
    env.ATLAS_DEMO_PROJECT = `Implementación Biblioteca Atlas ${sufijo}`;
    env.ATLAS_DEMO_TASK = `Verificación de asignación ${sufijo}`;
    const proyecto = await datos('POST', '/api/proyectos', 201, { headers: auth(), data: { nombre: env.ATLAS_DEMO_PROJECT, estado: 'ACTIVE' } });
    idProyecto = proyecto.id_proyecto;
    await datos('POST', `/api/proyectos/${idProyecto}/miembros`, 201, { headers: auth(), data: { correo: operador.usuario.correo } });
    const tarea = await datos('POST', '/api/tareas', 201, { headers: auth(), data: { id_proyecto: idProyecto, titulo: env.ATLAS_DEMO_TASK, asignados: [operador.usuario.id_usuario] } });
    idTarea = tarea.id_tarea;
    return limpiar;
  } catch (error) {
    try { await limpiar(); } catch (limpieza) { throw new AggregateError([error, limpieza], 'Preparación y limpieza de demostración fallidas'); }
    throw error;
  }
}
