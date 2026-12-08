import { cargarConfiguracion } from '../../configuracion/configuracion.js';
import { crearFuenteDatos } from '../fuente-datos.js';

const baseDatos = crearFuenteDatos(cargarConfiguracion());
try {
  await baseDatos.initialize();
  const aplicadas = await baseDatos.runMigrations({ transaction: 'all' });
  process.stdout.write(`Migraciones aplicadas: ${aplicadas.length}\n`);
} catch (e) {
  process.stderr.write(`Error al migrar: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = 1;
} finally {
  if (baseDatos.isInitialized) await baseDatos.destroy();
}
