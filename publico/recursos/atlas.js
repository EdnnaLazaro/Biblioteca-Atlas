'use strict';

// La sesión de acceso vive exclusivamente en memoria. La renovación se hace
// con una cookie HttpOnly en el servidor, nunca con localStorage.
let tokenAcceso = null;
let usuarioActual = null;
let versionSesion = 0;
let registro = false;
let renovacionPendiente = null;
let temporizadorAviso = null;

const buscar = (id) => document.getElementById(id);
let paginaCatalogo = 1;
let totalPaginasCatalogo = 1;
let libroSeleccionado = null;
let libroEnEdicion = null;
let paginaMiembros = 1;
let totalPaginasMiembros = 1;
let miembroEnEdicion = null;
let usuarioEditandoRoles = null;
let paginaPrestamos = 1;
let totalPaginasPrestamos = 1;
let paginaProyectos = 1;
let totalPaginasProyectos = 1;
let proyectoEnEdicion = null;
let proyectoSeleccionado = null;
let paginaAuditoria = 1;
let paginaNotificaciones = 1;
let reportesInicializados = false;
let totalPaginasNotificaciones = 1;
let relojNotificaciones = null;
let totalPaginasAuditoria = 1;
let paginaTareas = 1;
let totalPaginasTareas = 1;
let tareaSeleccionada = null;
let tareaEnEdicion = null;
let paginaSeguimientosTarea = 1;
let totalPaginasSeguimientosTarea = 1;
let listaProyectosTareas = [];
let proyectoParaFiltrarTareas = null;
const estadosTareaLegibles = { TODO: 'Por hacer', IN_PROGRESS: 'En progreso', IN_REVIEW: 'En revisión', DONE: 'Completada' };
const prioridadesTareaLegibles = { LOW: 'Baja', MEDIUM: 'Media', HIGH: 'Alta', URGENT: 'Urgente' };
const puedeCrearTarea = () => !!usuarioActual?.roles.some(r => ['SUPER_ADMIN','ADMIN','MANAGER'].includes(r));
let ultimaCargaOpcionesProyecto = 0;
const estadosLegibles = { AVAILABLE: 'Disponible', ON_LOAN: 'Prestado', MAINTENANCE: 'Mantenimiento', RETIRED: 'Retirado' };
const puedeGestionarCatalogo = () => !!usuarioActual?.roles.some(r => ['ADMIN', 'SUPER_ADMIN'].includes(r));

const nombresRoles = Object.freeze({ SUPER_ADMIN: "Superadministrador", ADMIN: "Administrador", MANAGER: "Responsable de proyectos", OPERATOR: "Operador", AUDITOR: "Auditor", READER: "Lector" });
const nombreRol = rol => nombresRoles[rol] || rol;

function aviso(mensaje, error = false) {
  const el = buscar('aviso');
  el.setAttribute('role', error ? 'alert' : 'status');
  el.setAttribute('aria-live', error ? 'assertive' : 'polite');
  el.textContent = mensaje;
  el.classList.toggle('error', error);
  el.classList.remove('oculto');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => el.classList.add('oculto'), 4500);
}

async function leerRespuesta(respuesta) {
  if (respuesta.status === 204) return null;
  let datos;
  try { datos = await respuesta.json(); }
  catch { datos = {}; }
  if (!respuesta.ok) throw new Error(datos.detail || datos.title || 'No se pudo completar la solicitud');
  if (datos && datos.success === true && Object.prototype.hasOwnProperty.call(datos, 'data')) {
    if (datos.meta) return { datos: datos.data, meta: { pagina: datos.meta.page, limite: datos.meta.limit, total: datos.meta.totalRecords, paginas: datos.meta.totalPages } };
    return datos.data;
  }
  return datos;
}

async function solicitar(ruta, opciones = {}) {
  const encabezados = { ...opciones.headers };
  if (opciones.body && typeof opciones.body === 'string') encabezados['Content-Type'] = 'application/json';
  const respuesta = await fetch(ruta, {
    ...opciones, headers: encabezados, credentials: 'same-origin', cache: 'no-store'
  });
  return leerRespuesta(respuesta);
}

async function renovarSesion() {
  if (!renovacionPendiente) {
    const sesion = versionSesion;
    renovacionPendiente = solicitar('/web/sesion/renovar', { method: 'POST' })
      .then(datos => { if (sesion !== versionSesion) throw new Error('La sesión cambió'); tokenAcceso = datos.accessToken; return datos; })
      .finally(() => { renovacionPendiente = null; });
  }
  return renovacionPendiente;
}

async function solicitarAutorizado(ruta, opciones = {}, segundoIntento = false) {
  const sesion = versionSesion;
  if (!tokenAcceso) throw new Error('La sesión no está disponible');
  const encabezados = { ...opciones.headers, Authorization: `Bearer ${tokenAcceso}` };
  if (typeof opciones.body === 'string') encabezados['Content-Type'] = 'application/json';
  const respuesta = await fetch(ruta, { ...opciones, headers: encabezados, credentials: 'same-origin', cache: 'no-store' });
  if (sesion !== versionSesion) throw new Error('La sesión cambió');
  if (respuesta.status === 401 && !segundoIntento) {
    try { await renovarSesion(); }
    catch { if (sesion === versionSesion) mostrarAcceso(); throw new Error('Tu sesión expiró. Inicia sesión nuevamente'); }
    if (sesion !== versionSesion) throw new Error('La sesión cambió');
    return solicitarAutorizado(ruta, opciones, true);
  }
  const datos = await leerRespuesta(respuesta);
  if (sesion !== versionSesion) throw new Error('La sesión cambió');
  return datos;
}

function iniciales(nombre) {
  return String(nombre || 'AT').split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase();
}

function rolesEn(contenedor, roles) {
  contenedor.replaceChildren();
  (roles || []).forEach(rol => {
    const span = document.createElement('span');
    span.className = 'rol-chip';
    span.textContent = nombreRol(rol);
    contenedor.appendChild(span);
  });
}

function limpiarEstadoPms() {
  proyectoSeleccionado = proyectoEnEdicion = tareaSeleccionada = tareaEnEdicion = null;
  proyectoParaFiltrarTareas = null;
  listaProyectosTareas = [];
  paginaProyectos = paginaTareas = paginaSeguimientosTarea = 1;
  totalPaginasProyectos = totalPaginasTareas = totalPaginasSeguimientosTarea = 1;
  ultimaCargaOpcionesProyecto = 0;
  for (const id of ['detalleProyecto','editorProyecto','detalleTarea','editorTarea','editarProyecto','bajaProyecto','formMiembroProyecto','ayudaMiembrosProyecto','actualizarOpcionesProyecto','editarTarea','bajaTarea','formAsignarTarea','ayudaAsignacionTarea','panelCambiarEstadoTarea','formSeguimientoTarea']) buscar(id).classList.add('oculto');
  for (const id of ['tablaProyectos','tablaMiembrosProyecto','tablaTareas','tablaAsignadosTarea','tablaHistorialTarea','listaSeguimientosTarea']) buscar(id).replaceChildren();
  for (const id of ['formFiltroProyectos','formFiltroTareas','formMiembroProyecto','formAsignarTarea','formSeguimientoTarea']) buscar(id).reset();
  for (const id of ['correoMiembroProyecto','personaAsignableTarea','proyectoFiltroTarea','proyectoNuevaTarea']) buscar(id).replaceChildren(new Option('Selecciona una opción...', ''));
  for (const id of ['resumenProyectos','resumenTareas']) buscar(id).textContent = '';
  document.querySelectorAll('.panel-adjuntos').forEach(p => p.remove());
}

function mostrarAcceso() {
  versionSesion++;
  limpiarEstadoPms();
  document.title = "Acceso · Biblioteca Atlas";
  clearInterval(relojNotificaciones); relojNotificaciones = null;
  tokenAcceso = null;
  usuarioActual = null;
  buscar('aplicacion').classList.add('oculto');
  buscar('acceso').classList.remove('oculto');
  buscar('contrasena').value = '';
  libroSeleccionado = null;
  buscar('detalleLibro').classList.add('oculto');
  buscar('editorLibro').classList.add('oculto');
  buscar('editorEjemplar').classList.add('oculto');
  buscar('editorMiembro').classList.add('oculto');
  buscar('panelEditarRoles').classList.add('oculto');
  buscar('tablaAuditoria').replaceChildren();
  buscar('resumenBibliotecaReportes').replaceChildren();
  buscar('resumenPmsReportes').replaceChildren();
  buscar('actividadReportes').replaceChildren();
  buscar('tablaAsignacionesReportes').replaceChildren();
  reportesInicializados = false;
  buscar('listaNotificaciones').replaceChildren();
  buscar('contadorNotificaciones').classList.add('oculto');
  buscar('contadorNotificaciones').textContent = '0';
  buscar('totalAuditoria').textContent = 'Sin consultar';
  buscar('editorTarea').classList.add('oculto');
  buscar('detalleTarea').classList.add('oculto');
  tareaSeleccionada = null;
}

let intervaloNotificaciones = 60;
function mostrarAplicacion(usuario) {
  versionSesion++;
  limpiarEstadoPms();
  usuarioActual = usuario;
  buscar('acceso').classList.add('oculto');
  buscar('aplicacion').classList.remove('oculto');
  buscar('usuarioCabecera').textContent = usuario.nombre;
  buscar('rolCabecera').textContent = usuario.roles.map(nombreRol).join(' · ') || 'Cuenta general';
  buscar('inicialesCabecera').textContent = iniciales(usuario.nombre);
  buscar('inicialesPerfil').textContent = iniciales(usuario.nombre);
  buscar('saludoUsuario').textContent = `Hola, ${usuario.nombre.split(' ')[0]}`;
  buscar('nombreResumen').textContent = usuario.nombre;
  buscar('correoResumen').textContent = usuario.correo;
  buscar('nombrePerfil').textContent = usuario.nombre;
  buscar('correoPerfil').textContent = usuario.correo;
  buscar('idPerfil').textContent = String(usuario.id_usuario);
  rolesEn(buscar('rolesResumen'), usuario.roles.length ? usuario.roles : ['Cuenta general']);
  rolesEn(buscar('rolesPerfil'), usuario.roles.length ? usuario.roles : ['Cuenta general']);
  const administrador = usuario.roles.some(r => r === 'SUPER_ADMIN' || r === 'ADMIN');
  buscar('menuUsuarios').classList.toggle('oculto', !administrador);
  buscar('menuConfiguraciones').classList.toggle('oculto', !administrador);
  void cargarPreferencias();
  buscar('menuAuditoria').classList.toggle('oculto', !usuario.roles.some(r => ['SUPER_ADMIN','ADMIN','AUDITOR'].includes(r)));
  buscar('menuReportes').classList.toggle('oculto', !usuario.roles.some(r => ['SUPER_ADMIN','ADMIN','AUDITOR'].includes(r)));
  const usuarioPms = usuario.roles.some(r => ['SUPER_ADMIN','ADMIN','MANAGER','OPERATOR','AUDITOR'].includes(r));
  buscar('menuNotificaciones').classList.toggle('oculto', !usuarioPms);
  clearInterval(relojNotificaciones);
  if (usuarioPms) {
    void actualizarContadorNotificaciones();
    relojNotificaciones = setInterval(() => {
      if (!document.hidden && tokenAcceso) {
        void actualizarContadorNotificaciones();
        if (buscar('vista-notificaciones').classList.contains('activa')) void cargarNotificaciones();
      }
    }, intervaloNotificaciones * 1000);
  }
  // La interfaz muestra las opciones PMS según los roles; la API valida el acceso a cada recurso.
  const personalPms = usuario.roles.some(r => ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'].includes(r));
  buscar('tarjetaResumenPms').classList.toggle('oculto', !personalPms);
  buscar('accesoProyectos').classList.toggle('oculto', !personalPms);
  buscar('accesoNotificaciones').classList.toggle('oculto', !personalPms);
  buscar('menuPrestamos').classList.remove('oculto');
  buscar('panelGestionPrestamos').classList.toggle('oculto', !administrador);
  buscar('panelAdministrarPrestamos').classList.toggle('oculto', !administrador);
  buscar('nuevoProyecto').classList.toggle('oculto', !usuario.roles.some(r => ['ADMIN','SUPER_ADMIN','MANAGER'].includes(r)));
  buscar('nuevaTarea').classList.toggle('oculto', !puedeCrearTarea());
  buscar('soloMisTareas').checked = usuario.roles.includes('OPERATOR') && !puedeCrearTarea();
  for (const id of ['tituloPms', 'menuProyectos', 'menuTareas']) {
    buscar(id).classList.toggle('oculto', !personalPms);
  }
  buscar('nuevoMiembro').classList.toggle('oculto', !administrador);
  buscar('panelAdministrarMiembros').classList.toggle('oculto', !administrador);
  buscar('panelMiembroPersonal').classList.toggle('oculto', administrador);
  buscar('panelSolicitudesLectura').classList.toggle('oculto', !administrador);
  ['nuevoLibro', 'editarLibro', 'bajaLibro', 'nuevoEjemplar'].forEach(id => buscar(id).classList.toggle('oculto', !administrador));
  navegar('inicio');
  if (administrador) void cargarSolicitudes();
}

function cambiarFormulario(esRegistro) {
  registro = esRegistro;
  buscar('mostrarLogin').classList.toggle('activa', !registro);
  buscar('mostrarRegistro').classList.toggle('activa', registro);
  buscar('mostrarLogin').setAttribute('aria-pressed', String(!registro));
  buscar('mostrarRegistro').setAttribute('aria-pressed', String(registro));
  buscar('campoNombre').classList.toggle('oculto', !registro);
  buscar('reglasRegistro').classList.toggle('oculto', !registro);
  buscar('nombre').required = registro;
  buscar('contrasena').autocomplete = registro ? 'new-password' : 'current-password';
  buscar('tituloFormulario').textContent = registro ? 'Crea tu cuenta' : 'Bienvenido a Atlas';
  buscar('descripcionFormulario').textContent = registro ? 'Crea una cuenta general. Solo un administrador puede asignar permisos de trabajo.' : 'Ingresa con tu cuenta para acceder al panel.';
  buscar('enviarAcceso').textContent = registro ? 'Crear mi cuenta' : 'Entrar a mi cuenta';
  buscar('errorAcceso').classList.add('oculto');
  buscar('errorAcceso').textContent = '';
}

async function autenticar(evento) {
  evento.preventDefault();
  const boton = buscar('enviarAcceso');
  const error = buscar('errorAcceso');
  error.classList.add('oculto');
  boton.disabled = true;
  const mensajeOriginal = boton.textContent;
  boton.textContent = 'Validando...';
  const cuerpo = {
    correo: buscar('correo').value.trim(),
    password: buscar('contrasena').value
  };
  if (registro) cuerpo.nombre = buscar('nombre').value.trim();
  try {
    const ruta = registro ? '/web/sesion/registrar' : '/web/sesion/login';
    const datos = await solicitar(ruta, { method: 'POST', body: JSON.stringify(cuerpo) });
    tokenAcceso = datos.accessToken;
    mostrarAplicacion(datos.usuario);
    aviso(registro ? 'Cuenta creada y sesión iniciada.' : 'Sesión iniciada correctamente.');
  } catch (e) {
    error.textContent = e instanceof Error ? e.message : 'No fue posible iniciar sesión';
    error.classList.remove('oculto');
  } finally {
    boton.disabled = false;
    boton.textContent = mensajeOriginal;
  }
}

function navegar(pagina) {
  if (['auditoria', 'reportes'].includes(pagina) && !usuarioActual?.roles.some(r => ['ADMIN', 'SUPER_ADMIN', 'AUDITOR'].includes(r))) {
    aviso('No tienes permisos para consultar esta información.', true); return;
  }
  if (['usuarios','configuraciones'].includes(pagina) && !usuarioActual?.roles.some(r => ['ADMIN', 'SUPER_ADMIN'].includes(r))) {
    aviso('No tienes permisos para acceder a esta sección.', true); return;
  }
  if (['proyectos', 'tareas', 'notificaciones'].includes(pagina) &&
      !usuarioActual?.roles.some(r => ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'AUDITOR'].includes(r))) {
    aviso('No tienes permisos para gestionar proyectos o tareas.', true); return;
  }
  const el = buscar(`vista-${pagina}`);
  if (!el || !el.classList.contains('vista')) return;
  document.querySelectorAll('[data-pagina].nav').forEach(b => {
    const activa = b.dataset.pagina === pagina;
    b.classList.toggle('active', activa);
    if (activa) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.vista').forEach(v => v.classList.remove('activa'));
  el.classList.add('activa');
  const titulo = el.querySelector('h1');
  buscar('rutaActual').textContent = titulo?.textContent || 'Panel general';
  document.title = `${buscar('rutaActual').textContent} · Biblioteca Atlas`;
  if (titulo) { titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
  if (pagina === 'inicio' && usuarioActual?.roles.some(r => ['SUPER_ADMIN','ADMIN','MANAGER','OPERATOR','AUDITOR'].includes(r))) void cargarResumenMisTareas();
  if (pagina === 'auditoria') { paginaAuditoria = 1; void cargarAuditoria(); }
  if (pagina === 'reportes') { prepararReportes(); void cargarReportes(); }
  if (pagina === 'notificaciones') { paginaNotificaciones = 1; void cargarNotificaciones(); }
  if (pagina === 'usuarios') void cargarUsuarios();
  if (pagina === 'configuraciones') void cargarConfiguraciones();
  if (pagina === 'libros') void cargarLibros();
  if (pagina === 'miembros') { void cargarMiembros(); if (puedeGestionarMiembros()) void cargarSolicitudes(); }
  if (pagina === 'prestamos') { void cargarMisPrestamos(); if (puedeGestionarCatalogo()) { void cargarOpcionesPrestamos(); void cargarPrestamos(); } }
  if (pagina === 'proyectos') void cargarProyectos();
  if (pagina === 'tareas') { const proyectoInicial = proyectoParaFiltrarTareas; proyectoParaFiltrarTareas = null; void prepararTareas(proyectoInicial); }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function cargarUsuarios() {
  mensajeEnTabla('tablaUsuarios', 6, 'Consultando cuentas...');
  try {
    const { datos: usuarios } = await solicitarAutorizado('/api/usuarios');
    buscar('tablaUsuarios').replaceChildren();
    if (!usuarios.length) return mensajeEnTabla('tablaUsuarios', 6, 'Todavía no hay usuarios');
    const superadmin = usuarioActual?.roles.includes('SUPER_ADMIN');
    for (const usuario of usuarios) {
      const fila = document.createElement('tr');
      [String(usuario.id_usuario), usuario.nombre, usuario.correo,
        usuario.roles.map(nombreRol).join(', ') || 'Cuenta general', usuario.activo ? 'Activo' : 'Inactivo']
        .forEach(valor => fila.appendChild(celda(valor)));
      const acciones = document.createElement('td');
      if (superadmin && usuario.id_usuario !== usuarioActual.id_usuario) {
        const boton = document.createElement('button'); boton.type = 'button';
        boton.className = 'btn secondary sm'; boton.textContent = 'Asignar roles';
        boton.addEventListener('click', () => editarRolesUsuario(usuario));
        acciones.appendChild(boton);
      } else acciones.textContent = '—';
      fila.appendChild(acciones); buscar('tablaUsuarios').appendChild(fila);
    }
  } catch (e) {
    mensajeEnTabla('tablaUsuarios', 6, e.message || 'No se pudieron cargar los usuarios');
  }
}

function editarRolesUsuario(usuario) {
  usuarioEditandoRoles = usuario;
  buscar('tituloEditarRoles').textContent = `Roles de ${usuario.nombre}`;
  document.querySelectorAll('[name="rolAsignar"]').forEach(caja => {
    caja.checked = usuario.roles.includes(caja.value);
  });
  buscar('panelEditarRoles').classList.remove('oculto');
  buscar('panelEditarRoles').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function guardarRolesUsuario(evento) {
  evento.preventDefault();
  if (!usuarioEditandoRoles || !usuarioActual?.roles.includes('SUPER_ADMIN')) return;
  const boton = buscar('guardarRoles'); boton.disabled = true;
  const roles = [...document.querySelectorAll('[name="rolAsignar"]:checked')].map(c => c.value);
  try {
    await solicitarAutorizado(`/api/usuarios/${usuarioEditandoRoles.id_usuario}/roles`, {
      method: 'PUT', body: JSON.stringify({ roles })
    });
    buscar('panelEditarRoles').classList.add('oculto');
  buscar('editorTarea').classList.add('oculto');
  buscar('detalleTarea').classList.add('oculto');
  tareaSeleccionada = null;
    usuarioEditandoRoles = null;
    aviso('Roles actualizados. La persona debe iniciar sesión de nuevo para ver los cambios.');
    await cargarUsuarios();
    if (proyectoSeleccionado?.puede_editar) await cargarOpcionesIntegrantesProyecto();
  } catch (e) { aviso(e.message, true); }
  finally { boton.disabled = false; }
}

async function registrarOperador(evento) {
  evento.preventDefault();
  const boton = buscar('botonRegistrarOperador'); boton.disabled = true;
  try {
    await solicitarAutorizado('/api/usuarios/operadores', { method: 'POST', body: JSON.stringify({
      nombre: buscar('nombreOperador').value.trim(),
      correo: buscar('correoOperador').value.trim(),
      password: buscar('claveOperador').value
    }) });
    buscar('formRegistrarOperador').reset();
    aviso('Operador registrado. Entrega su contraseña inicial por un canal seguro.');
    await cargarUsuarios();
    if (proyectoSeleccionado?.puede_editar) await cargarOpcionesIntegrantesProyecto();
  } catch (e) { aviso(e.message, true); }
  finally { boton.disabled = false; }
}

async function cargarSolicitudes() {
  if (!puedeGestionarMiembros()) return;
  mensajeEnTabla('tablaSolicitudes', 4, 'Consultando solicitudes...');
  try {
    const { datos, total } = await solicitarAutorizado('/api/miembros/solicitudes/pendientes');
    buscar('resumenSolicitudes').textContent = `${total} solicitud(es) pendientes de aprobación`;
    buscar('contadorSolicitudes').textContent = String(total);
    buscar('contadorSolicitudes').classList.toggle('oculto', total === 0);
    buscar('tablaSolicitudes').replaceChildren();
    if (!datos.length) return mensajeEnTabla('tablaSolicitudes', 4, 'No hay solicitudes pendientes.');
    for (const miembro of datos) {
      const tr = document.createElement('tr');
      [miembro.usuario.nombre, miembro.usuario.correo,
        miembro.solicitado_en ? new Date(miembro.solicitado_en).toLocaleDateString('es-MX') : '—']
        .forEach(v => tr.appendChild(celda(v)));
      const celdaAcciones = document.createElement('td');
      const acciones = document.createElement('div'); acciones.className = 'acciones-catalogo';
      for (const decision of ['APROBAR', 'RECHAZAR']) {
        const b = document.createElement('button'); b.type = 'button';
        b.className = `btn sm ${decision === 'RECHAZAR' ? 'danger' : ''}`;
        b.textContent = decision === 'APROBAR' ? 'Aprobar' : 'Rechazar';
        b.addEventListener('click', async () => {
          let motivo;
          if (decision === 'RECHAZAR') {
            motivo = prompt('Motivo del rechazo (5 a 250 caracteres):');
            if (motivo === null) return;
            if (motivo.trim().length < 5) return aviso('Explica el motivo del rechazo.', true);
          } else if (!confirm(`¿Aprobar a ${miembro.usuario.nombre} como lector?`)) return;
          b.disabled = true;
          try {
            await solicitarAutorizado(`/api/miembros/solicitudes/${miembro.id_miembro}/resolver`, {
              method: 'PATCH', body: JSON.stringify({ decision, ...(motivo ? { motivo: motivo.trim() } : {}) })
            });
            aviso(decision === 'APROBAR' ? 'Membresía aprobada' : 'Solicitud rechazada');
            await Promise.all([cargarSolicitudes(), cargarMiembros()]);
          } catch (e) { aviso(e.message, true); b.disabled = false; }
        });
        acciones.appendChild(b);
      }
      celdaAcciones.appendChild(acciones); tr.appendChild(celdaAcciones); buscar('tablaSolicitudes').appendChild(tr);
    }
  } catch (e) {
    mensajeEnTabla('tablaSolicitudes', 4, e.message || 'Error consultando solicitudes');
  }
}

async function cargarMiSolicitud() {
  const mensaje = buscar('mensajeMiembroPersonal');
  buscar('formSolicitudContenedor').classList.add('oculto');
  mensaje.textContent = 'Consultando tu membresía...';
  try {
    const datos = await solicitarAutorizado('/api/miembros/solicitud/yo');
    if (datos.estado === 'SIN_SOLICITUD') {
      mensaje.textContent = 'No tienes membresía. Puedes solicitarla desde aquí.';
      buscar('formSolicitudContenedor').classList.remove('oculto');
    } else if (datos.estado === 'PENDIENTE') {
      mensaje.textContent = 'Tu solicitud está pendiente de revisión por un administrador.';
    } else if (datos.estado === 'RECHAZADA') {
      mensaje.textContent = `Solicitud rechazada: ${datos.motivo_rechazo || 'Sin motivo'}; puedes volver a solicitarla.`;
      buscar('formSolicitudContenedor').classList.remove('oculto');
    } else {
      mensaje.textContent = `Matrícula: ${datos.matricula || 'No asignada'} · ${datos.activo ? 'Lector habilitado' : 'Lector deshabilitado'}`;
    }
  } catch (e) { mensaje.textContent = e.message || 'Error consultando membresía'; }
}

async function solicitarMembresia(evento) {
  evento.preventDefault();
  const b = buscar('botonSolicitarMembresia'); b.disabled = true;
  try {
    await solicitarAutorizado('/api/miembros/solicitud', { method: 'POST', body: JSON.stringify({
      telefono: buscar('telefonoSolicitud').value.trim() || null
    }) });
    aviso('Solicitud enviada al administrador');
    await cargarMiSolicitud();
  } catch (e) { aviso(e.message, true); }
  finally { b.disabled = false; }
}

async function salir() {
  const boton = buscar('botonSalir');
  boton.disabled = true;
  try { await solicitar('/web/sesion/salir', { method: 'POST' }); }
  catch { aviso('Se cerró la sesión local. Revisa tu conexión.', true); }
  finally { boton.disabled = false; mostrarAcceso(); }
}

async function restaurarSesion() {
  try {
    await renovarSesion();
    const usuario = await solicitarAutorizado('/api/auth/me');
    mostrarAplicacion(usuario);
  } catch { mostrarAcceso(); }
}

// Notificaciones personales. Cada respuesta se valida contra el usuario de la sesión actual.
function fechaNotificacion(valor) {
  const f = new Date(valor);
  return Number.isNaN(f.getTime()) ? '—' : f.toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });
}
async function actualizarContadorNotificaciones() {
  const actual = usuarioActual?.id_usuario;
  if (!actual) return;
  try {
    const r = await solicitarAutorizado('/api/notificaciones/resumen');
    if (usuarioActual?.id_usuario !== actual) return;
    const n = Math.max(0, Number(r.no_leidas) || 0);
    buscar('contadorNotificaciones').textContent = n > 99 ? '99+' : String(n);
    buscar('contadorNotificaciones').classList.toggle('oculto', n === 0);
  } catch { /* No bloquear el resto de la aplicación si fallan las notificaciones. */ }
}
async function cargarNotificaciones() {
  const actual = usuarioActual?.id_usuario;
  if (!actual) return;
  const lista = buscar('listaNotificaciones');
  lista.replaceChildren();
  const cargando = document.createElement('p'); cargando.className = 'muted';
  cargando.textContent = 'Consultando notificaciones...'; lista.append(cargando);
  try {
    const qs = new URLSearchParams({ pagina: String(paginaNotificaciones), limite: '20',
      solo_no_leidas: String(buscar('soloNoLeidas').checked) });
    const r = await solicitarAutorizado(`/api/notificaciones?${qs}`);
    if (usuarioActual?.id_usuario !== actual) return;
    lista.replaceChildren();
    totalPaginasNotificaciones = r.meta.paginas;
    buscar('resumenNotificaciones').textContent = `${r.meta.total} aviso(s) con el filtro actual`;
    buscar('paginaNotificaciones').textContent = `Página ${paginaNotificaciones} de ${Math.max(1, totalPaginasNotificaciones)}`;
    buscar('notificacionesAnterior').disabled = paginaNotificaciones <= 1;
    buscar('notificacionesSiguiente').disabled = paginaNotificaciones >= totalPaginasNotificaciones;
    if (!r.datos.length) {
      const vacio = document.createElement('p'); vacio.className = 'muted';
      vacio.textContent = 'No tienes notificaciones con este filtro.'; lista.append(vacio);
    }
    for (const n of r.datos) {
      const tarjeta = document.createElement('article');
      tarjeta.className = `notificacion-item${n.leida_en ? '' : ' sin-leer'}`;
      const contenido = document.createElement('div');
      const titulo = document.createElement('strong'); titulo.textContent = n.titulo;
      const mensaje = document.createElement('p'); mensaje.textContent = n.mensaje;
      const fecha = document.createElement('small');
      fecha.textContent = `${fechaNotificacion(n.creado_en)} · ${n.leida_en ? 'Leída' : 'Sin leer'}`;
      contenido.append(titulo, mensaje, fecha);
      const acciones = document.createElement('div'); acciones.className = 'acciones-notificacion';
      if (!n.leida_en) {
        const marcar = document.createElement('button');
        marcar.type = 'button'; marcar.className = 'btn secondary sm'; marcar.textContent = 'Marcar leída';
        marcar.addEventListener('click', () => void marcarNotificacion(n.id_notificacion));
        acciones.append(marcar);
      }
      if (n.id_tarea) {
        const abrir = document.createElement('button');
        abrir.type = 'button'; abrir.className = 'btn secondary sm'; abrir.textContent = 'Ver tarea';
        abrir.addEventListener('click', () => { navegar('tareas'); void verTarea(n.id_tarea); });
        acciones.append(abrir);
      }
      tarjeta.append(contenido, acciones); lista.append(tarjeta);
    }
    void actualizarContadorNotificaciones();
  } catch (error) {
    if (usuarioActual?.id_usuario !== actual) return;
    lista.replaceChildren();
    const errorTexto = document.createElement('p'); errorTexto.className = 'muted';
    errorTexto.textContent = 'No fue posible consultar tus notificaciones.'; lista.append(errorTexto);
    aviso(error.message || 'Error al consultar avisos', true);
  }
}
async function marcarNotificacion(id) {
  try {
    await solicitarAutorizado(`/api/notificaciones/${id}/leer`, { method: 'PATCH' });
    await cargarNotificaciones();
  } catch (error) { aviso(error.message, true); }
}
async function marcarTodasNotificaciones() {
  const boton = buscar('marcarTodasNotificaciones'); boton.disabled = true;
  try {
    const r = await solicitarAutorizado('/api/notificaciones/leer-todas', { method: 'PATCH' });
    aviso(`${r.total} aviso(s) marcado(s) como leídos`);
    paginaNotificaciones = 1; await cargarNotificaciones();
  } catch (error) { aviso(error.message, true); }
  finally { boton.disabled = false; }
}
buscar('recargarNotificaciones').addEventListener('click', () => void cargarNotificaciones());
buscar('marcarTodasNotificaciones').addEventListener('click', () => void marcarTodasNotificaciones());
buscar('soloNoLeidas').addEventListener('change', () => { paginaNotificaciones = 1; void cargarNotificaciones(); });
buscar('notificacionesAnterior').addEventListener('click', () => {
  if (paginaNotificaciones > 1) { paginaNotificaciones--; void cargarNotificaciones(); }
});
buscar('notificacionesSiguiente').addEventListener('click', () => {
  if (paginaNotificaciones < totalPaginasNotificaciones) { paginaNotificaciones++; void cargarNotificaciones(); }
});

// Auditoría de solo lectura; la autorización también se aplica en el servidor.
function textoFechaAuditoria(valor) {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? '—' : fecha.toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });
}
function filtrosAuditoria() {
  const params = new URLSearchParams({ pagina: String(paginaAuditoria), limite: '20' });
  for (const [campo, id] of [['entidad','entidadAuditoria'], ['accion','accionAuditoria'],
      ['id_usuario','usuarioAuditoria'], ['fecha_desde','desdeAuditoria'], ['fecha_hasta','hastaAuditoria']]) {
    const valor = buscar(id).value.trim();
    if (valor) params.set(campo, valor);
  }
  return params;
}
async function cargarAuditoria() {
  const usuarioEnConsulta = usuarioActual?.id_usuario;
  if (!usuarioEnConsulta) return;
  const tabla = buscar('tablaAuditoria');
  tabla.replaceChildren();
  const cargando = document.createElement('tr');
  const mensaje = document.createElement('td'); mensaje.colSpan = 5; mensaje.textContent = 'Consultando movimientos...';
  cargando.appendChild(mensaje); tabla.appendChild(cargando);
  try {
    const respuesta = await solicitarAutorizado(`/api/auditoria?${filtrosAuditoria()}`);
    if (usuarioActual?.id_usuario !== usuarioEnConsulta) return;
    tabla.replaceChildren();
    totalPaginasAuditoria = respuesta.meta.paginas;
    buscar('totalAuditoria').textContent = `${respuesta.meta.total} movimiento(s)`;
    buscar('paginaAuditoria').textContent = `Página ${respuesta.meta.pagina} de ${Math.max(1, respuesta.meta.paginas)}`;
    buscar('auditoriaAnterior').disabled = paginaAuditoria <= 1;
    buscar('auditoriaSiguiente').disabled = paginaAuditoria >= totalPaginasAuditoria;
    if (!respuesta.datos.length) {
      const fila = document.createElement('tr'); const cel = document.createElement('td');
      cel.colSpan = 5; cel.textContent = 'No se encontraron movimientos con estos filtros.';
      fila.appendChild(cel); tabla.appendChild(fila); return;
    }
    for (const dato of respuesta.datos) {
      const fila = document.createElement('tr');
      const celdaTexto = (valor) => { const td = document.createElement('td'); td.textContent = String(valor ?? '—'); return td; };
      const usuario = dato.usuario ? `${dato.usuario.nombre} (#${dato.usuario.id_usuario})` : 'Sistema';
      fila.append(
        celdaTexto(textoFechaAuditoria(dato.fecha_registro)),
        celdaTexto(usuario),
        celdaTexto(dato.accion.replaceAll('_', ' ')),
        celdaTexto(`${dato.entidad}${dato.id_entidad == null ? '' : ` #${dato.id_entidad}`}`)
      );
      const detalles = document.createElement('td');
      if (dato.detalle && Object.keys(dato.detalle).length) {
        const bloque = document.createElement('details'); const resumen = document.createElement('summary');
        resumen.textContent = 'Ver detalle';
        const pre = document.createElement('pre'); pre.className = 'detalle-auditoria';
        pre.textContent = JSON.stringify(dato.detalle, null, 2);
        bloque.append(resumen, pre); detalles.appendChild(bloque);
      } else detalles.textContent = '—';
      fila.appendChild(detalles); tabla.appendChild(fila);
    }
  } catch (error) {
    if (usuarioActual?.id_usuario !== usuarioEnConsulta) return;
    tabla.replaceChildren(); const fila = document.createElement('tr'); const cel = document.createElement('td');
    cel.colSpan = 5; cel.textContent = 'No fue posible consultar la auditoría.';
    fila.appendChild(cel); tabla.appendChild(fila);
    buscar('totalAuditoria').textContent = 'Consulta no disponible';
    aviso(error.message || 'Error de auditoría', true);
  }
}

buscar('filtroAuditoria').addEventListener('submit', evento => {
  evento.preventDefault(); paginaAuditoria = 1; void cargarAuditoria();
});
buscar('recargarAuditoria').addEventListener('click', () => void cargarAuditoria());
buscar('limpiarAuditoria').addEventListener('click', () => {
  buscar('filtroAuditoria').reset(); paginaAuditoria = 1; void cargarAuditoria();
});
buscar('auditoriaAnterior').addEventListener('click', () => {
  if (paginaAuditoria > 1) { paginaAuditoria--; void cargarAuditoria(); }
});
buscar('auditoriaSiguiente').addEventListener('click', () => {
  if (paginaAuditoria < totalPaginasAuditoria) { paginaAuditoria++; void cargarAuditoria(); }
});

function fechaMexicoReportes() {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const valor = tipo => partes.find(p => p.type === tipo)?.value || '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}
function prepararReportes() {
  if (reportesInicializados) return;
  const hasta = fechaMexicoReportes();
  const fecha = new Date(`${hasta}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() - 29);
  buscar('fechaDesdeReportes').value = fecha.toISOString().slice(0, 10);
  buscar('fechaHastaReportes').value = hasta;
  reportesInicializados = true;
}
function filtrosReportes() {
  const desde = buscar('fechaDesdeReportes').value;
  const hasta = buscar('fechaHastaReportes').value;
  if (!desde || !hasta || desde > hasta) throw new Error('Revisa las fechas del reporte.');
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000;
  if (dias > 365) throw new Error('Selecciona un periodo de máximo 366 días.');
  return new URLSearchParams({ fecha_desde: desde, fecha_hasta: hasta });
}
function metricasReportes(destino, campos, datos) {
  const panel = buscar(destino); panel.replaceChildren();
  for (const [clave, nombre, periodo] of campos) {
    const card = document.createElement('div');
    card.className = `dato-reporte${periodo ? ' en-periodo' : ''}`;
    const etiqueta = document.createElement('span'); etiqueta.textContent = nombre;
    const valor = document.createElement('strong');
    valor.textContent = new Intl.NumberFormat('es-MX').format(Number(datos[clave] ?? 0));
    card.append(etiqueta, valor); panel.append(card);
  }
}
function mostrarActividadReportes(datos) {
  const contenedor = buscar('actividadReportes'); contenedor.replaceChildren();
  const dias = datos.slice(-14);
  const maximo = Math.max(1, ...dias.flatMap(d => [Number(d.prestamos), Number(d.devoluciones)]));
  for (const d of dias) {
    const fila = document.createElement('div'); fila.className = 'dia-reporte';
    const fecha = document.createElement('span'); fecha.textContent = d.fecha;
    const barras = document.createElement('div'); barras.className = 'barras-reporte';
    for (const [valor, tipo] of [[d.prestamos, 'prestamo'], [d.devoluciones, 'devolucion']]) {
      const ancho = Math.max(0, Number(valor) / maximo * 100);
      const barra = document.createElement('div'); barra.className = `barra-reporte ${tipo}`;
      barra.style.width = `${ancho}%`; barra.title = `${tipo}: ${valor}`;
      barra.setAttribute('aria-label', `${tipo}: ${valor}`); barras.append(barra);
    }
    const numeros = document.createElement('span'); numeros.textContent = `${d.prestamos} / ${d.devoluciones}`;
    fila.append(fecha, barras, numeros); contenedor.append(fila);
  }
  const leyenda = document.createElement('div'); leyenda.className = 'leyenda-reportes';
  for (const [clase, nombre] of [['prestamos','Préstamos'], ['devoluciones','Devoluciones']]) {
    const texto = document.createElement('span'); texto.className = clase; texto.textContent = nombre; leyenda.append(texto);
  }
  contenedor.append(leyenda);
}
async function cargarReportes() {
  const idUsuario = usuarioActual?.id_usuario;
  if (!idUsuario) return;
  buscar('estadoReportes').textContent = 'Consultando datos reales de PostgreSQL...';
  try {
    const filtros = filtrosReportes();
    const datos = await solicitarAutorizado(`/api/reportes/resumen?${filtros}`);
    if (usuarioActual?.id_usuario !== idUsuario) return;
    metricasReportes('resumenBibliotecaReportes', [
      ['titulos','Títulos registrados'], ['ejemplares','Ejemplares'], ['ejemplares_disponibles','Ejemplares disponibles'],
      ['lectores_aprobados','Lectores aprobados'], ['prestamos_activos','Préstamos activos'],
      ['prestamos_vencidos','Préstamos vencidos'], ['prestamos_periodo','Préstamos en el periodo',true],
      ['devoluciones_periodo','Devoluciones en el periodo',true]
    ], datos.biblioteca);
    metricasReportes('resumenPmsReportes', [
      ['proyectos_planeacion','Proyectos en planeación'], ['proyectos_activos','Proyectos activos'],
      ['proyectos_completados','Proyectos completados'], ['tareas_por_hacer','Tareas por hacer'],
      ['tareas_en_progreso','Tareas en progreso'], ['tareas_en_revision','Tareas en revisión'],
      ['tareas_completadas','Tareas completadas'], ['tareas_creadas_periodo','Tareas creadas en el periodo',true]
    ], datos.pms);
    mostrarActividadReportes(datos.actividad_biblioteca);
    const tabla = buscar('tablaAsignacionesReportes'); tabla.replaceChildren();
    if (!datos.asignaciones_por_persona.length) {
      const fila = document.createElement('tr'); const td = document.createElement('td');
      td.colSpan = 6; td.textContent = 'No hay tareas asignadas todavía.'; fila.append(td); tabla.append(fila);
    }
    for (const a of datos.asignaciones_por_persona) {
      const fila = document.createElement('tr');
      for (const texto of [`${a.nombre} (#${a.id_usuario})`, a.por_hacer, a.en_progreso, a.en_revision, a.completadas, a.total_asignadas]) {
        const td = document.createElement('td'); td.textContent = String(texto); fila.append(td);
      }
      tabla.append(fila);
    }
    buscar('notaAsignacionesReportes').textContent = datos.asignaciones_limitadas
      ? `Reporte limitado a ${datos.max_personas_reporte} personas. Cada tarea asignada a varias personas se cuenta para cada una.`
      : 'Cada tarea asignada a varias personas se cuenta para cada una. Los totales reflejan las tareas actuales.';
    buscar('estadoReportes').textContent = `Datos actualizados. Periodo: ${datos.periodo.fecha_desde} al ${datos.periodo.fecha_hasta}.`;
  } catch (error) {
    if (usuarioActual?.id_usuario !== idUsuario) return;
    buscar('estadoReportes').textContent = 'No fue posible obtener el reporte.';
    aviso(error.message || 'No se pudieron cargar los reportes.', true);
  }
}
async function descargarReporteCsv(tipo) {
  let filtros;
  try { filtros = filtrosReportes(); }
  catch (error) { aviso(error.message, true); return; }
  try {
    const ruta = `/api/reportes/${tipo}.csv?${filtros}`;
    async function pedir() {
      return fetch(ruta, { headers: { Authorization: `Bearer ${tokenAcceso}` },
        credentials: 'same-origin', cache: 'no-store' });
    }
    let respuesta = await pedir();
    if (respuesta.status === 401) {
      await renovarSesion(); respuesta = await pedir();
    }
    if (!respuesta.ok) {
      const error = await respuesta.json().catch(() => ({}));
      throw new Error(error.detail || 'No se pudo exportar el reporte');
    }
    const blob = await respuesta.blob();
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a'); enlace.href = url;
    enlace.download = `atlas_${tipo}_${buscar('fechaDesdeReportes').value}_${buscar('fechaHastaReportes').value}.csv`;
    document.body.append(enlace); enlace.click(); enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (error) { aviso(error.message || 'No se pudo descargar CSV.', true); }
}
buscar('formFiltroReportes').addEventListener('submit', e => { e.preventDefault(); void cargarReportes(); });
buscar('recargarReportes').addEventListener('click', () => void cargarReportes());
buscar('exportarBiblioteca').addEventListener('click', () => void descargarReporteCsv('biblioteca'));
buscar('exportarPms').addEventListener('click', () => void descargarReporteCsv('pms'));

buscar('mostrarLogin').addEventListener('click', () => cambiarFormulario(false));
buscar('mostrarRegistro').addEventListener('click', () => cambiarFormulario(true));
buscar('formAcceso').addEventListener('submit', autenticar);
buscar('botonSalir').addEventListener('click', salir);
buscar('recargarUsuarios').addEventListener('click', cargarUsuarios);
buscar('recargarSolicitudes').addEventListener('click', cargarSolicitudes);
buscar('formSolicitarMembresia').addEventListener('submit', solicitarMembresia);
buscar('formRegistrarOperador').addEventListener('submit', registrarOperador);
buscar('formEditarRoles').addEventListener('submit', guardarRolesUsuario);
buscar('cancelarRoles').addEventListener('click', () => buscar('panelEditarRoles').classList.add('oculto'));
document.querySelectorAll('[data-pagina]').forEach(b => b.addEventListener('click', () => navegar(b.dataset.pagina)));
buscar('nuevoLibro').addEventListener('click', () => mostrarEditorLibro());
buscar('cancelarLibro').addEventListener('click', () => buscar('editorLibro').classList.add('oculto'));
buscar('formLibro').addEventListener('submit', guardarLibroCatalogo);
buscar('nuevoEjemplar').addEventListener('click', () => { buscar('formEjemplar').reset(); buscar('editorEjemplar').classList.remove('oculto'); });
buscar('cancelarEjemplar').addEventListener('click', () => buscar('editorEjemplar').classList.add('oculto'));
buscar('formEjemplar').addEventListener('submit', guardarEjemplarCatalogo);
buscar('formBuscarLibros').addEventListener('submit', e => { e.preventDefault(); paginaCatalogo = 1; void cargarLibros(); });
buscar('librosAnterior').addEventListener('click', () => { if (paginaCatalogo > 1) { paginaCatalogo--; void cargarLibros(); } });
buscar('librosSiguiente').addEventListener('click', () => { if (paginaCatalogo < totalPaginasCatalogo) { paginaCatalogo++; void cargarLibros(); } });
buscar('editarLibro').addEventListener('click', () => { if (libroSeleccionado) mostrarEditorLibro(libroSeleccionado); });
buscar('bajaLibro').addEventListener('click', darBajaLibro);
buscar('nuevoMiembro').addEventListener('click', () => void mostrarEditorMiembro());
buscar('cancelarMiembro').addEventListener('click', () => buscar('editorMiembro').classList.add('oculto'));
buscar('formMiembro').addEventListener('submit', guardarMiembro);
buscar('formBuscarMiembros').addEventListener('submit', e => { e.preventDefault(); paginaMiembros = 1; void cargarMiembros(); });
buscar('miembrosAnterior').addEventListener('click', () => { if (paginaMiembros > 1) { paginaMiembros--; void cargarMiembros(); } });
buscar('miembrosSiguiente').addEventListener('click', () => { if (paginaMiembros < totalPaginasMiembros) { paginaMiembros++; void cargarMiembros(); } });

// Préstamos y devoluciones. Las fechas se determinan en el servidor.
function fechaLegible(fecha) {
  if (!fecha) return '—';
  const parte = String(fecha).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parte);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : parte;
}

function estadoPrestamoLegible(p) {
  if (p.estado === 'RETURNED') return 'Devuelto';
  return p.vencido ? 'Vencido' : 'Activo';
}

async function cargarOpcionesPrestamos() {
  if (!puedeGestionarCatalogo()) return;
  const selectMiembro = buscar('prestamoMiembro');
  const selectEjemplar = buscar('prestamoEjemplar');
  const anteriorMiembro = selectMiembro.value;
  const anteriorEjemplar = selectEjemplar.value;
  selectMiembro.replaceChildren(new Option('Consultando lectores...', ''));
  selectEjemplar.replaceChildren(new Option('Consultando ejemplares...', ''));
  try {
    const datos = await solicitarAutorizado('/api/prestamos/opciones');
    selectMiembro.replaceChildren(new Option('Selecciona un lector', ''));
    for (const m of datos.miembros) selectMiembro.add(new Option(`${m.nombre} — ${m.matricula || 'Sin matrícula'}`, String(m.id_miembro)));
    selectEjemplar.replaceChildren(new Option('Selecciona un ejemplar', ''));
    for (const e of datos.ejemplares) selectEjemplar.add(new Option(`${e.titulo} — ${e.codigo_inventario}`, String(e.id_ejemplar)));
    if (datos.miembros.some(m => String(m.id_miembro) === anteriorMiembro)) selectMiembro.value = anteriorMiembro;
    if (datos.ejemplares.some(e => String(e.id_ejemplar) === anteriorEjemplar)) selectEjemplar.value = anteriorEjemplar;
    buscar('ayudaPrestamos').textContent = `${datos.miembros.length} lector(es) habilitado(s) · ${datos.ejemplares.length} ejemplar(es) disponible(s). Máximo 100 opciones por lista; los demás pueden consultarse desde la API.`;
  } catch (e) { aviso(e.message || 'Error al consultar opciones de préstamo', true); }
}

async function registrarPrestamo(evento) {
  evento.preventDefault();
  if (!puedeGestionarCatalogo()) return;
  const boton = buscar('guardarPrestamo'); boton.disabled = true;
  try {
    const id_miembro = Number(buscar('prestamoMiembro').value);
    const id_ejemplar = Number(buscar('prestamoEjemplar').value);
    if (!id_miembro || !id_ejemplar) throw new Error('Selecciona un lector y un ejemplar');
    const p = await solicitarAutorizado('/api/prestamos', { method: 'POST', body: JSON.stringify({ id_miembro, id_ejemplar }) });
    buscar('formNuevoPrestamo').reset();
    aviso(`Préstamo #${p.id_prestamo} registrado. Vence el ${fechaLegible(p.fecha_limite)}.`);
    await Promise.all([cargarPrestamos(), cargarOpcionesPrestamos(), cargarMisPrestamos()]);
  } catch (e) { aviso(e.message || 'No se pudo registrar el préstamo', true); }
  finally { boton.disabled = false; }
}

async function devolverPrestamo(prestamo) {
  if (!puedeGestionarCatalogo()) return;
  if (!confirm(`¿Registrar devolución del préstamo #${prestamo.id_prestamo}?`)) return;
  const observaciones = prompt('Observaciones (opcional, máximo 500 caracteres):', '');
  if (observaciones === null) return;
  try {
    await solicitarAutorizado(`/api/prestamos/${prestamo.id_prestamo}/devolucion`, {
      method: 'POST', body: JSON.stringify({ observaciones: observaciones.trim() || null })
    });
    aviso('Devolución registrada; ejemplar disponible nuevamente.');
    await Promise.all([cargarPrestamos(), cargarOpcionesPrestamos(), cargarMisPrestamos()]);
  } catch (e) { aviso(e.message || 'No fue posible registrar la devolución', true); }
}

async function cargarPrestamos() {
  if (!puedeGestionarCatalogo()) return;
  mensajeEnTabla('tablaPrestamos', 6, 'Consultando préstamos...');
  const params = new URLSearchParams({ pagina: String(paginaPrestamos), limite: '10' });
  const estado = buscar('filtroEstadoPrestamo').value;
  if (estado) params.set('estado', estado);
  try {
    const resultado = await solicitarAutorizado(`/api/prestamos?${params}`);
    totalPaginasPrestamos = Math.max(1, resultado.meta.paginas);
    buscar('paginaPrestamos').textContent = `Página ${paginaPrestamos} de ${totalPaginasPrestamos}`;
    buscar('resumenPrestamos').textContent = `${resultado.meta.total} préstamo(s) encontrado(s)`;
    buscar('prestamosAnterior').disabled = paginaPrestamos <= 1;
    buscar('prestamosSiguiente').disabled = paginaPrestamos >= totalPaginasPrestamos;
    buscar('tablaPrestamos').replaceChildren();
    if (!resultado.datos.length) return mensajeEnTabla('tablaPrestamos', 6, 'Todavía no hay préstamos para este filtro.');
    for (const p of resultado.datos) {
      const tr = document.createElement('tr');
      const nombre = p.miembro?.usuario?.nombre || `Miembro #${p.id_miembro}`;
      const titulo = p.ejemplar?.libro?.titulo || 'Libro';
      const codigo = p.ejemplar?.codigo_inventario || `#${p.id_ejemplar}`;
      [nombre, `${titulo} · ${codigo}`, fechaLegible(p.fecha_prestamo), fechaLegible(p.fecha_limite), estadoPrestamoLegible(p)]
        .forEach(t => tr.appendChild(celda(t)));
      const td = document.createElement('td');
      if (p.estado === 'ACTIVE') {
        const boton = document.createElement('button'); boton.type = 'button'; boton.className = 'btn secondary sm';
        boton.textContent = 'Registrar devolución';
        boton.addEventListener('click', () => void devolverPrestamo(p));
        td.appendChild(boton);
      } else td.textContent = 'Finalizado';
      tr.appendChild(td); buscar('tablaPrestamos').appendChild(tr);
    }
  } catch (e) { mensajeEnTabla('tablaPrestamos', 6, e.message || 'No fue posible consultar préstamos'); }
}

async function cargarMisPrestamos() {
  if (!usuarioActual) return;
  mensajeEnTabla('tablaMisPrestamos', 5, 'Consultando tus préstamos...');
  try {
    const resultado = await solicitarAutorizado('/api/prestamos/mios?limite=50');
    buscar('resumenMisPrestamos').textContent = `${resultado.meta.total} préstamo(s) en tu historial (se muestran hasta 50)`;
    buscar('tablaMisPrestamos').replaceChildren();
    if (!resultado.datos.length) return mensajeEnTabla('tablaMisPrestamos', 5, 'No hay préstamos en tu historial. Si aún no eres lector, solicita tu membresía en Lectores.');
    for (const p of resultado.datos) {
      const tr = document.createElement('tr');
      [p.ejemplar?.libro?.titulo || 'Libro', p.ejemplar?.codigo_inventario || `#${p.id_ejemplar}`,
        fechaLegible(p.fecha_prestamo), fechaLegible(p.fecha_limite), estadoPrestamoLegible(p)]
        .forEach(t => tr.appendChild(celda(t)));
      buscar('tablaMisPrestamos').appendChild(tr);
    }
  } catch (e) { mensajeEnTabla('tablaMisPrestamos', 5, e.message || 'No se pudo consultar tu historial'); }
}

buscar('formNuevoPrestamo').addEventListener('submit', registrarPrestamo);
buscar('recargarOpcionesPrestamos').addEventListener('click', cargarOpcionesPrestamos);
buscar('recargarPrestamos').addEventListener('click', cargarPrestamos);
buscar('recargarMisPrestamos').addEventListener('click', cargarMisPrestamos);
buscar('formFiltroPrestamos').addEventListener('submit', e => { e.preventDefault(); paginaPrestamos = 1; void cargarPrestamos(); });
buscar('prestamosAnterior').addEventListener('click', () => { if (paginaPrestamos > 1) { paginaPrestamos--; void cargarPrestamos(); } });
buscar('prestamosSiguiente').addEventListener('click', () => { if (paginaPrestamos < totalPaginasPrestamos) { paginaPrestamos++; void cargarPrestamos(); } });

void restaurarSesion();


function celda(texto) {
  const td = document.createElement('td');
  td.textContent = String(texto ?? '—');
  return td;
}
function mensajeEnTabla(tabla, columnas, mensaje) {
  const tr = document.createElement('tr');
  const td = celda(mensaje);
  td.colSpan = columnas;
  tr.appendChild(td);
  buscar(tabla).replaceChildren(tr);
}
async function cargarLibros() {
  mensajeEnTabla('tablaLibros', 5, 'Consultando catálogo...');
  try {
    const params = new URLSearchParams({ pagina: String(paginaCatalogo), limite: '10' });
    if (buscar('buscarLibros').value.trim()) params.set('buscar', buscar('buscarLibros').value.trim());
    const resultado = await solicitarAutorizado(`/api/libros?${params}`);
    totalPaginasCatalogo = Math.max(1, resultado.meta.paginas);
    buscar('resumenLibros').textContent = `${resultado.meta.total} libro(s) en el catálogo`;
    buscar('paginaLibros').textContent = `Página ${paginaCatalogo} de ${totalPaginasCatalogo}`;
    buscar('librosAnterior').disabled = paginaCatalogo <= 1;
    buscar('librosSiguiente').disabled = paginaCatalogo >= totalPaginasCatalogo;
    buscar('tablaLibros').replaceChildren();
    if (!resultado.datos.length) return mensajeEnTabla('tablaLibros', 5, 'No se encontraron libros.');
    for (const libro of resultado.datos) {
      const tr = document.createElement('tr');
      tr.className = `fila-libro${libroSeleccionado?.id_libro === libro.id_libro ? ' seleccionada' : ''}`;
      tr.dataset.libroId = String(libro.id_libro);
      tr.tabIndex = 0;
      tr.setAttribute('role', 'button');
      tr.setAttribute('aria-label', `Ver ejemplares de ${libro.titulo}`);
      [libro.titulo, libro.autor || '—', libro.categoria || '—', libro.isbn || '—', 'Ver ejemplares'].forEach(t => tr.appendChild(celda(t)));
      tr.addEventListener('click', () => void seleccionarLibro(libro.id_libro));
      tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void seleccionarLibro(libro.id_libro); } });
      buscar('tablaLibros').appendChild(tr);
    }
  } catch (e) {
    mensajeEnTabla('tablaLibros', 5, e.message || 'No fue posible cargar libros');
    aviso(e.message || 'Error en el catálogo', true);
  }
}
async function seleccionarLibro(id) {
  try {
    const [libro, ejemplares] = await Promise.all([
      solicitarAutorizado(`/api/libros/${id}`),
      solicitarAutorizado(`/api/libros/${id}/ejemplares`)
    ]);
    libroSeleccionado = libro;
    buscar('detalleLibro').classList.remove('oculto');
    buscar('tituloDetalleLibro').textContent = libro.titulo;
    buscar('detalleLibroInfo').textContent = `${libro.autor || 'Autor sin registrar'} · ${ejemplares.length} ejemplar(es)`;
    buscar('editorEjemplar').classList.add('oculto');
    buscar('tablaEjemplares').replaceChildren();
    if (!ejemplares.length) mensajeEnTabla('tablaEjemplares', 4, 'Este libro todavía no tiene ejemplares.');
    for (const ejemplar of ejemplares) {
      const tr = document.createElement('tr');
      tr.appendChild(celda(ejemplar.codigo_inventario));
      tr.appendChild(celda(ejemplar.ubicacion || 'Sin ubicación'));
      tr.appendChild(celda(estadosLegibles[ejemplar.estado] || ejemplar.estado));
      const acciones = document.createElement('td');
      if (puedeGestionarCatalogo() && ejemplar.estado !== 'ON_LOAN') {
        const grupo = document.createElement('div'); grupo.className = 'estatus-edicion';
        const select = document.createElement('select'); select.className = 'field';
        for (const estado of ['AVAILABLE', 'MAINTENANCE', 'RETIRED']) {
          const option = document.createElement('option'); option.value = estado; option.textContent = estadosLegibles[estado];
          select.appendChild(option);
        }
        select.value = ejemplar.estado;
        if (ejemplar.estado === 'RETIRED') select.disabled = true;
        const ubicacion = document.createElement('input'); ubicacion.className = 'field campo-ubicacion';
        ubicacion.setAttribute('aria-label', 'Ubicación del ejemplar'); ubicacion.maxLength = 100;
        ubicacion.value = ejemplar.ubicacion || '';
        const boton = document.createElement('button'); boton.type = 'button'; boton.className = 'btn sm secondary'; boton.textContent = 'Guardar';
        boton.disabled = ejemplar.estado === 'RETIRED';
        boton.addEventListener('click', async () => {
          boton.disabled = true;
          try {
            await solicitarAutorizado(`/api/ejemplares/${ejemplar.id_ejemplar}`, { method: 'PATCH', body: JSON.stringify({ estado: select.value, ubicacion: ubicacion.value }) });
            aviso('Ejemplar actualizado'); await seleccionarLibro(id);
          } catch (e) { aviso(e.message, true); boton.disabled = false; }
        });
        grupo.append(select, ubicacion, boton); acciones.appendChild(grupo);
      } else { acciones.textContent = 'Solo lectura'; }
      tr.appendChild(acciones); buscar('tablaEjemplares').appendChild(tr);
    }
    document.querySelectorAll('.fila-libro').forEach(tr => tr.classList.toggle('seleccionada', tr.dataset.libroId === String(libro.id_libro)));
  } catch (e) { aviso(e.message || 'Error al consultar ejemplares', true); }
}
function mostrarEditorLibro(libro = null) {
  if (!puedeGestionarCatalogo()) return aviso('Solo un administrador puede modificar el catálogo.', true);
  libroEnEdicion = libro;
  buscar('formLibro').reset();
  buscar('libroTitulo').value = libro?.titulo || '';
  buscar('libroAutor').value = libro?.autor || '';
  buscar('libroIsbn').value = libro?.isbn || '';
  buscar('libroCategoria').value = libro?.categoria || '';
  buscar('libroDescripcion').value = libro?.descripcion || '';
  buscar('tituloEditorLibro').textContent = libro ? 'Editar libro' : 'Nuevo libro';
  buscar('editorLibro').classList.remove('oculto');
  buscar('libroTitulo').focus();
}
async function guardarLibroCatalogo(evento) {
  evento.preventDefault();
  const boton = buscar('guardarLibro'); boton.disabled = true;
  const datos = { titulo: buscar('libroTitulo').value, autor: buscar('libroAutor').value,
    isbn: buscar('libroIsbn').value, categoria: buscar('libroCategoria').value,
    descripcion: buscar('libroDescripcion').value };
  try {
    const ruta = libroEnEdicion ? `/api/libros/${libroEnEdicion.id_libro}` : '/api/libros';
    const libro = await solicitarAutorizado(ruta, { method: libroEnEdicion ? 'PATCH' : 'POST', body: JSON.stringify(datos) });
    buscar('editorLibro').classList.add('oculto');
    aviso(libroEnEdicion ? 'Libro actualizado' : 'Libro registrado');
    paginaCatalogo = 1; await cargarLibros(); await seleccionarLibro(libro.id_libro);
  } catch (e) { aviso(e.message || 'No se pudo guardar el libro', true); }
  finally { boton.disabled = false; }
}
async function guardarEjemplarCatalogo(evento) {
  evento.preventDefault();
  if (!libroSeleccionado) return;
  const boton = buscar('guardarEjemplar'); boton.disabled = true;
  try {
    await solicitarAutorizado(`/api/libros/${libroSeleccionado.id_libro}/ejemplares`, { method: 'POST',
      body: JSON.stringify({ codigo_inventario: buscar('codigoEjemplar').value, ubicacion: buscar('ubicacionEjemplar').value, estado: buscar('estadoEjemplar').value }) });
    buscar('editorEjemplar').classList.add('oculto');
    aviso('Ejemplar registrado'); await seleccionarLibro(libroSeleccionado.id_libro);
  } catch (e) { aviso(e.message || 'No se pudo registrar el ejemplar', true); }
  finally { boton.disabled = false; }
}
async function darBajaLibro() {
  if (!libroSeleccionado || !puedeGestionarCatalogo()) return;
  if (!confirm(`¿Dar de baja el libro «${libroSeleccionado.titulo}»? Se conservará el historial.`)) return;
  try {
    await solicitarAutorizado(`/api/libros/${libroSeleccionado.id_libro}`, { method: 'DELETE' });
    libroSeleccionado = null;
    buscar('detalleLibro').classList.add('oculto');
    buscar('editorLibro').classList.add('oculto');
    aviso('Libro dado de baja sin borrar su historial'); await cargarLibros();
  } catch (e) { aviso(e.message || 'No se pudo dar de baja', true); }
}


function puedeGestionarMiembros() {
  return !!usuarioActual?.roles.some(rol => rol === 'ADMIN' || rol === 'SUPER_ADMIN');
}

async function cargarMiembros() {
  if (!usuarioActual) return;
  if (!puedeGestionarMiembros()) {
    await cargarMiSolicitud();
    return;
  }
  mensajeEnTabla('tablaMiembros', 6, 'Consultando lectores...');
  try {
    const params = new URLSearchParams({ pagina: String(paginaMiembros), limite: '10' });
    const filtro = buscar('buscarMiembros').value.trim();
    if (filtro) params.set('buscar', filtro);
    const resultado = await solicitarAutorizado(`/api/miembros?${params}`);
    totalPaginasMiembros = Math.max(1, resultado.meta.paginas);
    buscar('resumenMiembros').textContent = `${resultado.meta.total} lector(es) registrado(s)`;
    buscar('paginaMiembros').textContent = `Página ${paginaMiembros} de ${totalPaginasMiembros}`;
    buscar('miembrosAnterior').disabled = paginaMiembros <= 1;
    buscar('miembrosSiguiente').disabled = paginaMiembros >= totalPaginasMiembros;
    buscar('tablaMiembros').replaceChildren();
    if (!resultado.datos.length) return mensajeEnTabla('tablaMiembros', 6, 'No se encontraron lectores.');
    for (const miembro of resultado.datos) {
      const tr = document.createElement('tr');
      for (const valor of [miembro.usuario.nombre, miembro.usuario.correo,
        miembro.matricula || '—', miembro.telefono || '—', miembro.activo ? 'Habilitado' : 'Deshabilitado']) {
        tr.appendChild(celda(valor));
      }
      const td = document.createElement('td');
      const editar = document.createElement('button'); editar.type = 'button';
      editar.className = 'btn secondary sm'; editar.textContent = 'Editar';
      editar.addEventListener('click', () => void mostrarEditorMiembro(miembro));
      const estado = document.createElement('button'); estado.type = 'button';
      estado.className = `btn sm ${miembro.activo ? 'danger' : 'secondary'}`;
      estado.textContent = miembro.activo ? 'Deshabilitar' : 'Habilitar';
      estado.addEventListener('click', async () => {
        if (!confirm(`${miembro.activo ? 'Deshabilitar' : 'Habilitar'} a ${miembro.usuario.nombre}?`)) return;
        estado.disabled = true;
        try {
          await solicitarAutorizado(`/api/miembros/${miembro.id_miembro}/estado`, {
            method: 'PATCH', body: JSON.stringify({ activo: !miembro.activo })
          });
          aviso('Estado del lector actualizado'); await cargarMiembros();
        } catch (e) { aviso(e.message, true); estado.disabled = false; }
      });
      const botones = document.createElement('div'); botones.className = 'acciones-catalogo';
      botones.append(editar, estado); td.appendChild(botones); tr.appendChild(td);
      buscar('tablaMiembros').appendChild(tr);
    }
  } catch (e) {
    mensajeEnTabla('tablaMiembros', 6, e.message || 'No se pudieron consultar los lectores');
    aviso(e.message || 'Error al cargar lectores', true);
  }
}

async function mostrarEditorMiembro(miembro = null) {
  if (!puedeGestionarMiembros()) return aviso('Solo un administrador puede gestionar lectores', true);
  miembroEnEdicion = miembro;
  buscar('formMiembro').reset();
  buscar('tituloEditorMiembro').textContent = miembro ? 'Editar lector' : 'Registrar lector';
  buscar('campoUsuarioMiembro').classList.toggle('oculto', !!miembro);
  buscar('usuarioMiembro').required = !miembro;
  buscar('matriculaMiembro').value = miembro?.matricula || '';
  buscar('telefonoMiembro').value = miembro?.telefono || '';
  buscar('editorMiembro').classList.remove('oculto');
  if (!miembro) {
    const select = buscar('usuarioMiembro');
    select.replaceChildren(new Option('Cargando cuentas disponibles...', ''));
    try {
      const resultado = await solicitarAutorizado('/api/miembros/usuarios-disponibles');
      select.replaceChildren(new Option('Selecciona una cuenta', ''));
      for (const usuario of resultado.datos) select.add(new Option(`${usuario.nombre} (${usuario.correo})`, String(usuario.id_usuario)));
      if (!resultado.datos.length) select.replaceChildren(new Option('No hay cuentas disponibles; crea una primero', ''));
    } catch (e) { aviso(e.message, true); }
  }
}

async function guardarMiembro(evento) {
  evento.preventDefault();
  const boton = buscar('guardarMiembro'); boton.disabled = true;
  const datos = {
    matricula: buscar('matriculaMiembro').value.trim() || null,
    telefono: buscar('telefonoMiembro').value.trim() || null
  };
  try {
    if (!miembroEnEdicion) {
      const usuario = Number(buscar('usuarioMiembro').value);
      if (!usuario) throw new Error('Selecciona una cuenta de usuario existente');
      datos.id_usuario = usuario;
    }
    await solicitarAutorizado(miembroEnEdicion ? `/api/miembros/${miembroEnEdicion.id_miembro}` : '/api/miembros', {
      method: miembroEnEdicion ? 'PATCH' : 'POST', body: JSON.stringify(datos)
    });
    buscar('editorMiembro').classList.add('oculto');
    aviso(miembroEnEdicion ? 'Lector actualizado' : 'Lector registrado');
    paginaMiembros = 1;
    await cargarMiembros();
  } catch (e) { aviso(e.message || 'No fue posible guardar el lector', true); }
  finally { boton.disabled = false; }
}

// Proyectos PMS. La autorización real se valida en la API.
const estadosProyectoLegibles = { PLANNING: 'Planeación', ACTIVE: 'Activo', COMPLETED: 'Completado' };
const puedeCrearProyecto = () => !!usuarioActual?.roles.some(r => ['SUPER_ADMIN','ADMIN','MANAGER'].includes(r));

// Cargar el personal desde la base en cada apertura del proyecto y cuando cambien roles.
// No se guardan correos en el HTML ni se asume que OPERATOR pueda editar proyectos.
async function cargarOpcionesIntegrantesProyecto() {
  const select = buscar('correoMiembroProyecto');
  const proyecto = proyectoSeleccionado;
  if (!proyecto?.puede_editar || buscar('detalleProyecto').classList.contains('oculto')) return;
  const anterior = select.value;
  select.replaceChildren(new Option('Consultando personal autorizado...', ''));
  select.disabled = true;
  try {
    const { datos } = await solicitarAutorizado(`/api/proyectos/${proyecto.id_proyecto}/usuarios-disponibles`);
    // Ignorar respuestas de una consulta previa si se cambió de proyecto.
    if (proyectoSeleccionado?.id_proyecto !== proyecto.id_proyecto ||
        buscar('detalleProyecto').classList.contains('oculto')) return;
    select.replaceChildren(new Option(datos.length ? 'Selecciona una persona...' : 'No hay personas disponibles', ''));
    for (const usuario of datos) {
      const rol = usuario.roles.map(nombreRol).join(', ');
      select.add(new Option(`${usuario.nombre} · ${rol} (${usuario.correo})`, usuario.correo));
    }
    if (datos.some(usuario => usuario.correo === anterior)) select.value = anterior;
    select.disabled = datos.length === 0;
    buscar('agregarMiembroProyecto').disabled = datos.length === 0;
    ultimaCargaOpcionesProyecto = Date.now();
  } catch (error) {
    if (proyectoSeleccionado?.id_proyecto !== proyecto.id_proyecto) return;
    select.replaceChildren(new Option('No se pudo cargar el personal', ''));
    buscar('agregarMiembroProyecto').disabled = true;
    aviso(error.message || 'No fue posible actualizar el personal', true);
  }
}

async function cargarProyectos() {
  mensajeEnTabla('tablaProyectos', 5, 'Consultando proyectos...');
  const params = new URLSearchParams({ pagina: String(paginaProyectos), limite: '10' });
  const filtro = buscar('buscarProyectos').value.trim();
  if (filtro) params.set('buscar', filtro);
  if (buscar('estadoFiltroProyecto').value) params.set('estado', buscar('estadoFiltroProyecto').value);
  try {
    const resultado = await solicitarAutorizado(`/api/proyectos?${params}`);
    totalPaginasProyectos = Math.max(1, resultado.meta.paginas);
    buscar('resumenProyectos').textContent = `${resultado.meta.total} proyecto(s)`;
    buscar('paginaProyectos').textContent = `Página ${paginaProyectos} de ${totalPaginasProyectos}`;
    buscar('proyectosAnterior').disabled = paginaProyectos <= 1;
    buscar('proyectosSiguiente').disabled = paginaProyectos >= totalPaginasProyectos;
    buscar('tablaProyectos').replaceChildren();
    if (!resultado.datos.length) return mensajeEnTabla('tablaProyectos', 5, 'No hay proyectos visibles para esta cuenta.');
    for (const proyecto of resultado.datos) {
      const tr = document.createElement('tr');
      const nombre = document.createElement('td'); nombre.className = 'book-title'; nombre.textContent = proyecto.nombre;
      tr.appendChild(nombre);
      tr.appendChild(celda(proyecto.responsable?.nombre || '—'));
      tr.appendChild(celda(estadosProyectoLegibles[proyecto.estado] || proyecto.estado));
      tr.appendChild(celda(`${proyecto.fecha_inicio || '—'} → ${proyecto.fecha_fin || '—'}`));
      const acciones = document.createElement('td');
      const boton = document.createElement('button'); boton.type = 'button'; boton.className = 'btn secondary sm'; boton.textContent = 'Ver detalle';
      boton.addEventListener('click', () => void verProyecto(proyecto.id_proyecto));
      acciones.appendChild(boton); tr.appendChild(acciones); buscar('tablaProyectos').appendChild(tr);
    }
  } catch (error) { mensajeEnTabla('tablaProyectos', 5, error.message); aviso(error.message, true); }
}

function editorProyecto(proyecto = null) {
  if (!puedeCrearProyecto()) return aviso('No tienes permisos para gestionar proyectos.', true);
  proyectoEnEdicion = proyecto;
  buscar('formProyecto').reset();
  buscar('nombreProyecto').value = proyecto?.nombre || '';
  buscar('descripcionProyecto').value = proyecto?.descripcion || '';
  buscar('inicioProyecto').value = proyecto?.fecha_inicio || '';
  buscar('finProyecto').value = proyecto?.fecha_fin || '';
  buscar('estadoProyecto').value = proyecto?.estado || 'PLANNING';
  buscar('tituloEditorProyecto').textContent = proyecto ? 'Editar proyecto' : 'Nuevo proyecto';
  buscar('editorProyecto').classList.remove('oculto');
  buscar('editorProyecto').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function guardarProyecto(evento) {
  evento.preventDefault();
  const boton = buscar('guardarProyecto'); boton.disabled = true;
  const inicio = buscar('inicioProyecto').value || null;
  const fin = buscar('finProyecto').value || null;
  if (inicio && fin && fin < inicio) { aviso('La fecha final debe ser posterior al inicio.', true); boton.disabled = false; return; }
  const datos = { nombre: buscar('nombreProyecto').value.trim(),
    descripcion: buscar('descripcionProyecto').value.trim() || null,
    fecha_inicio: inicio, fecha_fin: fin, estado: buscar('estadoProyecto').value };
  try {
    const id = proyectoEnEdicion?.id_proyecto;
    const proyecto = await solicitarAutorizado(id ? `/api/proyectos/${id}` : '/api/proyectos', {
      method: id ? 'PATCH' : 'POST', body: JSON.stringify(datos)
    });
    buscar('editorProyecto').classList.add('oculto');
    proyectoEnEdicion = null;
    aviso(id ? 'Proyecto actualizado' : 'Proyecto creado correctamente');
    await cargarProyectos(); await verProyecto(proyecto.id_proyecto);
  } catch (error) { aviso(error.message, true); }
  finally { boton.disabled = false; }
}

async function verProyecto(id) {
  try {
    const proyecto = await solicitarAutorizado(`/api/proyectos/${id}`);
    proyecto.puede_editar = proyecto.puede_editar === true && puedeCrearProyecto();
    proyectoSeleccionado = proyecto;
    buscar('detalleProyecto').classList.remove('oculto');
    buscar('nombreDetalleProyecto').textContent = proyecto.nombre;
    buscar('resumenDetalleProyecto').textContent = `${estadosProyectoLegibles[proyecto.estado]} · Responsable: ${proyecto.responsable?.nombre || '—'}`;
    buscar('descripcionDetalleProyecto').textContent = proyecto.descripcion || 'Sin descripción.';
    for (const control of ['editarProyecto','bajaProyecto','formMiembroProyecto','ayudaMiembrosProyecto','actualizarOpcionesProyecto']) {
      buscar(control).classList.toggle('oculto', !proyecto.puede_editar);
    }
    buscar('accionMiembrosProyecto').classList.toggle('oculto', !proyecto.puede_editar);
    buscar('tablaMiembrosProyecto').replaceChildren();
    for (const miembro of proyecto.miembros) {
      const tr = document.createElement('tr');
      tr.appendChild(celda(miembro.nombre)); tr.appendChild(celda(miembro.correo));
      tr.appendChild(celda(miembro.responsable ? 'Responsable' : 'Integrante'));
      const accion = document.createElement('td');
      if (proyecto.puede_editar && !miembro.responsable) {
        const boton = document.createElement('button'); boton.type = 'button'; boton.className = 'btn danger sm'; boton.textContent = 'Retirar';
        boton.addEventListener('click', () => void retirarMiembroProyecto(miembro));
        accion.appendChild(boton);
      } else accion.textContent = '—';
      accion.classList.toggle('oculto', !proyecto.puede_editar);
      tr.appendChild(accion); buscar('tablaMiembrosProyecto').appendChild(tr);
    }
    buscar('detalleProyecto').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (proyecto.puede_editar) await cargarOpcionesIntegrantesProyecto();
    if (proyectoSeleccionado === proyecto) await cargarAdjuntos('proyecto', id);
  } catch (error) { aviso(error.message, true); }
}

async function agregarMiembroProyecto(evento) {
  evento.preventDefault();
  if (!proyectoSeleccionado?.puede_editar) return;
  const boton = buscar('agregarMiembroProyecto'); boton.disabled = true;
  try {
    await solicitarAutorizado(`/api/proyectos/${proyectoSeleccionado.id_proyecto}/miembros`, {
      method: 'POST', body: JSON.stringify({ correo: buscar('correoMiembroProyecto').value.trim() })
    });
    buscar('formMiembroProyecto').reset();
    aviso('Integrante agregado al proyecto');
    await verProyecto(proyectoSeleccionado.id_proyecto);
  } catch (error) { aviso(error.message, true); }
  finally { boton.disabled = false; }
}

async function retirarMiembroProyecto(miembro) {
  if (!proyectoSeleccionado?.puede_editar) return;
  if (!confirm(`¿Retirar a ${miembro.nombre} del proyecto?`)) return;
  try {
    await solicitarAutorizado(`/api/proyectos/${proyectoSeleccionado.id_proyecto}/miembros/${miembro.id_usuario}`, { method: 'DELETE' });
    aviso('Integrante retirado'); await verProyecto(proyectoSeleccionado.id_proyecto);
  } catch (error) { aviso(error.message, true); }
}

async function bajaProyecto() {
  if (!proyectoSeleccionado?.puede_editar) return;
  if (!confirm(`¿Dar de baja el proyecto «${proyectoSeleccionado.nombre}»? Se conservará su historial.`)) return;
  try {
    await solicitarAutorizado(`/api/proyectos/${proyectoSeleccionado.id_proyecto}`, { method: 'DELETE' });
    proyectoSeleccionado = null; buscar('detalleProyecto').classList.add('oculto');
    aviso('Proyecto dado de baja'); await cargarProyectos();
  } catch (error) { aviso(error.message, true); }
}

buscar('nuevoProyecto').addEventListener('click', () => editorProyecto());
buscar('cancelarProyecto').addEventListener('click', () => buscar('editorProyecto').classList.add('oculto'));
buscar('formProyecto').addEventListener('submit', evento => void guardarProyecto(evento));
buscar('formFiltroProyectos').addEventListener('submit', evento => { evento.preventDefault(); paginaProyectos = 1; proyectoSeleccionado = null; buscar('detalleProyecto').classList.add('oculto'); void cargarProyectos(); });
buscar('proyectosAnterior').addEventListener('click', () => { if (paginaProyectos > 1) { paginaProyectos--; void cargarProyectos(); } });
buscar('proyectosSiguiente').addEventListener('click', () => { if (paginaProyectos < totalPaginasProyectos) { paginaProyectos++; void cargarProyectos(); } });
buscar('editarProyecto').addEventListener('click', () => { if (proyectoSeleccionado?.puede_editar) editorProyecto(proyectoSeleccionado); });
buscar('bajaProyecto').addEventListener('click', () => void bajaProyecto());
buscar('cerrarDetalleProyecto').addEventListener('click', () => { proyectoSeleccionado = null; buscar('detalleProyecto').classList.add('oculto'); });
buscar('formMiembroProyecto').addEventListener('submit', evento => void agregarMiembroProyecto(evento));
buscar('actualizarOpcionesProyecto').addEventListener('click', () => void cargarOpcionesIntegrantesProyecto());
buscar('correoMiembroProyecto').addEventListener('focus', () => {
  // Evitar que una petición interrumpa un desplegable que acaba de cargarse.
  if (Date.now() - ultimaCargaOpcionesProyecto > 30000) void cargarOpcionesIntegrantesProyecto();
});
window.addEventListener('focus', () => {
  if (proyectoSeleccionado?.puede_editar && !buscar('detalleProyecto').classList.contains('oculto')) {
    void cargarOpcionesIntegrantesProyecto();
  }
});

// Tareas y asignaciones PMS.
function mensajeTareas(id, columnas, texto) {
  mensajeEnTabla(id, columnas, texto);
}

async function cargarProyectosParaTareas() {
  const proyectos = [];
  // Paginación para no perder proyectos si existen más de 50.
  for (let pagina = 1; pagina <= 30; pagina++) {
    const resultado = await solicitarAutorizado(`/api/proyectos?limite=50&pagina=${pagina}`);
    proyectos.push(...resultado.datos);
    if (pagina >= resultado.meta.paginas) break;
  }
  listaProyectosTareas = proyectos;
  const filtro = buscar('proyectoFiltroTarea');
  const editor = buscar('proyectoNuevaTarea');
  const anteriorFiltro = filtro.value;
  const anteriorEditor = editor.value;
  filtro.replaceChildren(new Option('Todos los proyectos', ''));
  editor.replaceChildren(new Option('Selecciona un proyecto...', ''));
  for (const p of proyectos) {
    filtro.add(new Option(p.nombre, String(p.id_proyecto)));
    if (puedeCrearTarea() && p.estado !== 'COMPLETED' &&
       (usuarioActual.roles.some(r => ['SUPER_ADMIN', 'ADMIN'].includes(r)) || p.id_responsable === usuarioActual.id_usuario)) {
      editor.add(new Option(p.nombre, String(p.id_proyecto)));
    }
  }
  if (proyectos.some(p => String(p.id_proyecto) === anteriorFiltro)) filtro.value = anteriorFiltro;
  if ([...editor.options].some(o => o.value === anteriorEditor)) editor.value = anteriorEditor;
}

async function prepararTareas(proyectoInicial = null) {
  try {
    await cargarProyectosParaTareas();
    if (proyectoInicial && listaProyectosTareas.some(p => p.id_proyecto === proyectoInicial)) {
      buscar('proyectoFiltroTarea').value = String(proyectoInicial);
      buscar('soloMisTareas').checked = false;
    }
    paginaTareas = 1;
    await cargarTareas();
  } catch (e) { aviso(e.message, true); mensajeTareas('tablaTareas', 6, 'No fue posible consultar las tareas.'); }
}

async function cargarTareas() {
  mensajeTareas('tablaTareas', 6, 'Consultando tareas...');
  const params = new URLSearchParams({ pagina: String(paginaTareas), limite: '10' });
  const proyecto = buscar('proyectoFiltroTarea').value;
  const estado = buscar('estadoFiltroTarea').value;
  const busqueda = buscar('buscarTareas').value.trim();
  if (proyecto) params.set('id_proyecto', proyecto);
  if (estado) params.set('estado', estado);
  if (busqueda) params.set('buscar', busqueda);
  const soloMias = buscar('soloMisTareas').checked;
  buscar('tituloListaTareas').textContent = soloMias ? 'Mis tareas asignadas' : 'Tareas disponibles';
  try {
    const resultado = await solicitarAutorizado(`/api/tareas${soloMias ? '/mis' : ''}?${params}`);
    totalPaginasTareas = Math.max(1, resultado.meta.paginas);
    buscar('resumenTareas').textContent = `${resultado.meta.total} tarea(s)`;
    buscar('paginaTareas').textContent = `Página ${paginaTareas} de ${totalPaginasTareas}`;
    buscar('tareasAnterior').disabled = paginaTareas <= 1;
    buscar('tareasSiguiente').disabled = paginaTareas >= totalPaginasTareas;
    buscar('tablaTareas').replaceChildren();
    if (!resultado.datos.length) return mensajeTareas('tablaTareas', 6, 'No hay tareas en esta búsqueda.');
    for (const tarea of resultado.datos) {
      const fila = document.createElement('tr');
      const titulo = celda(tarea.titulo); titulo.className = 'book-title'; fila.appendChild(titulo);
      fila.appendChild(celda(tarea.proyecto?.nombre || '—'));
      fila.appendChild(celda(estadosTareaLegibles[tarea.estado] || tarea.estado));
      fila.appendChild(celda(prioridadesTareaLegibles[tarea.prioridad] || tarea.prioridad));
      fila.appendChild(celda(tarea.fecha_limite || '—'));
      const acciones = document.createElement('td');
      const boton = document.createElement('button'); boton.type = 'button'; boton.className = 'btn secondary sm'; boton.textContent = 'Ver detalle';
      boton.addEventListener('click', () => void verTarea(tarea.id_tarea));
      acciones.appendChild(boton); fila.appendChild(acciones);
      buscar('tablaTareas').appendChild(fila);
    }
  } catch (e) { mensajeTareas('tablaTareas', 6, e.message); aviso(e.message, true); }
}

function abrirEditorTarea(tarea = null) {
  if (!puedeCrearTarea()) return aviso('No tienes permiso para gestionar tareas.', true);
  tareaEnEdicion = tarea;
  buscar('formTarea').reset();
  buscar('grupoProyectoNuevaTarea').classList.toggle('oculto', !!tarea);
  buscar('proyectoNuevaTarea').required = !tarea;
  if (tarea) buscar('proyectoNuevaTarea').value = String(tarea.id_proyecto);
  else if (buscar('proyectoFiltroTarea').value) buscar('proyectoNuevaTarea').value = buscar('proyectoFiltroTarea').value;
  buscar('tituloTarea').value = tarea?.titulo || '';
  buscar('descripcionTarea').value = tarea?.descripcion || '';
  buscar('prioridadTarea').value = tarea?.prioridad || 'MEDIUM';
  buscar('fechaLimiteTarea').value = tarea?.fecha_limite || '';
  buscar('tituloEditorTarea').textContent = tarea ? 'Editar tarea' : 'Nueva tarea';
  buscar('editorTarea').classList.remove('oculto');
  buscar('editorTarea').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function guardarTarea(evento) {
  evento.preventDefault();
  const boton = buscar('guardarTarea'); boton.disabled = true;
  const id = tareaEnEdicion?.id_tarea;
  const datos = {
    titulo: buscar('tituloTarea').value.trim(),
    descripcion: buscar('descripcionTarea').value.trim() || null,
    prioridad: buscar('prioridadTarea').value,
    fecha_limite: buscar('fechaLimiteTarea').value || null
  };
  if (!id) {
    datos.id_proyecto = Number(buscar('proyectoNuevaTarea').value);
    datos.asignados = [];
  }
  try {
    const tarea = await solicitarAutorizado(id ? `/api/tareas/${id}` : '/api/tareas', {
      method: id ? 'PATCH' : 'POST', body: JSON.stringify(datos)
    });
    buscar('editorTarea').classList.add('oculto'); tareaEnEdicion = null;
    buscar('soloMisTareas').checked = false;
    buscar('estadoFiltroTarea').value = '';
    buscar('proyectoFiltroTarea').value = String(tarea.id_proyecto);
    paginaTareas = 1;
    aviso(id ? 'Tarea actualizada' : 'Tarea creada. Ahora puedes asignar integrantes.');
    await cargarTareas();
    await verTarea(tarea.id_tarea);
  } catch (e) { aviso(e.message, true); }
  finally { boton.disabled = false; }
}

async function cargarHistorialTarea(id) {
  mensajeTareas('tablaHistorialTarea', 4, 'Consultando historial...');
  try {
    const resultado = await solicitarAutorizado(`/api/tareas/${id}/historial`);
    if (tareaSeleccionada?.id_tarea !== id) return;
    buscar('tablaHistorialTarea').replaceChildren();
    if (!resultado.datos.length) return mensajeTareas('tablaHistorialTarea', 4, 'Todavía no hay cambios de estado.');
    for (const evento of resultado.datos) {
      const tr = document.createElement('tr');
      const fecha = new Date(evento.fecha_cambio);
      tr.appendChild(celda(Number.isNaN(fecha.getTime()) ? '—' : fecha.toLocaleString('es-MX')));
      tr.appendChild(celda(evento.usuario));
      tr.appendChild(celda(estadosTareaLegibles[evento.estado_anterior] || 'Creación'));
      tr.appendChild(celda(estadosTareaLegibles[evento.estado_nuevo] || evento.estado_nuevo));
      buscar('tablaHistorialTarea').appendChild(tr);
    }
  } catch (e) { mensajeTareas('tablaHistorialTarea', 4, e.message); }
}

async function cargarSeguimientosTarea(id, pagina = 1) {
  const lista = buscar('listaSeguimientosTarea');
  lista.replaceChildren();
  const cargando = document.createElement('p'); cargando.className = 'muted';
  cargando.textContent = 'Consultando seguimientos...'; lista.appendChild(cargando);
  try {
    const resultado = await solicitarAutorizado(`/api/tareas/${id}/seguimientos?pagina=${pagina}&limite=20`);
    if (tareaSeleccionada?.id_tarea !== id) return;
    paginaSeguimientosTarea = resultado.meta.pagina;
    totalPaginasSeguimientosTarea = Math.max(1, resultado.meta.paginas);
    buscar('contadorSeguimientosTarea').textContent = `${resultado.meta.total} seguimiento(s)`;
    buscar('paginaSeguimientosTarea').textContent = `Página ${paginaSeguimientosTarea} de ${totalPaginasSeguimientosTarea}`;
    buscar('seguimientosAnterior').disabled = paginaSeguimientosTarea <= 1;
    buscar('seguimientosSiguiente').disabled = paginaSeguimientosTarea >= totalPaginasSeguimientosTarea;
    buscar('paginadorSeguimientosTarea').classList.toggle('oculto', resultado.meta.total <= 20);
    lista.replaceChildren();
    if (!resultado.datos.length) {
      const vacio = document.createElement('p'); vacio.className = 'muted';
      vacio.textContent = 'Todavía no hay seguimientos para esta tarea.';
      lista.appendChild(vacio);
      return;
    }
    for (const item of resultado.datos) {
      const articulo = document.createElement('article'); articulo.className = 'seguimiento-item';
      const cabecera = document.createElement('div'); cabecera.className = 'seguimiento-meta';
      const autor = document.createElement('strong'); autor.textContent = item.autor?.nombre || 'Usuario';
      const fecha = document.createElement('time'); const instante = new Date(item.fecha_registro);
      fecha.textContent = Number.isNaN(instante.getTime()) ? '—' : instante.toLocaleString('es-MX');
      cabecera.append(autor, fecha);
      const texto = document.createElement('p'); texto.textContent = item.comentario;
      articulo.append(cabecera, texto); lista.appendChild(articulo);
    }
  } catch (e) {
    lista.replaceChildren(); const error = document.createElement('p');
    error.className = 'muted'; error.textContent = e.message || 'Error al cargar seguimientos';
    lista.appendChild(error);
  }
}

async function publicarSeguimientoTarea(evento) {
  evento.preventDefault();
  if (!tareaSeleccionada?.puede_cambiar_estado) return;
  const id = tareaSeleccionada.id_tarea;
  const comentario = buscar('comentarioSeguimientoTarea').value.trim();
  if (!comentario || comentario.length > 2000) return aviso('Escribe un seguimiento de 1 a 2000 caracteres.', true);
  const boton = buscar('enviarSeguimientoTarea'); boton.disabled = true;
  try {
    await solicitarAutorizado(`/api/tareas/${id}/seguimientos`, { method: 'POST', body: JSON.stringify({ comentario }) });
    buscar('comentarioSeguimientoTarea').value = '';
    paginaSeguimientosTarea = 1;
    await cargarSeguimientosTarea(id);
    aviso('Seguimiento publicado correctamente');
  } catch (e) { aviso(e.message || 'No se pudo publicar', true); }
  finally { boton.disabled = false; }
}

async function cargarAsignablesTarea(id) {
  const select = buscar('personaAsignableTarea');
  select.replaceChildren(new Option('Consultando integrantes...', ''));
  select.disabled = true;
  try {
    const resultado = await solicitarAutorizado(`/api/tareas/${id}/usuarios-disponibles`);
    if (tareaSeleccionada?.id_tarea !== id) return;
    select.replaceChildren(new Option(resultado.datos.length ? 'Selecciona un integrante...' : 'No hay integrantes elegibles', ''));
    for (const u of resultado.datos) select.add(new Option(`${u.nombre} (${u.correo})`, String(u.id_usuario)));
    select.disabled = !resultado.datos.length;
    buscar('botonAsignarTarea').disabled = !resultado.datos.length;
  } catch (e) { select.replaceChildren(new Option('No fue posible consultar integrantes', '')); aviso(e.message, true); }
}

async function verTarea(id) {
  try {
    const t = await solicitarAutorizado(`/api/tareas/${id}`);
    t.puede_editar = t.puede_editar === true && puedeCrearTarea();
    tareaSeleccionada = t;
    buscar('detalleTarea').classList.remove('oculto');
    buscar('nombreDetalleTarea').textContent = t.titulo;
    buscar('resumenDetalleTarea').textContent = `${t.proyecto?.nombre || 'Proyecto'} · ${estadosTareaLegibles[t.estado]} · ${prioridadesTareaLegibles[t.prioridad]} · Límite: ${t.fecha_limite || 'Sin fecha'}`;
    buscar('descripcionDetalleTarea').textContent = t.descripcion || 'Sin descripción.';
    buscar('editarTarea').classList.toggle('oculto', !t.puede_editar);
    buscar('bajaTarea').classList.toggle('oculto', !t.puede_editar);
    buscar('panelCambiarEstadoTarea').classList.toggle('oculto', !t.puede_cambiar_estado);
    buscar('estadoNuevoTarea').value = t.estado;
    buscar('formSeguimientoTarea').classList.toggle('oculto', !t.puede_cambiar_estado || t.estado_proyecto === 'COMPLETED');
    buscar('formAsignarTarea').classList.toggle('oculto', !t.puede_editar);
    buscar('ayudaAsignacionTarea').classList.toggle('oculto', !t.puede_editar);
    buscar('accionAsignadosTarea').classList.toggle('oculto', !t.puede_editar);
    buscar('tablaAsignadosTarea').replaceChildren();
    if (!t.asignados.length) mensajeTareas('tablaAsignadosTarea', 3, 'Todavía no hay integrantes asignados.');
    for (const persona of t.asignados) {
      const fila = document.createElement('tr');
      fila.appendChild(celda(persona.nombre)); fila.appendChild(celda(persona.correo));
      const accion = document.createElement('td');
      if (t.puede_editar) {
        const boton = document.createElement('button'); boton.type = 'button'; boton.className = 'btn danger sm'; boton.textContent = 'Retirar';
        boton.addEventListener('click', () => void retirarAsignadoTarea(persona)); accion.appendChild(boton);
      } else accion.textContent = '—';
      accion.classList.toggle('oculto', !t.puede_editar);
      fila.appendChild(accion); buscar('tablaAsignadosTarea').appendChild(fila);
    }
    if (t.puede_editar) await cargarAsignablesTarea(id);
    await cargarHistorialTarea(id);
    paginaSeguimientosTarea = 1;
    await cargarSeguimientosTarea(id);
    if (tareaSeleccionada === t) await cargarAdjuntos('tarea', id);
    buscar('detalleTarea').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { aviso(e.message, true); }
}

async function asignarPersonaTarea(evento) {
  evento.preventDefault();
  if (!tareaSeleccionada?.puede_editar) return;
  const id = tareaSeleccionada.id_tarea;
  const usuario = Number(buscar('personaAsignableTarea').value);
  if (!usuario) return aviso('Selecciona una persona.', true);
  try {
    await solicitarAutorizado(`/api/tareas/${id}/asignaciones`, { method: 'POST', body: JSON.stringify({ id_usuario: usuario }) });
    aviso('Persona asignada a la tarea'); await verTarea(id);
  } catch (e) { aviso(e.message, true); }
}

async function retirarAsignadoTarea(persona) {
  if (!tareaSeleccionada?.puede_editar) return;
  if (!confirm(`¿Retirar a ${persona.nombre} de esta tarea?`)) return;
  const id = tareaSeleccionada.id_tarea;
  try {
    await solicitarAutorizado(`/api/tareas/${id}/asignaciones/${persona.id_usuario}`, { method: 'DELETE' });
    aviso('Asignación retirada'); await verTarea(id);
  } catch (e) { aviso(e.message, true); }
}

async function cambiarEstadoTarea() {
  if (!tareaSeleccionada?.puede_cambiar_estado) return;
  const id = tareaSeleccionada.id_tarea;
  const estado = buscar('estadoNuevoTarea').value;
  if (estado === tareaSeleccionada.estado) return aviso('Selecciona un estado diferente.', true);
  const boton = buscar('guardarEstadoTarea'); boton.disabled = true;
  try {
    await solicitarAutorizado(`/api/tareas/${id}/estado`, { method: 'PATCH', body: JSON.stringify({ estado }) });
    aviso('Estado de tarea actualizado'); await cargarTareas(); await verTarea(id);
  } catch (e) { aviso(e.message, true); }
  finally { boton.disabled = false; }
}

async function eliminarTarea() {
  if (!tareaSeleccionada?.puede_editar) return;
  if (!confirm(`¿Dar de baja la tarea «${tareaSeleccionada.titulo}»? Se conservará su historial.`)) return;
  try {
    await solicitarAutorizado(`/api/tareas/${tareaSeleccionada.id_tarea}`, { method: 'DELETE' });
    tareaSeleccionada = null; buscar('detalleTarea').classList.add('oculto');
    aviso('Tarea dada de baja'); await cargarTareas();
  } catch (e) { aviso(e.message, true); }
}

buscar('nuevaTarea').addEventListener('click', () => abrirEditorTarea());
buscar('cancelarTarea').addEventListener('click', () => buscar('editorTarea').classList.add('oculto'));
buscar('formTarea').addEventListener('submit', evento => void guardarTarea(evento));
buscar('formFiltroTareas').addEventListener('submit', evento => {
  evento.preventDefault(); paginaTareas = 1; tareaSeleccionada = null;
  buscar('detalleTarea').classList.add('oculto'); void cargarTareas();
});
buscar('tareasAnterior').addEventListener('click', () => { if (paginaTareas > 1) { paginaTareas--; void cargarTareas(); } });
buscar('tareasSiguiente').addEventListener('click', () => { if (paginaTareas < totalPaginasTareas) { paginaTareas++; void cargarTareas(); } });
buscar('editarTarea').addEventListener('click', () => { if (tareaSeleccionada?.puede_editar) abrirEditorTarea(tareaSeleccionada); });
buscar('bajaTarea').addEventListener('click', () => void eliminarTarea());
buscar('cerrarDetalleTarea').addEventListener('click', () => { tareaSeleccionada = null; buscar('detalleTarea').classList.add('oculto'); });
buscar('formAsignarTarea').addEventListener('submit', evento => void asignarPersonaTarea(evento));
buscar('guardarEstadoTarea').addEventListener('click', () => void cambiarEstadoTarea());
buscar('formSeguimientoTarea').addEventListener('submit', evento => void publicarSeguimientoTarea(evento));
buscar('seguimientosAnterior').addEventListener('click', () => { if (tareaSeleccionada && paginaSeguimientosTarea > 1) void cargarSeguimientosTarea(tareaSeleccionada.id_tarea, paginaSeguimientosTarea - 1); });
buscar('seguimientosSiguiente').addEventListener('click', () => { if (tareaSeleccionada && paginaSeguimientosTarea < totalPaginasSeguimientosTarea) void cargarSeguimientosTarea(tareaSeleccionada.id_tarea, paginaSeguimientosTarea + 1); });
buscar('verTareasProyecto').addEventListener('click', () => {
  if (!proyectoSeleccionado) return;
  proyectoParaFiltrarTareas = proyectoSeleccionado.id_proyecto;
  navegar('tareas');
});


async function cargarResumenMisTareas() {
  buscar('totalMisTareasInicio').textContent = '...';
  try {
    const resultado = await solicitarAutorizado('/api/tareas/mis?pagina=1&limite=1');
    buscar('totalMisTareasInicio').textContent = String(resultado.meta.total);
  } catch {
    buscar('totalMisTareasInicio').textContent = '—';
  }
}

// Adjuntos privados por recurso.
async function cargarAdjuntos(tipo, id) {
  const padre = buscar(tipo === 'proyecto' ? 'detalleProyecto' : 'detalleTarea');
  let panel = padre.querySelector('.panel-adjuntos');
  if (!panel) { panel = document.createElement('section'); panel.className = 'panel-adjuntos'; padre.append(panel); }
  panel.replaceChildren();
  const titulo = document.createElement('h3'); titulo.textContent = 'Archivos adjuntos'; panel.append(titulo);
  const contenido = document.createElement('div'); panel.append(contenido);
  const ruta = `/api/adjuntos/${tipo}/${id}`;
  try {
    const lista = await solicitarAutorizado(ruta);
    if (!contenido.isConnected) return;
    if (lista.puede_subir === true && (tipo === 'proyecto' ? proyectoSeleccionado?.id_proyecto === id && proyectoSeleccionado.puede_editar === true : tareaSeleccionada?.id_tarea === id && tareaSeleccionada.puede_cambiar_estado === true)) {
      const form = document.createElement('form');
      const archivo = document.createElement('input'); archivo.type = 'file'; archivo.accept = '.pdf,.png,.jpg,.jpeg'; archivo.required = true;
      const subir = document.createElement('button'); subir.className = 'btn primary'; subir.textContent = 'Subir archivo';
      const ayuda = document.createElement('p'); ayuda.textContent = 'PDF, PNG o JPEG; máximo 5 MiB.';
      form.append(archivo, subir, ayuda); contenido.append(form);
      form.addEventListener('submit', async e => {
        e.preventDefault(); const f = archivo.files[0]; if (!f) return;
        if (f.size > 5*1024*1024) { aviso('El archivo supera 5 MiB', true); return; }
        subir.disabled = true;
        try { await solicitarAutorizado(ruta,{method:'POST',headers:{'Content-Type':f.type || 'application/octet-stream','X-Nombre-Archivo':encodeURIComponent(f.name)},body:f}); aviso('Archivo adjuntado'); if(contenido.isConnected) await cargarAdjuntos(tipo,id); }
        catch(e) { aviso(e.message,true); } finally { subir.disabled = false; }
      });
    }
    if (!lista.datos.length) { const p = document.createElement('p'); p.textContent = 'Todavía no hay archivos adjuntos.'; contenido.append(p); }
    for (const a of lista.datos) {
      const fila = document.createElement('div'); fila.className = 'fila-adjunto';
      const texto = document.createElement('span'); texto.textContent = `${a.nombre_archivo} · ${Math.ceil(a.tamano_bytes/1024)} KB`;
      const descargar = document.createElement('button'); descargar.type = 'button'; descargar.className = 'btn sm'; descargar.textContent = 'Descargar';
      descargar.addEventListener('click',async () => {
        try {
          const pedir = () => fetch(`/api/adjuntos/${a.id_archivo}/descarga/archivo`,{headers:{Authorization:`Bearer ${tokenAcceso}`},cache:'no-store'});
          let r = await pedir(); if(r.status===401){await renovarSesion();r=await pedir();} if(!r.ok) await leerRespuesta(r);
          const url = URL.createObjectURL(await r.blob()); const link = document.createElement('a'); link.href=url;link.download=a.nombre_archivo;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
        } catch(e){aviso(e.message,true);}
      });
      fila.append(texto,descargar);
      if(a.puede_eliminar){const borrar=document.createElement('button');borrar.type='button';borrar.className='btn danger sm';borrar.textContent='Eliminar';borrar.addEventListener('click',async()=>{if(!confirm('¿Eliminar este adjunto?'))return;try{await solicitarAutorizado(`/api/adjuntos/${a.id_archivo}`,{method:'DELETE'});aviso('Adjunto eliminado');if(contenido.isConnected)await cargarAdjuntos(tipo,id);}catch(e){aviso(e.message,true);}});fila.append(borrar);}
      contenido.append(fila);
    }
  } catch(e) { contenido.textContent = e.message; }
}

async function cargarPreferencias() {
  const cuenta = usuarioActual;
  try {
    const c = await solicitarAutorizado('/api/configuraciones');
    if (usuarioActual !== cuenta) return;
    buscar('mensajeBienvenida').textContent = c.mensaje_bienvenida;
    intervaloNotificaciones = c.intervalo_notificaciones;
    clearInterval(relojNotificaciones);
    if (cuenta?.roles.some(r => ['SUPER_ADMIN','ADMIN','MANAGER','OPERATOR','AUDITOR'].includes(r))) {
      relojNotificaciones = setInterval(() => {
        if (!document.hidden && tokenAcceso) {
          void actualizarContadorNotificaciones();
          if (buscar('vista-notificaciones').classList.contains('activa')) void cargarNotificaciones();
        }
      }, intervaloNotificaciones * 1000);
    }
  } catch { /* Se conservan los valores predeterminados. */ }
}
async function cargarConfiguraciones() {
  buscar('guardarConfiguraciones').disabled = true;
  buscar('estadoConfiguraciones').textContent = 'Consultando configuración...';
  try {
    const c = await solicitarAutorizado('/api/configuraciones');
    buscar('configBienvenida').value = c.mensaje_bienvenida;
    buscar('configIntervalo').value = c.intervalo_notificaciones;
    buscar('estadoConfiguraciones').textContent = '';
    buscar('guardarConfiguraciones').disabled = false;
  } catch(e) { buscar('estadoConfiguraciones').textContent = e.message; }
}
buscar('formConfiguraciones').addEventListener('submit', async e => {
  e.preventDefault(); buscar('guardarConfiguraciones').disabled = true;
  try {
    await solicitarAutorizado('/api/configuraciones', {method:'PUT',body:JSON.stringify({mensaje_bienvenida:buscar('configBienvenida').value, intervalo_notificaciones:Number(buscar('configIntervalo').value)})});
    await cargarPreferencias(); await cargarConfiguraciones(); aviso('Configuración guardada.');
  } catch(e) { aviso(e.message,true); buscar('guardarConfiguraciones').disabled = false; }
});
