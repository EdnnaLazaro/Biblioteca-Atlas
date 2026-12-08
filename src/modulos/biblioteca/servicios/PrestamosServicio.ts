/** Registra préstamos y devoluciones mediante transacciones y bloqueos de concurrencia. */
import type { DataSource, EntityManager, SelectQueryBuilder } from 'typeorm';
import { Prestamo } from '../../../base-datos/entidades/Prestamo.js';
import { Devolucion } from '../../../base-datos/entidades/Devolucion.js';
import { Miembro } from '../../../base-datos/entidades/Miembro.js';
import { Ejemplar } from '../../../base-datos/entidades/Ejemplar.js';
import { Libro } from '../../../base-datos/entidades/Libro.js';
import { Usuario } from '../../../base-datos/entidades/Usuario.js';
import { ErrorAplicacion, errorProhibido } from '../../../compartido/errores/ErrorAplicacion.js';
import { auditar } from '../../seguridad/servicios/auditoria.js';
import type { Identidad } from '../../seguridad/servicios/tokens.js';
import type { AltaPrestamo, ConsultaPrestamos, NuevaDevolucion } from '../dtos/prestamos.dto.js';

function fechaLocalMexico(): string {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const valor = (tipo: string) => partes.find(p => p.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

const esBibliotecario = (actor: Identidad) => actor.roles.some(rol => rol === 'ADMIN' || rol === 'SUPER_ADMIN');
function conflicto(titulo: string, mensaje: string): never { throw new ErrorAplicacion(409, titulo, mensaje); }

function respuestaPrestamo(p: Prestamo & { miembro?: Miembro; ejemplar?: Ejemplar }, d?: Devolucion | null) {
  const ejemplar = p.ejemplar;
  const miembro = p.miembro;
  return {
    id_prestamo: p.id_prestamo, id_miembro: p.id_miembro, id_ejemplar: p.id_ejemplar,
    fecha_prestamo: p.fecha_prestamo, fecha_limite: p.fecha_limite, estado: p.estado,
    vencido: p.estado === 'ACTIVE' && p.fecha_limite < fechaLocalMexico(),
    ejemplar: ejemplar ? { id_ejemplar: ejemplar.id_ejemplar, codigo_inventario: ejemplar.codigo_inventario,
      id_libro: ejemplar.id_libro, libro: ejemplar.libro ? { titulo: ejemplar.libro.titulo } : null } : undefined,
    miembro: miembro ? { id_miembro: miembro.id_miembro, matricula: miembro.matricula,
      usuario: miembro.usuario ? { nombre: miembro.usuario.nombre } : null } : undefined,
    devolucion: d ? { id_devolucion: d.id_devolucion, fecha_devolucion: d.fecha_devolucion,
      observaciones: d.observaciones } : null
  };
}

export class PrestamosServicio {
  constructor(private readonly db: DataSource) {}

  private consulta(manager: EntityManager): SelectQueryBuilder<Prestamo> {
    return manager.getRepository(Prestamo).createQueryBuilder('prestamo')
      .leftJoinAndSelect('prestamo.ejemplar', 'ejemplar')
      .leftJoinAndSelect('ejemplar.libro', 'libro')
      .leftJoinAndSelect('prestamo.miembro', 'miembro')
      .leftJoinAndSelect('miembro.usuario', 'usuario');
  }

  async opciones(buscar = '') {
    const termino = buscar.trim().slice(0, 80);
    const qbMiembros = this.db.getRepository(Miembro).createQueryBuilder('miembro')
      .innerJoinAndSelect('miembro.usuario', 'usuario')
      .where("miembro.estado_solicitud = 'APROBADA' AND miembro.activo = TRUE")
      .andWhere('usuario.activo = TRUE AND usuario.eliminado_en IS NULL');
    const qbEjemplares = this.db.getRepository(Ejemplar).createQueryBuilder('ejemplar')
      .innerJoinAndSelect('ejemplar.libro', 'libro', 'libro.eliminado_en IS NULL')
      .where("ejemplar.estado = 'AVAILABLE' AND ejemplar.eliminado_en IS NULL");
    if (termino) {
      const palabra = `%${termino.replace(/[\\%_]/g, '\\$&')}%`;
      qbMiembros.andWhere('(usuario.nombre ILIKE :palabra OR miembro.matricula ILIKE :palabra)', { palabra });
      qbEjemplares.andWhere('(libro.titulo ILIKE :palabra OR ejemplar.codigo_inventario ILIKE :palabra)', { palabra });
    }
    const [miembros, ejemplares] = await Promise.all([
      qbMiembros.orderBy('usuario.nombre', 'ASC').take(100).getMany(),
      qbEjemplares.orderBy('libro.titulo', 'ASC').addOrderBy('ejemplar.codigo_inventario', 'ASC').take(100).getMany()
    ]);
    return {
      miembros: miembros.map(m => ({ id_miembro: m.id_miembro,
        nombre: m.usuario.nombre, matricula: m.matricula })),
      ejemplares: ejemplares.map(e => ({ id_ejemplar: e.id_ejemplar,
        codigo_inventario: e.codigo_inventario, titulo: e.libro.titulo }))
    };
  }

  async registrar(datos: AltaPrestamo, actor: Identidad) {
    return this.db.transaction(async manager => {
      // Bloqueo por lector: serializa préstamos distintos del mismo miembro.
      const miembro = await manager.getRepository(Miembro).createQueryBuilder('miembro')
        .where('miembro.id_miembro = :id', { id: datos.id_miembro })
        .setLock('pessimistic_write').getOne();
      if (!miembro) throw new ErrorAplicacion(404, 'Lector no encontrado', 'No existe ese perfil de lector');
      if (!miembro.activo || miembro.estado_solicitud !== 'APROBADA') {
        conflicto('Lector no habilitado', 'La membresía debe estar aprobada y habilitada');
      }
      const usuario = await manager.getRepository(Usuario).findOneBy({ id_usuario: miembro.id_usuario });
      if (!usuario?.activo || usuario.eliminado_en) conflicto('Cuenta deshabilitada', 'La cuenta asociada al lector no está activa');
      const activos = await manager.getRepository(Prestamo).countBy({ id_miembro: miembro.id_miembro, estado: 'ACTIVE' });
      if (activos >= 3) conflicto('Límite alcanzado', 'El lector ya tiene tres préstamos activos');

      // Bloqueo del ejemplar: evita prestar simultáneamente la misma copia.
      const ejemplar = await manager.getRepository(Ejemplar).createQueryBuilder('ejemplar')
        .where('ejemplar.id_ejemplar = :id', { id: datos.id_ejemplar })
        .setLock('pessimistic_write').getOne();
      if (!ejemplar || ejemplar.eliminado_en) throw new ErrorAplicacion(404, 'Ejemplar no encontrado', 'El ejemplar no está disponible');
      const libro = await manager.getRepository(Libro).findOneBy({ id_libro: ejemplar.id_libro });
      if (!libro || libro.eliminado_en) conflicto('Libro dado de baja', 'No se presta un libro dado de baja');
      if (ejemplar.estado !== 'AVAILABLE') conflicto('Ejemplar no disponible', 'El ejemplar ya está prestado, en mantenimiento o retirado');
      const yaPrestado = await manager.getRepository(Prestamo).existsBy({ id_ejemplar: ejemplar.id_ejemplar, estado: 'ACTIVE' });
      if (yaPrestado) conflicto('Ejemplar ya prestado', 'El ejemplar ya tiene un préstamo activo');

      // La fecha se obtiene de PostgreSQL, no del navegador.
      const [hoy] = await manager.query(`SELECT
        (CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City')::date::text AS fecha_prestamo,
        ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City')::date + 14)::text AS fecha_limite`);
      const repo = manager.getRepository(Prestamo);
      const prestamo = await repo.save(repo.create({
        id_miembro: datos.id_miembro, id_ejemplar: datos.id_ejemplar,
        fecha_prestamo: hoy.fecha_prestamo, fecha_limite: hoy.fecha_limite,
        estado: 'ACTIVE', id_registrado_por: actor.id_usuario
      }));
      ejemplar.estado = 'ON_LOAN';
      await manager.getRepository(Ejemplar).save(ejemplar);
      await auditar(manager, actor.id_usuario, 'PRESTAMO_REGISTRADO', 'prestamos', prestamo.id_prestamo,
        { id_miembro: datos.id_miembro, id_ejemplar: datos.id_ejemplar, fecha_limite: hoy.fecha_limite });
      const completo = await this.consulta(manager).where('prestamo.id_prestamo = :id', { id: prestamo.id_prestamo }).getOneOrFail();
      return respuestaPrestamo(completo);
    });
  }

  async devolver(id: number, datos: NuevaDevolucion, actor: Identidad) {
    return this.db.transaction(async manager => {
      // Orden fijo de bloqueos: miembro -> ejemplar -> préstamo. Evita carreras
      // y reduce riesgo de interbloqueo con el registro de nuevos préstamos.
      const inicial = await manager.getRepository(Prestamo).findOneBy({ id_prestamo: id });
      if (!inicial) throw new ErrorAplicacion(404, 'Préstamo no encontrado', 'No existe ese préstamo');
      const miembro = await manager.getRepository(Miembro).createQueryBuilder('miembro')
        .where('miembro.id_miembro = :id', { id: inicial.id_miembro })
        .setLock('pessimistic_write').getOne();
      if (!miembro) conflicto('Lector inexistente', 'Se requiere el historial del lector para devolver');
      const ejemplar = await manager.getRepository(Ejemplar).createQueryBuilder('ejemplar')
        .where('ejemplar.id_ejemplar = :id', { id: inicial.id_ejemplar })
        .setLock('pessimistic_write').getOne();
      if (!ejemplar) conflicto('Ejemplar inexistente', 'No se encontró el ejemplar asociado');
      const prestamo = await manager.getRepository(Prestamo).createQueryBuilder('prestamo')
        .where('prestamo.id_prestamo = :id', { id }).setLock('pessimistic_write').getOne();
      if (!prestamo || prestamo.estado !== 'ACTIVE') conflicto('Devolución duplicada', 'Este préstamo ya fue devuelto');
      if (ejemplar.estado !== 'ON_LOAN') conflicto('Inventario inconsistente', 'El ejemplar no está marcado como prestado');
      const repo = manager.getRepository(Devolucion);
      if (await repo.existsBy({ id_prestamo: id })) conflicto('Devolución duplicada', 'Ya se registró la devolución');
      const [marca] = await manager.query('SELECT CURRENT_TIMESTAMP AS ahora');
      const devolucion = await repo.save(repo.create({ id_prestamo: id, id_usuario: actor.id_usuario,
        fecha_devolucion: marca.ahora, observaciones: datos.observaciones?.trim() || null }));
      prestamo.estado = 'RETURNED';
      ejemplar.estado = 'AVAILABLE';
      await manager.getRepository(Prestamo).save(prestamo);
      await manager.getRepository(Ejemplar).save(ejemplar);
      await auditar(manager, actor.id_usuario, 'PRESTAMO_DEVUELTO', 'prestamos', id,
        { id_devolucion: devolucion.id_devolucion });
      return { id_prestamo: id, estado: 'RETURNED', id_ejemplar: ejemplar.id_ejemplar,
        estado_ejemplar: ejemplar.estado, devolucion: {
          id_devolucion: devolucion.id_devolucion, fecha_devolucion: devolucion.fecha_devolucion,
          observaciones: devolucion.observaciones } };
    });
  }

  async listar(filtros: ConsultaPrestamos) {
    const q = this.consulta(this.db.manager);
    if (filtros.estado) q.andWhere('prestamo.estado = :estado', { estado: filtros.estado });
    if (filtros.id_miembro) q.andWhere('prestamo.id_miembro = :miembro', { miembro: filtros.id_miembro });
    const [datos, total] = await q.orderBy('prestamo.id_prestamo', 'DESC')
      .skip((filtros.pagina - 1) * filtros.limite).take(filtros.limite).getManyAndCount();
    return { datos: datos.map(p => respuestaPrestamo(p)), meta: { pagina: filtros.pagina,
      limite: filtros.limite, total, paginas: Math.ceil(total / filtros.limite) } };
  }

  async mios(actor: Identidad, filtros: Omit<ConsultaPrestamos, 'id_miembro'>) {
    const miembro = await this.db.getRepository(Miembro).findOneBy({ id_usuario: actor.id_usuario });
    if (!miembro || miembro.estado_solicitud !== 'APROBADA') return { datos: [], meta: {
      pagina: filtros.pagina, limite: filtros.limite, total: 0, paginas: 0 } };
    const q = this.consulta(this.db.manager).where('prestamo.id_miembro = :id', { id: miembro.id_miembro });
    if (filtros.estado) q.andWhere('prestamo.estado = :estado', { estado: filtros.estado });
    const [datos, total] = await q.orderBy('prestamo.id_prestamo', 'DESC')
      .skip((filtros.pagina - 1) * filtros.limite).take(filtros.limite).getManyAndCount();
    return { datos: datos.map(p => respuestaPrestamo(p)), meta: { pagina: filtros.pagina,
      limite: filtros.limite, total, paginas: Math.ceil(total / filtros.limite) } };
  }

  async obtener(id: number, actor: Identidad) {
    const p = await this.consulta(this.db.manager).where('prestamo.id_prestamo = :id', { id }).getOne();
    if (!p) throw new ErrorAplicacion(404, 'Préstamo no encontrado', 'No existe ese préstamo');
    if (!esBibliotecario(actor) && p.miembro?.id_usuario !== actor.id_usuario) throw errorProhibido();
    const devolucion = await this.db.getRepository(Devolucion).findOneBy({ id_prestamo: id });
    return respuestaPrestamo(p, devolucion);
  }
}
