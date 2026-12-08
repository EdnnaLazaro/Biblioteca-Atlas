/** Gestiona libros, ejemplares, disponibilidad y bajas lógicas. */
import type { DataSource } from 'typeorm';
import { Libro } from '../../../base-datos/entidades/Libro.js';
import { Ejemplar } from '../../../base-datos/entidades/Ejemplar.js';
import type { AltaLibro, EdicionLibro, ConsultaLibros, AltaEjemplar, EdicionEjemplar } from '../dtos/catalogo.dto.js';
import { ErrorAplicacion } from '../../../compartido/errores/ErrorAplicacion.js';
import { auditar } from '../../seguridad/servicios/auditoria.js';

function campoOpcional(v: string | null | undefined): string | null {
  return v?.trim() || null;
}
function errorDuplicado(e: unknown): never {
  const err = e as { code?: string; driverError?: { code?: string } } | null;
  if (err?.code === '23505' || err?.driverError?.code === '23505') {
    throw new ErrorAplicacion(409, 'Conflicto', 'El código de inventario ya existe');
  }
  throw e;
}
export class CatalogoServicio {
  constructor(private readonly db: DataSource) {}

  async listarLibros(filtros: ConsultaLibros) {
    const qb = this.db.getRepository(Libro).createQueryBuilder('libro');
    if (filtros.buscar) {
      const busqueda = `%${filtros.buscar.replace(/[\\%_]/g, '\\$&')}%`;
      qb.andWhere(`(libro.titulo ILIKE :busqueda ESCAPE '\\' OR libro.autor ILIKE :busqueda ESCAPE '\\' OR libro.isbn ILIKE :busqueda ESCAPE '\\' OR libro.categoria ILIKE :busqueda ESCAPE '\\')`, { busqueda });
    }
    const [datos, total] = await qb.orderBy('libro.id_libro', 'DESC')
      .skip((filtros.pagina - 1) * filtros.limite).take(filtros.limite).getManyAndCount();
    return { datos, meta: { pagina: filtros.pagina, limite: filtros.limite, total, paginas: Math.ceil(total / filtros.limite) } };
  }

  async obtenerLibro(id: number): Promise<Libro> {
    const libro = await this.db.getRepository(Libro).findOneBy({ id_libro: id });
    if (!libro) throw new ErrorAplicacion(404, 'Libro no encontrado', 'No existe un libro activo con ese identificador');
    return libro;
  }

  async crearLibro(datos: AltaLibro, actor: number): Promise<Libro> {
    return this.db.transaction(async m => {
      const repo = m.getRepository(Libro);
      const libro = await repo.save(repo.create({ titulo: datos.titulo, autor: campoOpcional(datos.autor),
        isbn: campoOpcional(datos.isbn), categoria: campoOpcional(datos.categoria),
        descripcion: campoOpcional(datos.descripcion) }));
      await auditar(m, actor, 'LIBRO_CREADO', 'libros', libro.id_libro);
      return libro;
    });
  }

  async editarLibro(id: number, datos: EdicionLibro, actor: number): Promise<Libro> {
    return this.db.transaction(async m => {
      const repo = m.getRepository(Libro);
      const libro = await repo.findOneBy({ id_libro: id });
      if (!libro) throw new ErrorAplicacion(404, 'Libro no encontrado', 'No existe un libro activo con ese identificador');
      if (datos.titulo !== undefined) libro.titulo = datos.titulo;
      if (datos.autor !== undefined) libro.autor = campoOpcional(datos.autor);
      if (datos.isbn !== undefined) libro.isbn = campoOpcional(datos.isbn);
      if (datos.categoria !== undefined) libro.categoria = campoOpcional(datos.categoria);
      if (datos.descripcion !== undefined) libro.descripcion = campoOpcional(datos.descripcion);
      const guardado = await repo.save(libro);
      await auditar(m, actor, 'LIBRO_ACTUALIZADO', 'libros', id);
      return guardado;
    });
  }

  async eliminarLibro(id: number, actor: number): Promise<void> {
    await this.db.transaction(async m => {
      const repo = m.getRepository(Libro);
      const libro = await repo.createQueryBuilder('libro').where('libro.id_libro = :id', { id })
        .setLock('pessimistic_write').getOne();
      if (!libro) throw new ErrorAplicacion(404, 'Libro no encontrado', 'No existe un libro activo con ese identificador');
      const ocupados = await m.getRepository(Ejemplar).countBy({ id_libro: id, estado: 'ON_LOAN' });
      if (ocupados) throw new ErrorAplicacion(409, 'Libro en préstamo', 'No puede darse de baja un libro con ejemplares prestados');
      await repo.softDelete(id);
      await auditar(m, actor, 'LIBRO_BAJA_LOGICA', 'libros', id);
    });
  }

  async listarEjemplares(idLibro: number): Promise<Ejemplar[]> {
    await this.obtenerLibro(idLibro);
    return this.db.getRepository(Ejemplar).find({ where: { id_libro: idLibro }, order: { id_ejemplar: 'ASC' } });
  }

  async crearEjemplar(idLibro: number, datos: AltaEjemplar, actor: number): Promise<Ejemplar> {
    try {
      return await this.db.transaction(async m => {
        const libro = await m.getRepository(Libro).createQueryBuilder('libro')
          .where('libro.id_libro = :id', { id: idLibro }).setLock('pessimistic_read').getOne();
        if (!libro) throw new ErrorAplicacion(404, 'Libro no encontrado', 'El libro no existe o está dado de baja');
        const repo = m.getRepository(Ejemplar);
        const ejemplar = await repo.save(repo.create({ id_libro: idLibro, codigo_inventario: datos.codigo_inventario,
          ubicacion: campoOpcional(datos.ubicacion), estado: datos.estado }));
        await auditar(m, actor, 'EJEMPLAR_CREADO', 'ejemplares', ejemplar.id_ejemplar,
          { id_libro: idLibro });
        return ejemplar;
      });
    } catch (e) { return errorDuplicado(e); }
  }

  async editarEjemplar(id: number, datos: EdicionEjemplar, actor: number): Promise<Ejemplar> {
    return this.db.transaction(async m => {
      const repo = m.getRepository(Ejemplar);
      const ejemplar = await repo.createQueryBuilder('ejemplar')
        .innerJoin('ejemplar.libro', 'libro', 'libro.eliminado_en IS NULL')
        .where('ejemplar.id_ejemplar = :id', { id }).setLock('pessimistic_write').getOne();
      if (!ejemplar) throw new ErrorAplicacion(404, 'Ejemplar no encontrado', 'No existe un ejemplar activo con ese identificador');
      if (ejemplar.estado === 'ON_LOAN') throw new ErrorAplicacion(409, 'Ejemplar prestado', 'No se puede modificar manualmente un ejemplar prestado');
      if (ejemplar.estado === 'RETIRED' && datos.estado !== 'RETIRED') {
        throw new ErrorAplicacion(409, 'Ejemplar retirado', 'Un ejemplar retirado no puede reactivarse desde este módulo');
      }
      ejemplar.estado = datos.estado;
      if (datos.ubicacion !== undefined) ejemplar.ubicacion = campoOpcional(datos.ubicacion);
      const guardado = await repo.save(ejemplar);
      await auditar(m, actor, 'EJEMPLAR_ACTUALIZADO', 'ejemplares', id);
      return guardado;
    });
  }
}
