import type { RequestHandler } from 'express';
import { publicarEvento, type PublicadorPms } from '../../../compartido/tiempo-real/eventos.js';
import { identidadRequerida } from '../../seguridad/intermediarios/autenticacion.js';
import { agregarMiembroDto, crearProyectoDto, editarProyectoDto, idProyectoDto, listarProyectosDto } from '../dtos/proyectos.dto.js';
import type { ProyectosServicio } from '../servicios/ProyectosServicio.js';

export class ProyectosControlador {
  constructor(private readonly servicio: ProyectosServicio, private readonly publicarPms?: PublicadorPms) {}
  listar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.listar(listarProyectosDto.parse(req.query), identidadRequerida(req)));
  };
  verificarAcceso: RequestHandler = async (req, _res, next) => {
    await this.servicio.verificarAcceso(idProyectoDto.parse(req.params.id), identidadRequerida(req));
    next();
  };
  obtener: RequestHandler = async (req, res) => {
    res.json(await this.servicio.obtener(idProyectoDto.parse(req.params.id), identidadRequerida(req)));
  };
  crear: RequestHandler = async (req, res) => {
    res.status(201).json(await this.servicio.crear(crearProyectoDto.parse(req.body), identidadRequerida(req)));
  };
  editar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.editar(idProyectoDto.parse(req.params.id), editarProyectoDto.parse(req.body), identidadRequerida(req)));
  };
  eliminar: RequestHandler = async (req, res) => {
    res.json(await this.servicio.eliminar(idProyectoDto.parse(req.params.id), identidadRequerida(req)));
  };
  usuariosDisponibles: RequestHandler = async (req, res) => {
    res.json(await this.servicio.usuariosDisponibles(idProyectoDto.parse(req.params.id), identidadRequerida(req)));
  };
  agregarMiembro: RequestHandler = async (req, res) => {
    const miembro = await this.servicio.agregarMiembro(idProyectoDto.parse(req.params.id),
      agregarMiembroDto.parse(req.body).correo, identidadRequerida(req));
    publicarEvento(this.publicarPms, { tipo: 'project:member_added', id_proyecto: miembro.id_proyecto, id_usuario: miembro.id_usuario });
    res.status(201).json(miembro);
  };
  quitarMiembro: RequestHandler = async (req, res) => {
    res.json(await this.servicio.quitarMiembro(idProyectoDto.parse(req.params.id),
      idProyectoDto.parse(req.params.usuarioId), identidadRequerida(req)));
  };
}
