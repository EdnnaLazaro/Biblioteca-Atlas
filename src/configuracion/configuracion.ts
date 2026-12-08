/** Valida la configuración de entorno y los secretos de autenticación. */
import 'dotenv/config';
import { z } from 'zod';

const secreto = z.string().min(32).refine(valor => !valor.startsWith('REEMPLAZAR'), 'Debes configurar un secreto real');

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REDIS_URL: z.string().url().refine(v => /^rediss?:\/\//.test(v), 'Debe ser una URL Redis').optional(),
  REDIS_CACHE_TTL: z.coerce.number().int().min(60).max(300).default(120),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_SSL_MODE: z.enum(['verify-full', 'disable']).optional(),
  DATABASE_URL: z.string().url().refine(v => v.startsWith('postgres://') || v.startsWith('postgresql://'), 'Debe ser una URL PostgreSQL'),
  JWT_ACCESS_SECRET: secreto,
  JWT_REFRESH_SECRET: secreto,
  JWT_ISSUER: z.string().min(1).default('biblioteca-atlas-2'),
  JWT_AUDIENCE: z.string().min(1).default('biblioteca-atlas-api'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(12).default(12),
  INSTITUTIONAL_EMAIL_DOMAINS: z.string().min(1),
  CORS_ORIGINS: z.string().min(1)
});

export type Configuracion = {
  entorno: 'development' | 'test' | 'production';
  puerto: number;
  redisUrl?: string;
  redisTtl?: number;
  urlBaseDatos: string;
  sslBaseDatos?: 'verify-full' | 'disable';
  secretoAcceso: string;
  secretoRenovacion: string;
  emisor: string;
  audiencia: string;
  rondasBcrypt: number;
  dominiosInstitucionales: string[];
  origenesPermitidos: string[];
};

export function cargarConfiguracion(variables: NodeJS.ProcessEnv = process.env): Configuracion {
  const r = esquema.parse(variables);
  if (r.JWT_ACCESS_SECRET === r.JWT_REFRESH_SECRET) {
    throw new Error('Los secretos JWT de acceso y renovación deben ser distintos');
  }
  const dominios = r.INSTITUTIONAL_EMAIL_DOMAINS.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const origenes = r.CORS_ORIGINS.split(',').map(x => x.trim()).filter(Boolean);
  if (!dominios.length || !origenes.length) throw new Error('Configura dominios institucionales y orígenes CORS');
  return {
    entorno: r.NODE_ENV, puerto: r.PORT, redisUrl: r.REDIS_URL, redisTtl: r.REDIS_CACHE_TTL, urlBaseDatos: r.DATABASE_URL, sslBaseDatos: r.DATABASE_SSL_MODE,
    secretoAcceso: r.JWT_ACCESS_SECRET, secretoRenovacion: r.JWT_REFRESH_SECRET,
    emisor: r.JWT_ISSUER, audiencia: r.JWT_AUDIENCE, rondasBcrypt: r.BCRYPT_ROUNDS,
    dominiosInstitucionales: dominios, origenesPermitidos: origenes
  };
}
