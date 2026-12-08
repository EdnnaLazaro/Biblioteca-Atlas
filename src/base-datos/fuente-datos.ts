/** Define la conexión PostgreSQL, las entidades y las migraciones de TypeORM. */
import { CrearReportesGenerados1795900000000 } from './migraciones/1795900000000-CrearReportesGenerados.js';
import { IndicesPaginacion1795800000000 } from './migraciones/1795800000000-IndicesPaginacion.js';
import { CrearConfiguraciones1795700000000 } from './migraciones/1795700000000-CrearConfiguraciones.js';
import { CrearAdjuntos1795600000000 } from './migraciones/1795600000000-CrearAdjuntos.js';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { Configuracion } from '../configuracion/configuracion.js';
import { Usuario } from './entidades/Usuario.js';
import { Rol } from './entidades/Rol.js';
import { UsuarioRol } from './entidades/UsuarioRol.js';
import { Sesion } from './entidades/Sesion.js';
import { Auditoria } from './entidades/Auditoria.js';
import { Libro } from './entidades/Libro.js';
import { Ejemplar } from './entidades/Ejemplar.js';
import { Miembro } from './entidades/Miembro.js';
import { Prestamo } from './entidades/Prestamo.js';
import { Devolucion } from './entidades/Devolucion.js';
import { Proyecto } from './entidades/Proyecto.js';
import { MiembroProyecto } from './entidades/MiembroProyecto.js';
import { Tarea } from './entidades/Tarea.js';
import { AsignacionTarea } from './entidades/AsignacionTarea.js';
import { HistorialEstadoTarea } from './entidades/HistorialEstadoTarea.js';
import { Seguimiento } from './entidades/Seguimiento.js';
import { Notificacion } from './entidades/Notificacion.js';
import { CrearNotificaciones1795500000000 } from './migraciones/1795500000000-CrearNotificaciones.js';
import { CrearSeguimientosPms1795300000000 } from './migraciones/1795300000000-CrearSeguimientosPms.js';
import { IndicesConsultaAuditoria1795400000000 } from './migraciones/1795400000000-IndicesConsultaAuditoria.js';
import { CrearTareasPms1795200000000 } from './migraciones/1795200000000-CrearTareasPms.js';
import { CrearProyectosPms1795100000000 } from './migraciones/1795100000000-CrearProyectosPms.js';
import { CrearPrestamosDevoluciones1795000000000 } from './migraciones/1795000000000-CrearPrestamosDevoluciones.js';
import { CrearMiembros1794800000000 } from './migraciones/1794800000000-CrearMiembros.js';
import { CrearCatalogo1794700000000 } from './migraciones/1794700000000-CrearCatalogo.js';
import { CrearSeguridad1794600000000 } from './migraciones/1794600000000-CrearSeguridad.js';
import { SolicitudesLectores1794900000000 } from './migraciones/1794900000000-SolicitudesLectores.js';

export function crearFuenteDatos(c: Configuracion): DataSource {
  return new DataSource({
    type: 'postgres',
    url: c.urlBaseDatos,
    entities: [Usuario, Rol, UsuarioRol, Sesion, Auditoria, Libro, Ejemplar, Miembro, Prestamo, Devolucion, Proyecto, MiembroProyecto, Tarea, AsignacionTarea, HistorialEstadoTarea, Seguimiento, Notificacion],
    migrations: [CrearSeguridad1794600000000, CrearCatalogo1794700000000, CrearMiembros1794800000000, SolicitudesLectores1794900000000, CrearPrestamosDevoluciones1795000000000, CrearProyectosPms1795100000000, CrearTareasPms1795200000000, CrearSeguimientosPms1795300000000, IndicesConsultaAuditoria1795400000000, CrearNotificaciones1795500000000, CrearAdjuntos1795600000000, CrearConfiguraciones1795700000000, IndicesPaginacion1795800000000, CrearReportesGenerados1795900000000],
    synchronize: false,
    migrationsRun: false,
    logging: c.entorno === 'development' ? ['error'] : false,
    ssl: (c.sslBaseDatos ?? (c.entorno === 'production' ? 'verify-full' : 'disable')) === 'verify-full'
      ? { rejectUnauthorized: true } : false,
    connectTimeoutMS: 5000
  });
}
