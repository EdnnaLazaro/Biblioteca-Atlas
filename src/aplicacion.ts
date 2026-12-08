/** Configura Express, los intermediarios de seguridad, las rutas y la documentación OpenAPI. */
import { rutasReportesPdf } from './modulos/reportes/rutas/reportes-pdf.rutas.js';
import { ReportesGeneradosServicio } from './modulos/reportes/servicios/ReportesGeneradosServicio.js';
import type { PublicadorCorreo } from './compartido/colas/publicacion-correo.js';
import { CachePms, invalidarEscriturasPms } from './compartido/cache/cache.js';
import { LecturasCachePms } from './modulos/pms/servicios/LecturasCachePms.js';
import { contratoApi } from './compartido/intermediarios/contrato.js';
import { rutasContratoPms } from './modulos/pms/rutas/contrato.rutas.js';
import { rutasConfiguraciones } from './modulos/configuraciones/rutas.js';
import { rutasAdjuntos } from './modulos/adjuntos/rutas.js';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import type { DataSource } from 'typeorm';
import type { Configuracion } from './configuracion/configuracion.js';
import { AutenticacionServicio } from './modulos/seguridad/servicios/AutenticacionServicio.js';
import { UsuariosServicio } from './modulos/seguridad/servicios/UsuariosServicio.js';
import { AutenticacionControlador } from './modulos/seguridad/controladores/AutenticacionControlador.js';
import { UsuariosControlador } from './modulos/seguridad/controladores/UsuariosControlador.js';
import { autenticacion } from './modulos/seguridad/intermediarios/autenticacion.js';
import { rutasAutenticacion, rutasUsuarios } from './modulos/seguridad/rutas/seguridad.rutas.js';
import { rutasSesionWeb } from './modulos/seguridad/rutas/sesion-web.rutas.js';
import { ErrorAplicacion } from './compartido/errores/ErrorAplicacion.js';
import { especificacionOpenAPI } from './compartido/swagger/openapi.js';
import { noEncontrado, manejarErrores } from './compartido/intermediarios/errores.js';
import { asincrono } from './compartido/utilidades/manejador-asincrono.js';
import { CatalogoServicio } from './modulos/biblioteca/servicios/CatalogoServicio.js';
import { CatalogoControlador } from './modulos/biblioteca/controladores/CatalogoControlador.js';
import { rutasCatalogo, rutasEjemplares } from './modulos/biblioteca/rutas/catalogo.rutas.js';
import { MiembrosServicio } from './modulos/biblioteca/servicios/MiembrosServicio.js';
import { MiembrosControlador } from './modulos/biblioteca/controladores/MiembrosControlador.js';
import { rutasMiembros } from './modulos/biblioteca/rutas/miembros.rutas.js';
import { PrestamosServicio } from './modulos/biblioteca/servicios/PrestamosServicio.js';
import { PrestamosControlador } from './modulos/biblioteca/controladores/PrestamosControlador.js';
import { rutasPrestamos } from './modulos/biblioteca/rutas/prestamos.rutas.js';
import { ProyectosServicio } from './modulos/pms/servicios/ProyectosServicio.js';
import { ProyectosControlador } from './modulos/pms/controladores/ProyectosControlador.js';
import { rutasProyectos } from './modulos/pms/rutas/proyectos.rutas.js';
import { TareasServicio } from './modulos/pms/servicios/TareasServicio.js';
import { TareasControlador } from './modulos/pms/controladores/TareasControlador.js';
import { rutasTareas } from './modulos/pms/rutas/tareas.rutas.js';
import { AuditoriaServicio } from './modulos/auditoria/servicios/AuditoriaServicio.js';
import { AuditoriaControlador } from './modulos/auditoria/controladores/AuditoriaControlador.js';
import { rutasAuditoria } from './modulos/auditoria/rutas/auditoria.rutas.js';
import { NotificacionesServicio } from './modulos/notificaciones/servicios/NotificacionesServicio.js';
import { NotificacionesControlador } from './modulos/notificaciones/controladores/NotificacionesControlador.js';
import { rutasNotificaciones } from './modulos/notificaciones/rutas/notificaciones.rutas.js';
import { ReportesServicio } from './modulos/reportes/servicios/ReportesServicio.js';
import { ReportesControlador } from './modulos/reportes/controladores/ReportesControlador.js';
import { rutasReportes } from './modulos/reportes/rutas/reportes.rutas.js';

import type { PublicadorPms } from './compartido/tiempo-real/eventos.js';

export function crearAplicacion(baseDatos: DataSource, c: Configuracion, cache = new CachePms(), publicarCorreo?: PublicadorCorreo, habilitarReportesPdf = false, publicarPms?: PublicadorPms) {
  const aplicacion = express();
  aplicacion.disable('x-powered-by');
  if (c.entorno === 'production') aplicacion.set('trust proxy', 1);
  aplicacion.use(helmet());
  aplicacion.use(cors({
    origin: (origen, aceptar) => {
      if (!origen || c.origenesPermitidos.includes(origen)) return aceptar(null, true);
      return aceptar(new ErrorAplicacion(403, 'Origen no autorizado', 'Origen CORS no permitido'));
    }
  }));
  aplicacion.use('/api', contratoApi);
  aplicacion.use('/api', invalidarEscriturasPms(cache));
  aplicacion.use(express.json({ limit: '50kb' }));
  aplicacion.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 1000,
    standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (_req, _res, next) => next(new ErrorAplicacion(429, 'Demasiadas solicitudes', 'Límite por IP alcanzado'))
  }));

  const servicioAutenticacion = new AutenticacionServicio(baseDatos, c, publicarCorreo);
  const servicioUsuarios = new UsuariosServicio(baseDatos, c, publicarCorreo);
  const proteger = autenticacion(baseDatos, c);
  aplicacion.use('/api/auth', rutasAutenticacion(new AutenticacionControlador(servicioAutenticacion, servicioUsuarios), proteger));
  aplicacion.use('/web/sesion', rutasSesionWeb(servicioAutenticacion, c));
  aplicacion.use('/api/usuarios', rutasUsuarios(new UsuariosControlador(servicioUsuarios), proteger));
  const controladorCatalogo = new CatalogoControlador(new CatalogoServicio(baseDatos));
  aplicacion.use('/api/libros', rutasCatalogo(controladorCatalogo, proteger));
  aplicacion.use('/api/ejemplares', rutasEjemplares(controladorCatalogo, proteger));
  aplicacion.use('/api/miembros', rutasMiembros(new MiembrosControlador(new MiembrosServicio(baseDatos)), proteger));
  aplicacion.use('/api/prestamos', rutasPrestamos(new PrestamosControlador(new PrestamosServicio(baseDatos)), proteger));
  const proyectos = new ProyectosServicio(baseDatos);
  const tareas = new TareasServicio(baseDatos, publicarCorreo);
  const lecturas = new LecturasCachePms(baseDatos, cache, proyectos, tareas);
  const controladorProyectos = new ProyectosControlador(proyectos, publicarPms);
  aplicacion.use('/api/proyectos', rutasProyectos(controladorProyectos, proteger, lecturas));
  const controladorTareas = new TareasControlador(tareas, publicarPms);
  aplicacion.use('/api/tareas', rutasTareas(controladorTareas, proteger));
  aplicacion.use('/api', rutasContratoPms(controladorProyectos, controladorTareas, proteger, lecturas));
  aplicacion.use('/api/projects', rutasProyectos(controladorProyectos, proteger, lecturas));
  aplicacion.use('/api/tasks', rutasTareas(controladorTareas, proteger));
  aplicacion.use('/api/auditoria', rutasAuditoria(new AuditoriaControlador(new AuditoriaServicio(baseDatos)), proteger));
  aplicacion.use('/api/notificaciones', rutasNotificaciones(new NotificacionesControlador(new NotificacionesServicio(baseDatos)), proteger));
  if (habilitarReportesPdf) aplicacion.use('/api/reportes/pdf', rutasReportesPdf(new ReportesGeneradosServicio(baseDatos), proteger));
  aplicacion.use('/api/reportes', rutasReportes(new ReportesControlador(new ReportesServicio(baseDatos)), proteger));
  aplicacion.use('/api/configuraciones', rutasConfiguraciones(baseDatos, proteger));
  aplicacion.use('/api/adjuntos', rutasAdjuntos(baseDatos, proteger));
  aplicacion.get('/api/health', asincrono(async (_req, res) => {
    try {
      await baseDatos.query('SELECT 1');
    } catch {
      throw new ErrorAplicacion(503, 'Servicio no disponible', 'No se pudo comprobar la conexión con PostgreSQL');
    }
    const redis = await cache.comprobarEstado();
    if (redis === 'NO_DISPONIBLE' || (c.redisUrl && redis === 'DESACTIVADO')) {
      throw new ErrorAplicacion(503, 'Servicio no disponible', 'No se pudo comprobar la conexión con Redis');
    }
    res.json({ estado: 'OK', postgres: 'OK', redis,
      uptime_segundos: Math.floor(process.uptime()), memoria_mb: Math.round(process.memoryUsage().rss / 1024 / 1024) });
  }));
  aplicacion.get('/openapi.json', (_req, res) => res.json(especificacionOpenAPI));
  aplicacion.use('/api-docs', swaggerUi.serve, swaggerUi.setup(especificacionOpenAPI, {
    customSiteTitle: 'Biblioteca Atlas | API REST',
    swaggerOptions: {
      docExpansion: 'none',
      filter: true,
      displayRequestDuration: true,
      persistAuthorization: false,
      validatorUrl: null,
      responseInterceptor: (respuesta: { url?: string; status?: number; obj?: unknown; body?: unknown; text?: string }) => {
        // La autorización se conserva exclusivamente en la sesión de Swagger UI.
        try {
          const url = new URL(respuesta.url ?? '', window.location.origin);
          if (url.origin !== window.location.origin) return respuesta;
          const ui = (window as unknown as { ui?: {
            preauthorizeApiKey: (esquema: string, token: string) => unknown;
            authActions: { logout: (esquemas: string[]) => unknown };
          } }).ui;
          if (!ui) return respuesta;
          if (url.pathname === '/api/auth/logout' && respuesta.status === 204) {
            ui.authActions.logout(['bearerAuth']);
          } else if (['/api/auth/login', '/api/auth/refresh'].includes(url.pathname) && respuesta.status === 200) {
            const cuerpo = respuesta.obj ?? respuesta.body ?? respuesta.text;
            const json = (typeof cuerpo === 'string' ? JSON.parse(cuerpo) : cuerpo) as {
              data?: { tokens?: { accessToken?: string }; accessToken?: string }
            } | undefined;
            const token = json?.data?.tokens?.accessToken ?? json?.data?.accessToken;
            if (typeof token === 'string' && token.length > 0) ui.preauthorizeApiKey('bearerAuth', token);
          }
        } catch { /* La respuesta original queda disponible para la autorización manual. */ }
        return respuesta;
      }
    }
  }));
  const carpetaPublica = fileURLToPath(new URL('../publico/', import.meta.url));
  aplicacion.use('/assets', express.static(join(carpetaPublica, 'recursos'), { index: false, fallthrough: false }));
  aplicacion.get('/', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(join(carpetaPublica, 'index.html'));
  });
  aplicacion.use(noEncontrado);
  aplicacion.use(manejarErrores);
  return aplicacion;
}
