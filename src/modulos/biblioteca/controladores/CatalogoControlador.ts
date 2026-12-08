import type { RequestHandler } from 'express';
import { altaLibroDto, edicionLibroDto, consultaLibrosDto, idLibroDto,
  altaEjemplarDto, edicionEjemplarDto } from '../dtos/catalogo.dto.js';
import type { CatalogoServicio } from '../servicios/CatalogoServicio.js';
import { identidadRequerida } from '../../seguridad/intermediarios/autenticacion.js';

export class CatalogoControlador {
  constructor(private readonly catalogo: CatalogoServicio) {}
  listarLibros: RequestHandler = async (req, res) => {
    res.json(await this.catalogo.listarLibros(consultaLibrosDto.parse(req.query)));
  };
  obtenerLibro: RequestHandler = async (req, res) => {
    res.json(await this.catalogo.obtenerLibro(idLibroDto.parse(req.params.id)));
  };
  crearLibro: RequestHandler = async (req, res) => {
    const dato = await this.catalogo.crearLibro(altaLibroDto.parse(req.body), identidadRequerida(req).id_usuario);
    res.status(201).json(dato);
  };
  editarLibro: RequestHandler = async (req, res) => {
    res.json(await this.catalogo.editarLibro(idLibroDto.parse(req.params.id),
      edicionLibroDto.parse(req.body), identidadRequerida(req).id_usuario));
  };
  eliminarLibro: RequestHandler = async (req, res) => {
    await this.catalogo.eliminarLibro(idLibroDto.parse(req.params.id), identidadRequerida(req).id_usuario);
    res.status(204).send();
  };
  listarEjemplares: RequestHandler = async (req, res) => {
    res.json(await this.catalogo.listarEjemplares(idLibroDto.parse(req.params.id)));
  };
  crearEjemplar: RequestHandler = async (req, res) => {
    res.status(201).json(await this.catalogo.crearEjemplar(idLibroDto.parse(req.params.id),
      altaEjemplarDto.parse(req.body), identidadRequerida(req).id_usuario));
  };
  editarEjemplar: RequestHandler = async (req, res) => {
    res.json(await this.catalogo.editarEjemplar(idLibroDto.parse(req.params.id),
      edicionEjemplarDto.parse(req.body), identidadRequerida(req).id_usuario));
  };
}
