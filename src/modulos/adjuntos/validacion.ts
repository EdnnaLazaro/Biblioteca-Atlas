import { ErrorAplicacion } from '../../compartido/errores/ErrorAplicacion.js';
export const LIMITE = 5 * 1024 * 1024;
export function validarArchivo(nombre: string, mime: string, datos: Buffer) {
  // eslint-disable-next-line no-control-regex -- Rechaza caracteres de control en nombres de archivos.
  if (!nombre || nombre.length > 200 || /[\\/\x00-\x1f\x7f]/.test(nombre) || nombre === '.' || nombre === '..') throw new ErrorAplicacion(400,'Nombre inválido','Nombre de archivo no permitido');
  if (!Buffer.isBuffer(datos) || !datos.length || datos.length > LIMITE) throw new ErrorAplicacion(400,'Tamaño inválido','Selecciona un archivo de hasta 5 MiB');
  const ext = nombre.toLowerCase().split('.').pop();
  const valido = (mime === 'application/pdf' && ext === 'pdf' && datos.subarray(0,5).toString() === '%PDF-') ||
    (mime === 'image/png' && ext === 'png' && datos.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ||
    (mime === 'image/jpeg' && (ext === 'jpg' || ext === 'jpeg') && datos.subarray(0,3).equals(Buffer.from([255,216,255])));
  if (!valido) throw new ErrorAplicacion(415,'Formato no permitido','Solo PDF, PNG y JPEG con firma compatible');
}
