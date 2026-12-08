import { z } from 'zod';

export const filtrosReportesDto = z.strictObject({
  fecha_desde: z.iso.date().optional(),
  fecha_hasta: z.iso.date().optional()
}).refine(f => !f.fecha_desde || !f.fecha_hasta || f.fecha_desde <= f.fecha_hasta, {
  path: ['fecha_hasta'], message: 'La fecha inicial no puede superar la final'
}).refine(f => {
  if (!f.fecha_desde || !f.fecha_hasta) return true;
  return (Date.parse(f.fecha_hasta) - Date.parse(f.fecha_desde)) / 86400000 <= 365;
}, { path: ['fecha_hasta'], message: 'El periodo no puede superar 366 dias' });

export type FiltrosReportesDto = z.infer<typeof filtrosReportesDto>;
