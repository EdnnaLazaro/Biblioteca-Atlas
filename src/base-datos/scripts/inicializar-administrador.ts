import bcrypt from 'bcrypt';
import { cargarConfiguracion } from '../../configuracion/configuracion.js';
import { crearFuenteDatos } from '../fuente-datos.js';
import { Usuario } from '../entidades/Usuario.js';
import { Rol } from '../entidades/Rol.js';
import { UsuarioRol } from '../entidades/UsuarioRol.js';
import { registroDto, validarDominioInstitucional } from '../../modulos/seguridad/dtos/seguridad.dto.js';
import { auditar } from '../../modulos/seguridad/servicios/auditoria.js';

const c = cargarConfiguracion();
const valores = registroDto.parse({
  nombre: process.env.BOOTSTRAP_ADMIN_NAME,
  correo: process.env.BOOTSTRAP_ADMIN_EMAIL,
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD
});
if (!validarDominioInstitucional(valores.correo, c.dominiosInstitucionales)) {
  throw new Error('El administrador debe tener correo institucional autorizado');
}
const baseDatos = crearFuenteDatos(c);
try {
  await baseDatos.initialize();
  await baseDatos.transaction(async m => {
    const rol = await m.getRepository(Rol).findOneByOrFail({ nombre: 'SUPER_ADMIN' });
    const existenteAdmin = await m.getRepository(UsuarioRol).findOneBy({ id_rol: rol.id_rol });
    if (existenteAdmin) throw new Error('Ya existe un SUPER_ADMIN; el comando inicial no admite ejecuciones adicionales');
    const existeUsuario = await m.getRepository(Usuario).findOneBy({ correo: valores.correo });
    if (existeUsuario) throw new Error('El correo ya existe; se rechaza la elevación automática');
    const usuario = await m.getRepository(Usuario).save(m.getRepository(Usuario).create({
      nombre: valores.nombre, correo: valores.correo, activo: true,
      password_hash: await bcrypt.hash(valores.password, c.rondasBcrypt)
    }));
    await m.getRepository(UsuarioRol).save(m.getRepository(UsuarioRol).create({
      id_usuario: usuario.id_usuario, id_rol: rol.id_rol, id_asignado_por: null
    }));
    await auditar(m, usuario.id_usuario, 'ADMIN_INICIAL_CREADO', 'usuarios', usuario.id_usuario);
  });
  process.stdout.write('Administrador inicial creado. Elimina BOOTSTRAP_ADMIN_PASSWORD del archivo .env.\n');
} catch (error) {
  process.stderr.write(`No se creó el administrador: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
} finally {
  if (baseDatos.isInitialized) await baseDatos.destroy();
}
