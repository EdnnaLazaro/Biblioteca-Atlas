import type { RequestHandler } from 'express';
import { publicarEvento, type PublicadorPms } from '../../../compartido/tiempo-real/eventos.js';
import { identidadRequerida } from '../../seguridad/intermediarios/autenticacion.js';
import { asignarTareaDto, cambiarEstadoTareaDto, crearTareaDto, editarTareaDto,
  idTareaDto, listarTareasDto } from '../dtos/tareas.dto.js';
import type { TareasServicio } from '../servicios/TareasServicio.js';
import { crearSeguimientoDto, listarSeguimientosDto } from '../dtos/seguimientos.dto.js';

export class TareasControlador {
  constructor(private readonly servicio: TareasServicio, private readonly publicarPms?: PublicadorPms) {}
  listar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.listar(listarTareasDto.parse(req.query), identidadRequerida(req)));
  };
  misTareas: RequestHandler = async (req, res) => {
    res.json(await this.servicio.listar(listarTareasDto.parse(req.query), identidadRequerida(req), true));
  };
  obtener: RequestHandler = async (req, res) => {
    res.json(await this.servicio.obtener(idTareaDto.parse(req.params.id), identidadRequerida(req)));
  };
  crear: RequestHandler = async (req, res) => {
    const tarea = await this.servicio.crear(crearTareaDto.parse(req.body), identidadRequerida(req));
    publicarEvento(this.publicarPms, { tipo: 'task:created', id_proyecto: tarea.id_proyecto, id_tarea: tarea.id_tarea, estado: tarea.estado });
    res.status(201).json(tarea);
  };
  editar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.editar(idTareaDto.parse(req.params.id), editarTareaDto.parse(req.body), identidadRequerida(req)));
  };
  cambiarEstado: RequestHandler = async (req, res) => {
    const tarea = await this.servicio.cambiarEstado(idTareaDto.parse(req.params.id),
      cambiarEstadoTareaDto.parse(req.body).estado, identidadRequerida(req));
    if (tarea.estado_anterior !== tarea.estado) publicarEvento(this.publicarPms, { tipo: 'task:status_updated', id_proyecto: tarea.id_proyecto, id_tarea: tarea.id_tarea, estado: tarea.estado });
    res.json(tarea);
  };
  listarSeguimientos: RequestHandler = async (req, res) => {
    res.json(await this.servicio.listarSeguimientos(idTareaDto.parse(req.params.id),
      listarSeguimientosDto.parse(req.query), identidadRequerida(req)));
  };
  agregarSeguimiento: RequestHandler = async (req, res) => {
    res.status(201).json(await this.servicio.agregarSeguimiento(idTareaDto.parse(req.params.id),
      crearSeguimientoDto.parse(req.body), identidadRequerida(req)));
  };
  historial: RequestHandler = async (req, res) => {
    res.json(await this.servicio.historial(idTareaDto.parse(req.params.id), identidadRequerida(req)));
  };
  usuariosDisponibles: RequestHandler = async (req, res) => {
    res.json(await this.servicio.usuariosDisponibles(idTareaDto.parse(req.params.id), identidadRequerida(req)));
  };
  asignar: RequestHandler = async (req, res) => {
    res.status(201).json(await this.servicio.asignar(idTareaDto.parse(req.params.id),
      asignarTareaDto.parse(req.body).id_usuario, identidadRequerida(req)));
  };
  quitarAsignacion: RequestHandler = async (req, res) => {
    res.json(await this.servicio.retirarAsignacion(idTareaDto.parse(req.params.id),
      idTareaDto.parse(req.params.usuarioId), identidadRequerida(req)));
  };
  eliminar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.eliminar(idTareaDto.parse(req.params.id), identidadRequerida(req)));
  };
}
