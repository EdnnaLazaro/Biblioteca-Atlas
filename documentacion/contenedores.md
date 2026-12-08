# Despliegue en contenedores

La imagen de Biblioteca Atlas se construye en dos etapas con Node.js 24. La etapa de ejecución contiene la aplicación compilada, dependencias de producción y recursos estáticos; el proceso utiliza un usuario sin privilegios administrativos. El contexto de construcción excluye la configuración local, Git y los datos privados.

`compose.aislado.yaml` define un entorno de verificación local: PostgreSQL 17, Redis de caché, Redis persistente para BullMQ, migraciones, API, procesador de reportes y Nginx. Solo Nginx publica un puerto en la interfaz de loopback. Las migraciones deben terminar antes de iniciar la API y el procesador. El entorno utiliza credenciales aleatorias independientes y volúmenes exclusivos. No se reutilizan servicios de desarrollo.

`node scripts/verificar-contenedores.mjs` construye la imagen, verifica salud HTTP, autenticación, generación y descarga de un PDF mediante el procesador independiente y conexión WebSocket con autorización real. El entorno se elimina al finalizar. Requiere Docker Compose v2, Node.js y dependencias del repositorio instaladas. La prueba utiliza HTTP local, no configura HTTPS ni envía correo. El productor SMTP permanece desactivado; su despliegue requiere un proveedor SMTP y secretos externos. La configuración Nginx es de uso local, no sustituye la configuración TLS de producción.
