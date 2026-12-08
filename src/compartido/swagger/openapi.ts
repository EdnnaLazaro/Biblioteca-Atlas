const baseOpenAPI = {
  openapi: '3.0.3',
  info: {
    title: "Biblioteca Atlas — API REST",
    version: '0.2.0',
    description: "Plataforma de gestión bibliotecaria y administración de proyectos. Integra catálogo, inventario, préstamos, usuarios, proyectos, tareas y reportes. Las operaciones protegidas requieren autenticación JWT y los permisos correspondientes."
  },
  servers: [{ url: '/' }],
  tags: [
    {"name":"Autenticación","description":"Gestión de sesiones y perfiles."},
    {"name":"Usuarios","description":"Administración de cuentas y roles."},
    {"name":"Libros","description":"Catálogo bibliográfico."},
    {"name":"Ejemplares","description":"Control de inventario bibliotecario."},
    {"name":"Lectores","description":"Membresías y solicitudes."},
    {"name":"Préstamos","description":"Préstamos y devoluciones."},
    {"name":"Proyectos PMS","description":"Gestión de proyectos e integrantes."},
    {"name":"Tareas PMS","description":"Actividades, asignaciones y estados."},
    {"name":"Seguimientos PMS","description":"Registro de avances y comentarios."},
    {"name":"Auditoría","description":"Trazabilidad de operaciones."},
    {"name":"Notificaciones","description":"Avisos del sistema."},
    {"name":"Reportes","description":"Indicadores y exportaciones CSV y PDF."},
    {"name":"Configuración","description":"Preferencias generales del sistema."},
    {"name":"Adjuntos","description":"Gestión y descarga de archivos."},
    {"name":"Sistema","description":"Disponibilidad de servicios."}
  ],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Registro: { type: 'object', required: ['nombre', 'correo', 'password'], properties: {
        nombre: { type: 'string', example: 'Ana Pérez' },
        correo: { type: 'string', example: 'ana@atlas.edu.mx' },
        password: { type: 'string', format: 'password' }
      } },
      Login: { type: 'object', required: ['correo', 'password'], properties: {
        correo: { type: 'string', example: 'admin.atlas@example.invalid' },
        password: { type: 'string', format: 'password', example: '' }
      } },
      Token: { type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } } },
      LibroAlta: { type: 'object', required: ['titulo'], properties: {
        titulo: { type: 'string', example: 'Cien años de soledad' }, autor: { type: 'string', nullable: true },
        isbn: { type: 'string', nullable: true }, categoria: { type: 'string', nullable: true },
        descripcion: { type: 'string', nullable: true }
      } },
      EjemplarAlta: { type: 'object', required: ['codigo_inventario'], properties: {
        codigo_inventario: { type: 'string', example: 'ATLAS-0001' }, ubicacion: { type: 'string', nullable: true },
        estado: { type: 'string', enum: ['AVAILABLE', 'MAINTENANCE'] }
      } },
      EjemplarEdicion: { type: 'object', required: ['estado'], properties: {
        estado: { type: 'string', enum: ['AVAILABLE', 'MAINTENANCE', 'RETIRED'] },
        ubicacion: { type: 'string', nullable: true }
      } },
      MiembroAlta: { type: 'object', required: ['id_usuario'], properties: {
        id_usuario: { type: 'integer' }, matricula: { type: 'string', nullable: true }, telefono: { type: 'string', nullable: true }
      } },
      TareaAlta: { type: 'object', required: ['id_proyecto','titulo'], properties: {
        id_proyecto: { type: 'integer' }, titulo: { type: 'string', minLength: 3, maxLength: 180 },
        descripcion: { type: 'string', nullable: true },
        prioridad: { type: 'string', enum: ['LOW','MEDIUM','HIGH','URGENT'], default: 'MEDIUM' },
        fecha_limite: { type: 'string', format: 'date', nullable: true },
        asignados: { type: 'array', items: { type: 'integer' } }
      } },
      Problema: { type: 'object', properties: {
        type: { type: 'string' }, title: { type: 'string' }, status: { type: 'integer' },
        detail: { type: 'string' }, instance: { type: 'string' }
      } }
    }
  },
  paths: {
    '/api/configuraciones': {
      get: { tags: ['Configuración'], summary: 'Consultar preferencias generales', security: [{ bearerAuth: [] }], responses: { '200': { description: 'Preferencias' }, '401': { description: 'No autenticado' } } },
      put: { tags: ['Configuración'], summary: 'Actualizar preferencias (ADMIN, SUPER_ADMIN)', security: [{ bearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', additionalProperties: false, required: ['mensaje_bienvenida','intervalo_notificaciones'], properties: { mensaje_bienvenida: { type: 'string', minLength: 1, maxLength: 180 }, intervalo_notificaciones: { type: 'integer', minimum: 30, maximum: 300 } } } } } }, responses: { '200': { description: 'Actualizado' }, '400': { description: 'Datos inválidos' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/adjuntos/{tipo}/{id}': {
      parameters: [{name:'tipo',in:'path',required:true,schema:{type:'string',enum:['proyecto','tarea']}},{name:'id',in:'path',required:true,schema:{type:'integer'}}],
      get: {tags:['Adjuntos'],summary:'Listar adjuntos autorizados',security:[{bearerAuth:[]}],responses:{'200':{description:'Listado'},'403':{description:'Sin permiso'}}},
      post: {tags:['Adjuntos'],summary:'Cargar archivo binario de hasta 5 MiB',security:[{bearerAuth:[]}],parameters:[{name:'X-Nombre-Archivo',in:'header',required:true,schema:{type:'string'},description:'Nombre codificado con encodeURIComponent'}],requestBody:{required:true,content:{'application/pdf':{schema:{type:'string',format:'binary'}},'image/png':{schema:{type:'string',format:'binary'}},'image/jpeg':{schema:{type:'string',format:'binary'}}}},responses:{'201':{description:'Creado'},'415':{description:'Formato inválido'}}}
    },
    '/api/adjuntos/{id}/descarga/archivo': {get:{tags:['Adjuntos'],summary:'Descargar archivo autorizado',security:[{bearerAuth:[]}],parameters:[{name:'id',in:'path',required:true,schema:{type:'integer'}}],responses:{'200':{description:'Archivo',content:{'application/octet-stream':{schema:{type:'string',format:'binary'}}}},'404':{description:'No disponible'}}}},
    '/api/adjuntos/{id}': {delete:{tags:['Adjuntos'],summary:'Baja lógica',security:[{bearerAuth:[]}],parameters:[{name:'id',in:'path',required:true,schema:{type:'integer'}}],responses:{'204':{description:'Eliminado'},'403':{description:'Sin permiso'}}}},
    '/api/reportes/resumen': {
      get: { tags: ['Reportes'], summary: 'Indicadores de biblioteca y PMS con periodo de actividad (solo ADMIN, SUPER_ADMIN o AUDITOR)',
        description: 'Inventario, préstamos activos y estados de tareas son valores actuales. Los movimientos y tareas creadas usan fecha_desde y fecha_hasta, en Ciudad de México; máximo 366 días. Sin fechas se usan los últimos 30 días.',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'fecha_desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fecha_hasta', in: 'query', schema: { type: 'string', format: 'date' } }
        ], responses: { '200': { description: 'Resumen, actividad por fecha, tareas por estado y asignaciones por persona' },
          '400': { description: 'Rango inválido' }, '401': { description: 'Sin autenticación' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/reportes/biblioteca.csv': {
      get: { tags: ['Reportes'], summary: 'Exportar préstamos y devoluciones por día en CSV UTF-8',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'fecha_desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fecha_hasta', in: 'query', schema: { type: 'string', format: 'date' } }
        ], responses: { '200': { description: 'Archivo CSV', content: { 'text/csv': { schema: { type: 'string' } } } } } }
    },
    '/api/reportes/pms.csv': {
      get: { tags: ['Reportes'], summary: 'Exportar cargas por persona en CSV UTF-8 (máximo 500 personas)',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'fecha_desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fecha_hasta', in: 'query', schema: { type: 'string', format: 'date' } }
        ], responses: { '200': { description: 'Archivo CSV', content: { 'text/csv': { schema: { type: 'string' } } } } } }
    },
    '/api/notificaciones': {
      get: { tags: ['Notificaciones'], summary: 'Listar avisos del usuario autenticado', security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'pagina', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limite', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
          { name: 'solo_no_leidas', in: 'query', schema: { type: 'boolean', default: false } }
        ], responses: { '200': { description: 'Avisos del usuario y paginación' }, '403': { description: 'Rol PMS requerido' } } }
    },
    '/api/notificaciones/resumen': {
      get: { tags: ['Notificaciones'], summary: 'Contador de notificaciones sin leer',
        security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cantidad no_leidas' } } }
    },
    '/api/notificaciones/leer-todas': {
      patch: { tags: ['Notificaciones'], summary: 'Marcar todas mis notificaciones como leídas',
        security: [{ bearerAuth: [] }], responses: { '200': { description: 'Cantidad actualizada' } } }
    },
    '/api/notificaciones/{id}/leer': {
      patch: { tags: ['Notificaciones'], summary: 'Marcar como leída una notificación propia',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true,
          schema: { type: 'integer', minimum: 1 } }],
        responses: { '200': { description: 'Notificación marcada' }, '404': { description: 'No existe o no es propia' } } }
    },
    '/api/auditoria': {
      get: { tags: ['Auditoría'], summary: 'Listar eventos de auditoría (solo ADMIN, SUPER_ADMIN o AUDITOR)',
        description: 'Consulta paginada de eventos históricos; filtros opcionales. Las fechas se interpretan en UTC.',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'pagina', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limite', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
          { name: 'entidad', in: 'query', schema: { type: 'string', example: 'prestamos' } },
          { name: 'accion', in: 'query', schema: { type: 'string', example: 'PRESTAMO_REGISTRADO' } },
          { name: 'id_usuario', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'fecha_desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fecha_hasta', in: 'query', schema: { type: 'string', format: 'date' } }
        ], responses: { '200': { description: 'Eventos de solo lectura paginados' },
          '401': { description: 'Sin sesión' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/tasks': {
      get: { tags: ['Tareas PMS'], summary: 'Ruta compatible para listar tareas filtradas por proyecto y permisos',
        security: [{ bearerAuth: [] }], responses: { '200': { description: 'Tareas paginadas' } } },
      post: { tags: ['Tareas PMS'], summary: 'Ruta compatible para crear tareas', security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/TareaAlta' } } } },
        responses: { '201': { description: 'Tarea creada' } } }
    },
    '/api/tareas': {
      get: { tags: ['Tareas PMS'], summary: 'Listado de tareas visible según permisos y pertenencia a proyectos',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'id_proyecto', in: 'query', schema: { type: 'integer' } },
          { name: 'estado', in: 'query', schema: { type: 'string', enum: ['TODO','IN_PROGRESS','IN_REVIEW','DONE'] } },
          { name: 'pagina', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limite', in: 'query', schema: { type: 'integer', default: 10 } }
        ], responses: { '200': { description: 'Tareas autorizadas' }, '403': { description: 'Sin rol PMS' } } },
      post: { tags: ['Tareas PMS'], summary: 'Crear tarea en proyecto administrado', security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/TareaAlta' } } } },
        responses: { '201': { description: 'Creada' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/tareas/mis': {
      get: { tags: ['Tareas PMS'], summary: 'Solo tareas asignadas al usuario autenticado, con paginación',
        security: [{ bearerAuth: [] }], responses: { '200': { description: 'Mis tareas' } } }
    },
    '/api/tareas/{id}': {
      get: { tags: ['Tareas PMS'], summary: 'Detalle y personas asignadas', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Detalle autorizado' }, '404': { description: 'Sin acceso o no encontrada' } } },
      patch: { tags: ['Tareas PMS'], summary: 'Editar tarea: administrador o MANAGER responsable',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: {
          titulo: { type: 'string' }, descripcion: { type: 'string', nullable: true },
          prioridad: { type: 'string', enum: ['LOW','MEDIUM','HIGH','URGENT'] },
          fecha_limite: { type: 'string', format: 'date', nullable: true }
        } } } } }, responses: { '200': { description: 'Actualizada' } } },
      delete: { tags: ['Tareas PMS'], summary: 'Baja lógica de tarea y conservación del historial',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Baja registrada' } } }
    },
    '/api/tareas/{id}/estado': {
      patch: { tags: ['Tareas PMS'], summary: 'Cambiar estado: responsable, administrador o persona asignada',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['estado'], properties: {
          estado: { type: 'string', enum: ['TODO','IN_PROGRESS','IN_REVIEW','DONE'] }
        } } } } }, responses: { '200': { description: 'Estado cambiado e historial registrado' },
          '403': { description: 'Sin asignación o permiso' }, '409': { description: 'Estado idéntico' } } }
    },
    '/api/tareas/{id}/seguimientos': {
      get: { tags: ['Seguimientos PMS'], summary: 'Comentarios de la tarea, del más reciente al más antiguo',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'pagina', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limite', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } }
        ], responses: { '200': { description: 'Seguimientos paginados' },
          '403': { description: 'Sin rol PMS' }, '404': { description: 'Sin acceso o no encontrada' } } },
      post: { tags: ['Seguimientos PMS'], summary: 'Publicar comentario como responsable o integrante asignado',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
        ], requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['comentario'], additionalProperties: false,
          properties: { comentario: { type: 'string', minLength: 1, maxLength: 2000 } }
        } } } }, responses: { '201': { description: 'Seguimiento creado' },
          '403': { description: 'Sin autorización para comentar' },
          '409': { description: 'Proyecto completado' } } }
    },
    '/api/tareas/{id}/historial': {
      get: { tags: ['Tareas PMS'], summary: 'Historial de cambios de estado', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Eventos históricos' } } }
    },
    '/api/tareas/{id}/usuarios-disponibles': {
      get: { tags: ['Tareas PMS'], summary: 'Integrantes elegibles aún no asignados; solo responsables del proyecto',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Integrantes disponibles' } } }
    },
    '/api/tareas/{id}/asignaciones': {
      post: { tags: ['Tareas PMS'], summary: 'Asignar integrante activo del mismo proyecto',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['id_usuario'], properties: {
          id_usuario: { type: 'integer' }
        } } } } }, responses: { '201': { description: 'Asignación creada' }, '409': { description: 'Duplicada' } } }
    },
    '/api/tareas/{id}/asignaciones/{usuarioId}': {
      delete: { tags: ['Tareas PMS'], summary: 'Retirar integrante de tarea', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'usuarioId', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Asignación retirada' } } }
    },
    '/api/projects': {
      get: { tags: ['Proyectos PMS'], summary: 'Ruta compatible con /api/proyectos: listado paginado', security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Proyectos visibles' } } },
      post: { tags: ['Proyectos PMS'], summary: 'Ruta compatible: crear proyecto', security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['nombre'], properties: { nombre: { type: 'string', minLength: 5 } }
        } } } }, responses: { '201': { description: 'Proyecto creado' } } }
    },
    '/api/proyectos': {
      get: { tags: ['Proyectos PMS'], summary: 'Listar proyectos visibles según roles y membresías; paginado y filtrado',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'buscar', in: 'query', schema: { type: 'string' } },
          { name: 'estado', in: 'query', schema: { type: 'string', enum: ['PLANNING','ACTIVE','COMPLETED'] } },
          { name: 'pagina', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limite', in: 'query', schema: { type: 'integer', default: 10 } }
        ], responses: { '200': { description: 'Proyectos visibles' }, '403': { description: 'Rol de trabajo requerido' } } },
      post: { tags: ['Proyectos PMS'], summary: 'Crear proyecto como ADMIN, SUPER_ADMIN o MANAGER',
        security: [{ bearerAuth: [] }], requestBody: { required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['nombre'], properties: {
            nombre: { type: 'string', minLength: 5, maxLength: 180 }, descripcion: { type: 'string', nullable: true },
            estado: { type: 'string', enum: ['PLANNING','ACTIVE','COMPLETED'], default: 'PLANNING' },
            fecha_inicio: { type: 'string', format: 'date', nullable: true },
            fecha_fin: { type: 'string', format: 'date', nullable: true }
          } } } } }, responses: { '201': { description: 'Proyecto y membresía del creador' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/proyectos/{id}': {
      get: { tags: ['Proyectos PMS'], summary: 'Consultar detalle y miembros; acceso por rol y pertenencia',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Detalle del proyecto' }, '404': { description: 'No encontrado o sin acceso' } } },
      patch: { tags: ['Proyectos PMS'], summary: 'Editar proyecto; administrador o MANAGER responsable',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: {
          nombre: { type: 'string' }, descripcion: { type: 'string', nullable: true },
          fecha_inicio: { type: 'string', format: 'date', nullable: true }, fecha_fin: { type: 'string', format: 'date', nullable: true },
          estado: { type: 'string', enum: ['PLANNING','ACTIVE','COMPLETED'] }
        } } } } }, responses: { '200': { description: 'Proyecto actualizado' } } },
      delete: { tags: ['Proyectos PMS'], summary: 'Baja lógica; conserva historial', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Baja registrada' } } }
    },
    '/api/proyectos/{id}/miembros': {
      post: { tags: ['Proyectos PMS'], summary: 'Añadir cuenta activa con rol de trabajo por su correo',
        security: [{ bearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['correo'],
          properties: { correo: { type: 'string', format: 'email' } } } } } },
        responses: { '201': { description: 'Integrante añadido' }, '409': { description: 'Ya pertenecía al proyecto' } } }
    },
    '/api/proyectos/{id}/miembros/{usuarioId}': {
      delete: { tags: ['Proyectos PMS'], summary: 'Retirar integrante (excepto responsable)',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'usuarioId', in: 'path', required: true, schema: { type: 'integer' } }
        ], responses: { '200': { description: 'Integrante retirado' }, '409': { description: 'Responsable protegido' } } }
    },

    '/api/prestamos': {
      get: { tags: ['Préstamos'], summary: 'Consultar préstamos (ADMIN/SUPER_ADMIN)',
        security: [{ bearerAuth: [] }], parameters: [
          { name: 'pagina', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limite', in: 'query', schema: { type: 'integer', default: 10 } },
          { name: 'estado', in: 'query', schema: { type: 'string', enum: ['ACTIVE', 'RETURNED'] } },
          { name: 'id_miembro', in: 'query', schema: { type: 'integer' } }
        ], responses: { '200': { description: 'Préstamos paginados' }, '403': { description: 'Sin permisos' } } },
      post: { tags: ['Préstamos'], summary: 'Registrar préstamo (ADMIN/SUPER_ADMIN)',
        security: [{ bearerAuth: [] }], requestBody: { required: true,
          content: { 'application/json': { schema: { type: 'object', additionalProperties: false,
            required: ['id_miembro', 'id_ejemplar'], properties: {
              id_miembro: { type: 'integer' }, id_ejemplar: { type: 'integer' }
            } } } } }, responses: { '201': { description: 'Préstamo activo, vencimiento en 14 días' },
          '400': { description: 'Entrada inválida' }, '409': { description: 'Lector o ejemplar no disponible' } } }
    },
    '/api/prestamos/opciones': {
      get: { tags: ['Préstamos'], security: [{ bearerAuth: [] }],
        summary: 'Lectores aprobados y ejemplares disponibles para prestar (ADMIN/SUPER_ADMIN)',
        responses: { '200': { description: 'Opciones de alta, hasta 100 por lista' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/prestamos/mios': {
      get: { tags: ['Préstamos'], security: [{ bearerAuth: [] }],
        summary: 'Consultar únicamente mi propio historial como lector',
        responses: { '200': { description: 'Préstamos del usuario autenticado' } } }
    },
    '/api/prestamos/{id}': {
      get: { tags: ['Préstamos'], security: [{ bearerAuth: [] }],
        summary: 'Detalle de préstamo (administrador o lector titular)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Detalle' }, '403': { description: 'Acceso denegado a datos ajenos' } } }
    },
    '/api/prestamos/{id}/devolucion': {
      post: { tags: ['Préstamos'], security: [{ bearerAuth: [] }],
        summary: 'Registrar devolución solo una vez (ADMIN/SUPER_ADMIN)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', additionalProperties: false, properties: {
            observaciones: { type: 'string', nullable: true, maxLength: 500 }
          } } } } }, responses: { '200': { description: 'Devolución registrada y ejemplar disponible' },
          '409': { description: 'Ya devuelto o inventario inconsistente' } } }
    },
    '/api/libros': {
      get: { tags: ['Libros'], security: [{ bearerAuth: [] }], summary: 'Buscar y listar libros paginados',
        parameters: [{ name: 'buscar', in: 'query', schema: { type: 'string' } },
          { name: 'pagina', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limite', in: 'query', schema: { type: 'integer', default: 10 } }],
        responses: { '200': { description: 'Datos y metadatos de paginación' }, '401': { description: 'No autenticado' } } },
      post: { tags: ['Libros'], security: [{ bearerAuth: [] }], summary: 'Registrar libro (ADMIN/SUPER_ADMIN)',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LibroAlta' } } } },
        responses: { '201': { description: 'Creado' }, '403': { description: 'Sin permiso' } } }
    },
    '/api/libros/{id}': {
      get: { tags: ['Libros'], security: [{ bearerAuth: [] }], summary: 'Consultar un libro',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Libro' }, '404': { description: 'No encontrado' } } },
      patch: { tags: ['Libros'], security: [{ bearerAuth: [] }], summary: 'Editar libro (ADMIN/SUPER_ADMIN)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LibroAlta' } } } },
        responses: { '200': { description: 'Editado' }, '403': { description: 'Sin permiso' } } },
      delete: { tags: ['Libros'], security: [{ bearerAuth: [] }], summary: 'Dar de baja lógicamente',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '204': { description: 'Baja lógica registrada' }, '409': { description: 'Ejemplares prestados' } } }
    },
    '/api/libros/{id}/ejemplares': {
      get: { tags: ['Ejemplares'], security: [{ bearerAuth: [] }], summary: 'Listar ejemplares de un libro',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Ejemplares' } } },
      post: { tags: ['Ejemplares'], security: [{ bearerAuth: [] }], summary: 'Registrar ejemplar (ADMIN/SUPER_ADMIN)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/EjemplarAlta' } } } },
        responses: { '201': { description: 'Ejemplar creado' }, '409': { description: 'Código duplicado' } } }
    },
    '/api/ejemplares/{id}': {
      patch: { tags: ['Ejemplares'], security: [{ bearerAuth: [] }], summary: 'Estado o ubicación (ADMIN/SUPER_ADMIN)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/EjemplarEdicion' } } } },
        responses: { '200': { description: 'Actualizado' }, '409': { description: 'Cambio de estado prohibido' } } }
    },
    '/api/miembros/solicitud': {
      post: { tags: ['Lectores'], security: [{ bearerAuth: [] }], summary: 'Enviar solicitud propia de lector',
        requestBody: { content: { 'application/json': { schema: { type: 'object', properties: {
          telefono: { type: 'string', nullable: true } } } } } },
        responses: { '201': { description: 'Solicitud pendiente' }, '409': { description: 'Solicitud duplicada o ya aprobada' } } }
    },
    '/api/miembros/solicitud/yo': {
      get: { tags: ['Lectores'], security: [{ bearerAuth: [] }], summary: 'Consultar estado de mi solicitud',
        responses: { '200': { description: 'Estado actual de membresía' } } }
    },
    '/api/miembros/solicitudes/pendientes': {
      get: { tags: ['Lectores'], security: [{ bearerAuth: [] }], summary: 'Bandeja de solicitudes pendientes (ADMIN/SUPER_ADMIN)',
        responses: { '200': { description: 'Solicitudes pendientes' }, '403': { description: 'Sin permiso' } } }
    },
    '/api/miembros/solicitudes/{id}/resolver': {
      patch: { tags: ['Lectores'], security: [{ bearerAuth: [] }], summary: 'Aprobar/rechazar una solicitud pendiente',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object',
          required: ['decision'], properties: { decision: { type: 'string', enum: ['APROBAR', 'RECHAZAR'] },
          motivo: { type: 'string' } } } } } },
        responses: { '200': { description: 'Solicitud resuelta' }, '409': { description: 'Ya estaba resuelta' } } }
    },
    '/api/miembros': {
      get: { tags: ['Lectores'], summary: 'Listar lectores (administración)', security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Listado paginado' }, '403': { description: 'Sin permiso' } } },
      post: { tags: ['Lectores'], summary: 'Vincular un usuario activo a un lector (administración)', security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/MiembroAlta' } } } },
        responses: { '201': { description: 'Lector registrado' }, '409': { description: 'Cuenta o matrícula duplicada' } } }
    },
    '/api/miembros/usuarios-disponibles': {
      get: { tags: ['Lectores'], summary: 'Consultar usuarios activos sin perfil de lector (administración)', security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Usuarios elegibles' } } }
    },
    '/api/miembros/yo': {
      get: { tags: ['Lectores'], summary: 'Consultar mi propio perfil de lector', security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Mi perfil' }, '404': { description: 'Aún no es miembro' } } }
    },
    '/api/miembros/{id}': {
      get: { tags: ['Lectores'], summary: 'Consultar miembro (propietario o administrador)', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Perfil de lector' }, '403': { description: 'No autorizado' } } },
      patch: { tags: ['Lectores'], summary: 'Editar matrícula o teléfono (administración)', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Actualizado' } } }
    },
    '/api/miembros/{id}/estado': {
      patch: { tags: ['Lectores'], summary: 'Habilitar o deshabilitar lector (administración)', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Estado actualizado' }, '409': { description: 'Usuario desactivado' } } }
    },
    '/api/health': {
      get: { tags: ['Sistema'], summary: 'Diagnóstico de PostgreSQL y Redis', responses: { '200': { description: 'Disponible' }, '503': { description: 'No disponible' } } }
    },
    '/api/auth/register': {
      post: { tags: ['Autenticación'], summary: 'Registro público de CUENTA GENERAL (sin rol de trabajo)', requestBody: {
        required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Registro' } } }
      }, responses: { '201': { description: 'Registrado' }, '400': { description: 'Validación o dominio inválido' }, '409': { description: 'Correo duplicado' } } }
    },
    '/api/auth/login': {
      post: { tags: ['Autenticación'], summary: 'Obtener accessToken y refreshToken', requestBody: {
        required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Login' } } }
      }, responses: { '200': { description: 'Autenticación correcta' }, '401': { description: 'Credenciales inválidas' } } }
    },
    '/api/auth/refresh': {
      post: { tags: ['Autenticación'], summary: 'Rotar refresh token y renovar sesión', requestBody: {
        required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Token' } } }
      }, responses: { '200': { description: 'Tokens renovados' }, '401': { description: 'Refresh token inválido o revocado' } } }
    },
    '/api/auth/logout': {
      post: { tags: ['Autenticación'], summary: 'Revocar refresh token', requestBody: {
        required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Token' } } }
      }, responses: { '204': { description: 'Sesión cerrada' }, '401': { description: 'Refresh token inválido' } } }
    },
    '/api/auth/me': {
      get: { tags: ['Autenticación'], summary: 'Ver mi perfil', security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Perfil' }, '401': { description: 'No autorizado' } } }
    },
    '/api/usuarios/operadores': {
      post: { tags: ['Usuarios'], summary: 'Registrar nueva cuenta OPERATOR (ADMIN/SUPER_ADMIN)',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          $ref: '#/components/schemas/Registro' } } } },
        responses: { '201': { description: 'Operador creado' }, '403': { description: 'Sin permiso' },
          '409': { description: 'Cuenta ya existe' } } }
    },
    '/api/usuarios': {
      get: { tags: ['Usuarios'], summary: 'Listar usuarios (ADMIN, SUPER_ADMIN)', security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Usuarios' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/usuarios/{id}': {
      get: { tags: ['Usuarios'], summary: 'Consulta del propietario o administrador', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Usuario' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/usuarios/{id}/estado': {
      patch: { tags: ['Usuarios'], summary: 'Activar o desactivar (ADMIN, SUPER_ADMIN)', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['activo'], properties: { activo: { type: 'boolean' } } } } } },
        responses: { '200': { description: 'Actualizado' }, '403': { description: 'Sin permisos' } } }
    },
    '/api/usuarios/{id}/roles': {
      put: { tags: ['Usuarios'], summary: 'Asignar roles (solo SUPER_ADMIN)', security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['roles'], properties: {
          roles: { type: 'array', items: { type: 'string', enum: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'] } }
        } } } } }, responses: { '200': { description: 'Roles modificados' }, '403': { description: 'Sin permisos' } } }
    }
  }
} as const;

// Contrato público y alias que comparten servicios.
type Respuesta = { description: string; content?: Record<string, unknown> };
type Operacion = { responses: Record<string, Respuesta>; [clave: string]: unknown };
type Ruta = Record<string, unknown>;
const paths = structuredClone(baseOpenAPI.paths) as unknown as Record<string, Ruta>;
const ruta = (p: string, metodo: string): Operacion => paths[p][metodo] as Operacion;
const id = { name: 'id', in: 'path', required: true, schema: {type:'integer', minimum:1} };
const paginas = [ {name:'page',in:'query',schema:{type:'integer',minimum:1,default:1}},
  {name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum:50,default:10}} ];
const estadosProyecto = ['PLANNING','ACTIVE','COMPLETED'];
const estadosTarea = ['TODO','IN_PROGRESS','IN_REVIEW','DONE'];
const propiedadesProyecto = { nombre:{type:'string',minLength:5,maxLength:180}, descripcion:{type:'string',nullable:true,maxLength:3000},
  fecha_inicio:{type:'string',format:'date',nullable:true}, fecha_fin:{type:'string',format:'date',nullable:true}, estado:{type:'string',enum:estadosProyecto} };
const cuerpoProyecto = (completo:boolean) => ({required:true,content:{'application/json':{schema:{type:'object',additionalProperties:false,
  required:completo?Object.keys(propiedadesProyecto):['nombre'],properties:propiedadesProyecto}}}});
const seguridad = [{bearerAuth:[]}];
paths['/api/proyectos/{id}/usuarios-disponibles'] = {get:{tags:['Proyectos PMS'],summary:'Consultar personal elegible del proyecto',security:seguridad,parameters:[id],responses:{'200':{description:'Personal disponible'},'403':{description:'Sin permisos'},'404':{description:'Proyecto no visible'}}}};
// Alias de proyectos, tareas y sus subrecursos.
for (const [p, item] of Object.entries(paths)) {
  if (p.startsWith('/api/proyectos/')) paths[p.replace('/api/proyectos','/api/projects')] = structuredClone(item);
  if (p.startsWith('/api/tareas/')) paths[p.replace('/api/tareas','/api/tasks')] = structuredClone(item);
}
paths['/api/projects'] = {
  get: {...ruta('/api/proyectos','get'),summary:'Listar proyectos autorizados (ruta compatible)',parameters:[...paginas,{name:'status',in:'query',schema:{type:'string',enum:estadosProyecto}},{name:'buscar',in:'query',schema:{type:'string',maxLength:120}}]},
  post: {...ruta('/api/proyectos','post'),requestBody:cuerpoProyecto(false)}
};
paths['/api/projects/{id}'].put = {...ruta('/api/proyectos/{id}','patch'),summary:'Reemplazar datos editables del proyecto (PUT completo e idempotente)',requestBody:cuerpoProyecto(true)};
const propiedadesTarea = { titulo:{type:'string',minLength:3,maxLength:180}, descripcion:{type:'string',nullable:true,maxLength:3000},
  prioridad:{type:'string',enum:['LOW','MEDIUM','HIGH','URGENT'],default:'MEDIUM'}, fecha_limite:{type:'string',format:'date',nullable:true},
  asignados:{type:'array',maxItems:30,uniqueItems:true,items:{type:'integer',minimum:1}} };
paths['/api/projects/{id}/tasks'] = {
  get:{tags:['Tareas PMS'],summary:'Listar tareas del proyecto autorizado',security:seguridad,parameters:[id,...paginas,{name:'status',in:'query',schema:{type:'string',enum:estadosTarea}}],responses:{'200':{description:'Tareas paginadas'},'404':{description:'Proyecto no visible'}}},
  post:{tags:['Tareas PMS'],summary:'Crear tarea del proyecto identificado en la ruta',security:seguridad,parameters:[id],requestBody:{required:true,content:{'application/json':{schema:{type:'object',required:['titulo'],additionalProperties:false,properties:{...propiedadesTarea,id_proyecto:{type:'integer',minimum:1,description:'Opcional; debe coincidir con la ruta'}}}}}},responses:{'201':{description:'Tarea creada'}}}
};
paths['/api/tasks/{id}/status'] = {patch:{...ruta('/api/tareas/{id}/estado','patch'),summary:'Cambiar exclusivamente el estado de una tarea',requestBody:{required:true,content:{'application/json':{schema:{type:'object',additionalProperties:false,required:['status'],properties:{status:{type:'string',enum:estadosTarea}}}}}}}};
paths['/api/tasks'] = structuredClone(paths['/api/tareas']);
paths['/api/projects/{id}/dashboard'] = {get:{tags:['Proyectos PMS'],summary:'Resumen de tareas del proyecto autorizado',security:seguridad,parameters:[id],responses:{'200':{description:'Conteos por estado y porcentaje completado'},'404':{description:'Proyecto no visible'}}}};
paths['/api/metrics'] = {get:{tags:['Proyectos PMS'],summary:'Indicadores de proyectos y tareas visibles para la cuenta',security:seguridad,responses:{'200':{description:'Indicadores autorizados'}}}};
for (const p of ['/api/projects','/api/projects/{id}','/api/projects/{id}/tasks','/api/projects/{id}/dashboard','/api/metrics']) {
  const r=ruta(p,'get').responses['200'] as Respuesta & {headers?:Record<string,unknown>};
  if(r) r.headers={'X-Atlas-Cache':{description:'Resultado de la consulta de caché',schema:{type:'string',enum:['HIT','MISS','BYPASS']}}};
}
// Solicitudes PDF persistentes; disponibles únicamente si se habilita el módulo.
const respuestaPdf = (descripcion: string) => ({description:descripcion,content:{'application/json':{schema:{allOf:[{$ref:'#/components/schemas/Exito'},{type:'object',properties:{data:{$ref:'#/components/schemas/ReportePdf'}}}]}}}});
const descripcionPdf = 'Requiere ATLAS_REPORTS_ENABLED=true, migración aplicada y rol SUPER_ADMIN, ADMIN o AUDITOR. Cada solicitud pertenece a su creador.';
paths['/api/reportes/pdf'] = {post:{tags:['Reportes'],summary:'Solicitar generación asíncrona de PDF',description:descripcionPdf,security:seguridad,
  requestBody:{required:true,content:{'application/json':{schema:{type:'object',additionalProperties:false,required:['tipo'],properties:{tipo:{type:'string',enum:['biblioteca','pms']},filtros:{type:'object',additionalProperties:false,properties:{fecha_desde:{type:'string',format:'date'},fecha_hasta:{type:'string',format:'date'}}}}},example:{tipo:'biblioteca',filtros:{}}}}},
  responses:{'202':{...respuestaPdf('Solicitud registrada'),headers:{Location:{description:'Ruta de consulta de estado',schema:{type:'string'}}}},'404':{description:'Módulo no habilitado'}}}};
paths['/api/reportes/pdf/{id}'] = {get:{tags:['Reportes'],summary:'Consultar estado de mi solicitud PDF',description:descripcionPdf,security:seguridad,parameters:[id],responses:{'200':respuestaPdf('Estado actual'),'404':{description:'Solicitud inexistente, ajena o módulo no habilitado'}}}};
paths['/api/reportes/pdf/{id}/archivo'] = {get:{tags:['Reportes'],summary:'Descargar PDF generado de mi solicitud',description:descripcionPdf,security:seguridad,parameters:[id],responses:{'200':{description:'Documento PDF',content:{'application/pdf':{schema:{type:'string',format:'binary'}}}},'404':{description:'Solicitud inexistente, ajena o módulo no habilitado'},'409':{description:'Documento aún no generado'}}}};
// Esquemas de edición parcial y estado de los recursos bibliotecarios.
const propiedadesEdicionLibro = {
  titulo: { type: 'string', minLength: 1, maxLength: 255 },
  autor: { type: 'string', nullable: true, maxLength: 200 },
  isbn: { type: 'string', nullable: true, maxLength: 30 },
  categoria: { type: 'string', nullable: true, maxLength: 100 },
  descripcion: { type: 'string', nullable: true, maxLength: 3000 }
};
const propiedadesEdicionMiembro = {
  matricula: { type: 'string', nullable: true, minLength: 1, maxLength: 60 },
  telefono: { type: 'string', nullable: true, minLength: 1, maxLength: 30, pattern: '^[0-9+() .-]+$' }
};
const cuerpoEdicionParcial = (properties: Record<string, unknown>) => ({
  required: true, content: { 'application/json': { schema: {
    type: 'object', additionalProperties: false, minProperties: 1, properties
  } } }
});
ruta('/api/libros/{id}', 'patch').requestBody = cuerpoEdicionParcial(propiedadesEdicionLibro);
ruta('/api/miembros/{id}', 'patch').requestBody = cuerpoEdicionParcial(propiedadesEdicionMiembro);
ruta('/api/miembros/{id}/estado', 'patch').requestBody = {
  required: true, content: { 'application/json': { schema: {
    type: 'object', additionalProperties: false, required: ['activo'], properties: { activo: { type: 'boolean' } }
  } } }
};
// Ejemplos de consulta y uso de la sesión HTTP.
const perfilConsulta: Record<string, string> = {
  '/api/reportes/resumen': 'AUDITOR', '/api/reportes/biblioteca.csv': 'AUDITOR',
  '/api/reportes/pms.csv': 'AUDITOR', '/api/reportes/pdf/{id}': 'AUDITOR',
  '/api/reportes/pdf/{id}/archivo': 'AUDITOR', '/api/auditoria': 'AUDITOR',
  '/api/tareas/mis': 'OPERATOR', '/api/tasks/mis': 'OPERATOR',
  '/api/prestamos/mios': 'cuenta con membresía', '/api/miembros/yo': 'cuenta con membresía',
  '/api/miembros/solicitud/yo': 'cuenta con membresía'
};
const idsConsulta: Record<string, number> = {
  '/api/usuarios/{id}': 28, '/api/miembros/{id}': 21
};
type ParametroConsulta = { name: string; in: string; required?: boolean; schema?: Record<string, unknown>; example?: unknown; description?: string };
for (const [p, item] of Object.entries(paths)) {
  const consulta = item.get as Operacion | undefined;
  if (consulta) {
    const parametros = (consulta.parameters ?? item.parameters ?? []) as ParametroConsulta[];
    consulta.parameters = parametros.map(parametro => {
      if (parametro.in !== 'path') return parametro;
      const valor = parametro.name === 'tipo' ? 'proyecto' : parametro.name === 'id' ? (idsConsulta[p] ?? 1) : undefined;
      return valor === undefined ? parametro : { ...parametro, example: valor,
        description: 'Identificador o tipo de ejemplo; sustituir por el recurso correspondiente.' };
    });
    if (consulta.security) {
      const perfil = perfilConsulta[p];
      const nota = perfil ? 'Perfil de consulta: ' + perfil + '. Los resultados dependen de los permisos y la titularidad.' : 'Los resultados dependen de los permisos de la cuenta.';
      consulta.description = [consulta.description, nota].filter(Boolean).join('\n\n');
    }
  }
}
ruta('/api/auth/login', 'post').description = 'Introducir el correo y la contraseña de una cuenta activa. La respuesta contiene data.tokens.accessToken y data.tokens.refreshToken. Swagger UI aplica el token de acceso a las operaciones protegidas; también se puede usar Authorize.';
ruta('/api/auth/refresh', 'post').description = 'Introducir el refreshToken de la sesión vigente. La respuesta contiene los tokens renovados.';
ruta('/api/auth/logout', 'post').description = 'Introducir el refreshToken vigente para revocar la sesión.';
ruta('/api/reportes/pdf/{id}/archivo', 'get').description = 'Descargar un PDF generado por la misma cuenta que lo solicitó. Consultar el estado antes de descargar.';
ruta('/api/adjuntos/{tipo}/{id}', 'post').description = 'Seleccionar el formato del archivo, adjuntar un PDF, PNG o JPEG y especificar X-Nombre-Archivo con su extensión. El recurso debe admitir cambios.';
const problema = {'application/problem+json':{schema:{$ref:'#/components/schemas/Problema'}}};
const exito = {'application/json':{schema:{$ref:'#/components/schemas/Exito'}}};
for (const item of Object.values(paths)) {
  for (const [metodo, valor] of Object.entries(item)) {
    if (!['get','post','put','patch','delete'].includes(metodo)) continue;
    const op = valor as Operacion;
    const respuestas = op.responses;
    const comunes: Record<string,string> = {'400':'Petición o datos inválidos','429':'Límite de solicitudes','500':'Error interno'};
    if (op.security) { comunes['401']='No autenticado'; comunes['403']='Sin permiso'; }
    for (const [codigo, descripcion] of Object.entries(comunes)) respuestas[codigo] ??= {description:descripcion};
    for (const [codigo, respuesta] of Object.entries(respuestas)) {
      if (/^[45]/.test(codigo)) respuesta.content = problema;
      else if (/^2/.test(codigo) && codigo !== '204' && !respuesta.content) respuesta.content = exito;
    }
  }
}
export const especificacionOpenAPI = {
  ...baseOpenAPI, paths,
  components: {...baseOpenAPI.components, schemas:{...baseOpenAPI.components.schemas,
    ReportePdf:{type:'object',required:['id_reporte','tipo','fecha_desde','fecha_hasta','estado','creado_en','finalizado_en'],properties:{id_reporte:{type:'integer',minimum:1},tipo:{type:'string',enum:['biblioteca','pms']},fecha_desde:{type:'string',format:'date'},fecha_hasta:{type:'string',format:'date'},estado:{type:'string',enum:['PENDIENTE','GENERADO','FALLIDO']},creado_en:{type:'string',format:'date-time'},finalizado_en:{type:'string',format:'date-time',nullable:true}}},
    Exito:{type:'object',required:['success','data','message','meta'],properties:{success:{type:'boolean',enum:[true]},
      data:{description:'Recurso u objeto de respuesta; en listados paginados, arreglo de registros'}, message:{type:'string'},
      meta:{type:'object',nullable:true,required:['page','limit','totalPages','totalRecords'],properties:{page:{type:'integer'},limit:{type:'integer'},totalPages:{type:'integer'},totalRecords:{type:'integer'}}}}}
  }}
};
