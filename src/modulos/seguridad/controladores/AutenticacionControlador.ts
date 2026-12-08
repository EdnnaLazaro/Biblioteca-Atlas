import type { RequestHandler } from 'express';
import { registroDto, loginDto, tokenDto } from '../dtos/seguridad.dto.js';
import type { AutenticacionServicio } from '../servicios/AutenticacionServicio.js';
import type { UsuariosServicio } from '../servicios/UsuariosServicio.js';
import { identidadRequerida } from '../intermediarios/autenticacion.js';

export class AutenticacionControlador {
  constructor(private readonly auth: AutenticacionServicio, private readonly usuarios: UsuariosServicio) {}

  registrar: RequestHandler = async (req, res) => {
    const resultado = await this.auth.registrar(registroDto.parse(req.body));
    res.status(201).json(resultado);
  };
  login: RequestHandler = async (req, res) => {
    res.json(await this.auth.iniciarSesion(loginDto.parse(req.body)));
  };
  refresh: RequestHandler = async (req, res) => {
    const { refreshToken } = tokenDto.parse(req.body);
    res.json(await this.auth.renovar(refreshToken));
  };
  logout: RequestHandler = async (req, res) => {
    const { refreshToken } = tokenDto.parse(req.body);
    await this.auth.cerrarSesion(refreshToken);
    res.status(204).send();
  };
  perfil: RequestHandler = async (req, res) => {
    const actor = identidadRequerida(req);
    res.json(await this.usuarios.obtener(actor.id_usuario, actor));
  };
}
