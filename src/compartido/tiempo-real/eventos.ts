/** Eventos de dominio emitidos únicamente después de confirmar la operación. */
export type EventoPms =
  | { tipo: 'task:created' | 'task:status_updated'; id_proyecto: number; id_tarea: number; estado: string }
  | { tipo: 'project:member_added'; id_proyecto: number; id_usuario: number };
export type PublicadorPms = (evento: EventoPms) => Promise<void>;
export function publicarEvento(publicar: PublicadorPms | undefined, evento: EventoPms): void {
  if (publicar) void Promise.resolve().then(() => publicar(evento)).catch(() => {
    console.error(JSON.stringify({ componente: 'websocket', evento: 'fallo_publicacion' }));
  });
}
