import { randomUUID } from 'node:crypto';
import type { AlmacenCache } from './cache.js';
import { CachePms } from './cache.js';
// Interfaz mínima del cliente redis v4. El import es opcional para el modo sin Redis.
interface ClienteRedis {
  isReady: boolean;
  isOpen: boolean;
  on(evento: 'error', fn: (e: Error) => void): unknown;
  connect(): Promise<unknown>;
  disconnect(): Promise<unknown>;
  ping(): Promise<string>;
  get(clave:string): Promise<string|null>;
  set(clave:string,valor:string,opciones?:{EX:number}): Promise<unknown>;
  eval(script:string, opciones:{keys:string[];arguments:string[]}): Promise<unknown>;
}
function plazo<T>(operacion: Promise<T>, ms = 350): Promise<T> {
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error('Redis: tiempo de espera agotado')),ms);
    operacion.then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});
  });
}
const CLAVE_GENERACION = 'atlas:cache:pms:generacion:v1';
// Si Redis expulsa la clave, una generación aleatoria impide revivir lecturas antiguas.
const LEER_GENERACION = `local v = redis.call('GET', KEYS[1]);
if not v then v = ARGV[1]; redis.call('SET', KEYS[1], v); end;
return v`;
export async function prepararCacheRedis(url?: string, ttl = 120): Promise<CachePms> {
  if (!url) return new CachePms(undefined,ttl);
  const modulo = 'redis';
  const {createClient} = await import(modulo) as {createClient: (opciones:unknown)=>ClienteRedis};
  const cliente = createClient({url,disableOfflineQueue:true,socket:{connectTimeout:1000,reconnectStrategy:(intentos:number)=>Math.min(1000+intentos*250,5000)}});
  cliente.on('error',()=>{/* La API continúa usando PostgreSQL. */});
  void cliente.connect().catch(()=>{});
  const almacen:AlmacenCache = {
    disponible:()=>cliente.isReady,
    ping:()=>plazo(cliente.ping()),
    get:clave=>plazo(cliente.get(clave)),
    set:(clave,valor,segundos)=>plazo(cliente.set(clave,valor,{EX:segundos})),
    revisionCompartida:async()=>{
      const valor = await plazo(cliente.eval(LEER_GENERACION,{keys:[CLAVE_GENERACION],arguments:[randomUUID()]}));
      if (typeof valor !== 'string' || !valor) throw new Error('Generación Redis inválida');
      return valor;
    },
    rotarRevision:async()=>{ await plazo(cliente.set(CLAVE_GENERACION,randomUUID())); },
    cerrar:async()=>{if(cliente.isOpen) await cliente.disconnect();}
  };
  return new CachePms(almacen,ttl);
}
