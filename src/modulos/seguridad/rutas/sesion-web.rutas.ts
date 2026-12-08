import { ErrorAplicacion } from '../../../compartido/errores/ErrorAplicacion.js';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Configuracion } from '../../../configuracion/configuracion.js';
import { loginDto, registroDto } from '../dtos/seguridad.dto.js';
import { AutenticacionServicio } from '../servicios/AutenticacionServicio.js';
import { errorNoAutorizado } from '../../../compartido/errores/ErrorAplicacion.js';
import { asincrono } from '../../../compartido/utilidades/manejador-asincrono.js';

/**
 * Adaptador para la interfaz web. El token de renovación se conserva en una cookie HttpOnly,
 * de modo que nunca se expone al JavaScript del navegador.
 */
const NOMBRE_COOKIE = 'atlas_refresh';
const UNA_SEMANA = 7 * 24 * 60 * 60 * 1000;

function opcionesCookie(config: Configuracion) {
  return {
    httpOnly: true as const,
    secure: config.entorno === 'production',
    sameSite: 'strict' as const,
    path: '/web/sesion'
  };
}

function cookieRefresco(encabezado: string | undefined): string | null {
  const fragmento = (encabezado ?? '').split(';').map(p => p.trim())
    .find(p => p.startsWith(`${NOMBRE_COOKIE}=`));
  if (!fragmento) return null;
  try { return decodeURIComponent(fragmento.slice(NOMBRE_COOKIE.length + 1)); }
  catch { return null; }
}

export function rutasSesionWeb(auth: AutenticacionServicio, configuracion: Configuracion): Router {
  const enrutador = Router();
  const opciones = opcionesCookie(configuracion);
  const limitador = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10,
    standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (_req, _res, next) => next(new ErrorAplicacion(429, 'Demasiados intentos', 'Intenta más tarde'))
  });

  // Rechaza operaciones con cookies iniciadas desde otro origen.
  enrutador.use((req, _res, next) => {
    if (req.method !== 'POST') return next();
    const origen = req.get('origin');
    if (origen) {
      try {
        const url = new URL(origen);
        if (url.host !== req.get('host') || !['http:', 'https:'].includes(url.protocol)) {
          return next(errorNoAutorizado());
        }
      } catch { return next(errorNoAutorizado()); }
    }
    next();
  });

  enrutador.post('/registrar', limitador, asincrono(async (req, res) => {
    const resultado = await auth.registrar(registroDto.parse(req.body));
    res.cookie(NOMBRE_COOKIE, resultado.tokens.refreshToken, { ...opciones, maxAge: UNA_SEMANA });
    res.set('Cache-Control', 'no-store');
    res.status(201).json({ usuario: resultado.usuario, accessToken: resultado.tokens.accessToken,
      expiresIn: resultado.tokens.expiresIn });
  }));

  enrutador.post('/login', limitador, asincrono(async (req, res) => {
    const resultado = await auth.iniciarSesion(loginDto.parse(req.body));
    res.cookie(NOMBRE_COOKIE, resultado.tokens.refreshToken, { ...opciones, maxAge: UNA_SEMANA });
    res.set('Cache-Control', 'no-store');
    res.json({ usuario: resultado.usuario, accessToken: resultado.tokens.accessToken,
      expiresIn: resultado.tokens.expiresIn });
  }));

  enrutador.post('/renovar', asincrono(async (req, res) => {
    const anterior = cookieRefresco(req.get('cookie'));
    if (!anterior) throw errorNoAutorizado();
    try {
      const tokens = await auth.renovar(anterior);
      res.cookie(NOMBRE_COOKIE, tokens.refreshToken, { ...opciones, maxAge: UNA_SEMANA });
      res.set('Cache-Control', 'no-store');
      res.json({ accessToken: tokens.accessToken, expiresIn: tokens.expiresIn });
    } catch (error) {
      res.clearCookie(NOMBRE_COOKIE, opciones);
      throw error;
    }
  }));

  enrutador.post('/salir', asincrono(async (req, res) => {
    const anterior = cookieRefresco(req.get('cookie'));
    if (anterior) {
      try { await auth.cerrarSesion(anterior); }
      catch { /* El token podría haber expirado; eliminar cookie igualmente. */ }
    }
    res.clearCookie(NOMBRE_COOKIE, opciones);
    res.set('Cache-Control', 'no-store');
    res.status(204).send();
  }));

  return enrutador;
}
