import type { RequestHandler } from 'express';

/** Contrato JSON público. No modifica descargas ni respuestas sin cuerpo. */
export const contratoApi: RequestHandler = (req, res, next) => {
  res.vary('X-Atlas-Contrato');
  res.set('Cache-Control', 'no-store');
  if (req.get('X-Atlas-Contrato') === 'legacy') return next();
  const json = res.json.bind(res);
  res.json = (contenido: unknown) => {
    if (res.statusCode < 200 || res.statusCode >= 300 || res.statusCode === 204) return json(contenido);
    const obj = contenido && typeof contenido === 'object' && !Array.isArray(contenido)
      ? contenido as Record<string, unknown> : null;
    const pag = obj?.meta as Record<string, unknown> | undefined;
    const paginado = Array.isArray(obj?.datos) && !!pag && typeof pag.total === 'number';
    return json({ success: true, data: paginado ? obj?.datos : contenido,
      message: typeof obj?.mensaje === 'string' ? obj.mensaje : (res.statusCode === 201 ? 'Recurso creado' : 'Operación exitosa'),
      meta: paginado && pag ? { page: pag.pagina, limit: pag.limite, totalPages: pag.paginas, totalRecords: pag.total } : null });
  };
  next();
};
