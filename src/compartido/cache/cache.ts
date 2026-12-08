/** Gestiona la caché PMS y la invalidación de lecturas tras escrituras exitosas. */
import { createHash, randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
export interface AlmacenCache {
  get(clave: string): Promise<string | null>;
  set(clave: string, valor: string, ttl: number): Promise<unknown>;
  disponible(): boolean;
  cerrar(): Promise<void>;
  ping?(): Promise<unknown>;
  revisionCompartida?(): Promise<string>;
  rotarRevision?(): Promise<void>;
}
export type EstadoCache = 'HIT' | 'MISS' | 'BYPASS';
export class CachePms {
  private readonly instancia = randomUUID();
  private revision = 0;
  private revisionPendiente?: number;
  constructor(private readonly almacen?: AlmacenCache, readonly ttl = 120) {}
  estado() { return !this.almacen ? 'DESACTIVADO' : this.almacen.disponible() ? 'OK' : 'NO_DISPONIBLE'; }
  async comprobarEstado(): Promise<'DESACTIVADO' | 'OK' | 'NO_DISPONIBLE'> {
    if (!this.almacen) return 'DESACTIVADO';
    if (!this.almacen.disponible() || !this.almacen.ping) return 'NO_DISPONIBLE';
    try { return await this.almacen.ping() === 'PONG' ? 'OK' : 'NO_DISPONIBLE'; }
    catch { return 'NO_DISPONIBLE'; }
  }
  /** Invalida localmente y publica una nueva generación antes de confirmar la escritura. */
  async invalidar(): Promise<void> {
    this.revision++;
    if (!this.almacen?.rotarRevision) return;
    this.revisionPendiente = this.revision;
    await this.sincronizarRevision();
  }
  private async sincronizarRevision(): Promise<boolean> {
    const pendiente = this.revisionPendiente;
    if (pendiente === undefined) return true;
    if (!this.almacen?.disponible() || !this.almacen.rotarRevision) return false;
    try {
      await this.almacen.rotarRevision();
      if (this.revisionPendiente === pendiente) this.revisionPendiente = undefined;
      return this.revisionPendiente === undefined;
    } catch {
      console.warn(JSON.stringify({componente:'cache',evento:'fallo_invalidacion_distribuida'}));
      return false;
    }
  }
  async leer<T>(ruta: string, contexto: unknown, cargar: () => Promise<T>): Promise<{datos:T; estado:EstadoCache}> {
    const a = this.almacen;
    if (!a?.disponible()) return {datos:await cargar(),estado:'BYPASS'};
    let generacion = 'local';
    const revision = this.revision;
    if (!await this.sincronizarRevision()) return {datos:await cargar(),estado:'BYPASS'};
    try {
      if (a.revisionCompartida) generacion = await a.revisionCompartida();
    } catch { return {datos:await cargar(),estado:'BYPASS'}; }
    const clave = `atlas:cache:pms:${this.instancia}:${revision}:${generacion}:${ruta}:${createHash('sha256').update(JSON.stringify(contexto)).digest('hex')}`;
    try {
      const valor = await a.get(clave);
      if (valor !== null) return {datos:JSON.parse(valor) as T,estado:'HIT'};
    } catch { return {datos:await cargar(),estado:'BYPASS'}; }
    const datos = await cargar();
    try { await a.set(clave,JSON.stringify(datos),this.ttl); }
    catch { return {datos,estado:'BYPASS'}; }
    return {datos,estado:'MISS'};
  }
  async cerrar() { await this.almacen?.cerrar(); }
}
/** Invalidación tras una operación exitosa, antes de entregar su respuesta.
 * Las claves de generaciones anteriores expiran por TTL. */
export function invalidarEscriturasPms(cache: CachePms): RequestHandler {
  return (req,res,next) => {
    if (!['POST','PUT','PATCH','DELETE'].includes(req.method) || !/^\/(projects|proyectos|tasks|tareas|usuarios)(\/|$)/.test(req.path)) return next();
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode < 200 || res.statusCode >= 300) return json(body);
      void cache.invalidar().then(() => { json(body); }).catch(next);
      return res;
    };
    next();
  };
}
