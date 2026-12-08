import {test,expect} from '@playwright/test';
const env=process.env;
const proyecto=()=>env.ATLAS_DEMO_PROJECT;
function respuesta(page,path,action,exact=false){return Promise.all([page.waitForResponse(r=>{const u=new URL(r.url());return (exact?u.pathname===path:u.pathname.startsWith(path))&&r.request().method()==='GET';}),action()]).then(([r])=>r);}
async function login(page,rol){
 const email=env[`ATLAS_${rol}_EMAIL`],pass=env[`ATLAS_${rol}_PASSWORD`];
 if(!email||!pass) throw new Error(`Configura credenciales ${rol} con ejecutar-demo.ps1`);
 await page.goto('/');await page.locator('#correo').fill(email);await page.locator('#contrasena').fill(pass);await page.locator('#enviarAcceso').click();await expect(page.locator('#aplicacion')).toBeVisible();
}
async function abrirProyecto(page){
 await respuesta(page,'/api/proyectos',()=>page.locator('#menuProyectos').click(),true);await expect(page.locator('#resumenProyectos')).toContainText('proyecto(s)');await page.locator('#buscarProyectos').fill(proyecto());
 const r=await respuesta(page,'/api/proyectos',()=>page.locator('#formFiltroProyectos button[type=submit]').click(),true);expect(r.status()).toBe(200);
 const fila=page.locator('#tablaProyectos tr').filter({has:page.getByText(proyecto(),{exact:true})});await expect(fila).toHaveCount(1);await fila.getByRole('button',{name:'Ver detalle'}).click();await expect(page.locator('#nombreDetalleProyecto')).toHaveText(proyecto());
}
test('01 Salud: PostgreSQL y Redis disponibles',async({request})=>{const r=await request.get('/api/health');expect(r.status()).toBe(200);const b=await r.json();const d=b.data??b;expect(d.postgres).toBe('OK');expect(d.redis).toBe('OK');});
test('02 Anónimo: proyectos protegidos por JWT',async({request})=>{expect((await request.get('/api/projects')).status()).toBe(401);});
test('03 Administrador: catálogo y proyecto con controles autorizados',async({page})=>{await login(page,'ADMIN');await expect(page.locator('#menuUsuarios')).toBeVisible();const r=await respuesta(page,'/api/libros',()=>page.locator('aside [data-pagina="libros"]').click(),true);expect(r.status()).toBe(200);await abrirProyecto(page);for(const id of ['editarProyecto','bajaProyecto','formMiembroProyecto']) await expect(page.locator('#'+id)).toBeVisible();});
test('04 Redis: misma búsqueda produce HIT',async({page})=>{await login(page,'ADMIN');await respuesta(page,'/api/proyectos',()=>page.locator('#menuProyectos').click(),true);await expect(page.locator('#resumenProyectos')).toContainText('proyecto(s)');await page.locator('#buscarProyectos').fill('demo-cache-'+Date.now());const buscar=()=>page.locator('#formFiltroProyectos button[type=submit]').click();const r1=await respuesta(page,'/api/proyectos',buscar,true);expect(r1.status()).toBe(200);expect(r1.headers()['x-atlas-cache']).toBe('MISS');await expect(page.locator('#tablaProyectos')).toContainText('No hay proyectos');const r2=await respuesta(page,'/api/proyectos',buscar,true);expect(r2.status()).toBe(200);expect(r2.headers()['x-atlas-cache']).toBe('HIT');});
test('05 Cambio de sesión: operador no puede administrar integrantes',async({page})=>{await login(page,'ADMIN');await abrirProyecto(page);await page.locator('#botonSalir').click();await expect(page.locator('#formAcceso')).toBeVisible();await login(page,'OPERATOR');await expect(page.locator('#detalleProyecto')).toBeHidden();await abrirProyecto(page);for(const id of ['nuevoProyecto','editarProyecto','bajaProyecto','formMiembroProyecto','actualizarOpcionesProyecto','menuUsuarios','menuConfiguraciones','menuReportes']) await expect(page.locator('#'+id)).toBeHidden();await expect(page.locator('#tablaMiembrosProyecto').getByRole('button',{name:'Retirar'})).toHaveCount(0);});
test('06 Operador: tarea asignada y controles restringidos',async({page})=>{
 await login(page,'OPERATOR');
 await page.locator('#menuTareas').click();
 await expect(page.locator('#resumenTareas')).toContainText('tarea(s)');
 const titulo=env.ATLAS_DEMO_TASK;
 await page.locator('#buscarTareas').fill(titulo);
 const r=await respuesta(page,'/api/tareas',()=>page.locator('#formFiltroTareas button[type=submit]').click());
 expect(r.status()).toBe(200);
 const fila=page.locator('#tablaTareas tr').filter({has:page.getByText(titulo,{exact:true})});
 await expect(fila).toHaveCount(1);
 await fila.getByRole('button',{name:'Ver detalle'}).click();
 await expect(page.locator('#detalleTarea')).toBeVisible();
 for(const id of ['editarTarea','bajaTarea','formAsignarTarea','nuevaTarea']) await expect(page.locator('#'+id)).toBeHidden();
 await expect(page.locator('#panelCambiarEstadoTarea')).toBeVisible();
});
test('07 Administrador: reportes y descarga CSV',async({page})=>{await login(page,'ADMIN');const r=await respuesta(page,'/api/reportes/resumen',()=>page.locator('#menuReportes').click());expect(r.status()).toBe(200);const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#exportarPms').click()]);expect(d.suggestedFilename()).toMatch(/\.csv$/i);expect(await d.failure()).toBeNull();});
