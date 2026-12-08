export class ErrorAplicacion extends Error {
  constructor(
    public readonly estado: number,
    public readonly titulo: string,
    public readonly detalle: string,
    public readonly tipo = 'about:blank'
  ) {
    super(detalle);
    this.name = 'ErrorAplicacion';
  }
}

export const errorNoAutorizado = () => new ErrorAplicacion(401, 'No autorizado', 'Credenciales o sesión no válidas');
export const errorProhibido = () => new ErrorAplicacion(403, 'Acceso denegado', 'No tienes permiso para realizar esta operación');
