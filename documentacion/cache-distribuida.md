# Invalidación distribuida de caché PMS

Cada instancia conserva su espacio de claves y consulta una generación compartida en Redis antes de leer. Las escrituras exitosas en proyectos, tareas y usuarios rotan esta generación antes de enviar la respuesta. Las claves anteriores expiran mediante el TTL configurado; no se requieren búsquedas de claves ni vaciado de Redis. Si Redis expulsa la clave de generación, se crea un identificador aleatorio nuevo de forma atómica.

La autenticación y el cálculo del alcance permanecen en PostgreSQL. Una lectura iniciada antes de una escritura puede finalizar con su instantánea anterior, pero no repuebla la generación nueva.

Si Redis no está disponible, la API continúa consultando PostgreSQL. Una invalidación fallida queda pendiente de reintento en la instancia que efectuó la escritura y esa instancia omite su caché mientras no pueda sincronizarse. En una partición parcial o si dicha instancia termina antes de reintentar, otras instancias podrían conservar datos anteriores hasta el TTL: no se garantiza consistencia estricta ante fallos de red. Para esa garantía se requeriría una revisión durable coordinada con PostgreSQL.

Las pruebas unitarias verifican dos instancias, escrituras rechazadas, fallos de invalidación y lecturas concurrentes. La prueba de integración usa dos conexiones a Redis de pruebas (`TEST_REDIS_URL`), nunca el Redis habitual.
