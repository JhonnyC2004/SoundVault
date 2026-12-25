# SoundVault — Estados y errores

Especificación UX del comportamiento de SoundVault ante estados offline, cuota y errores.

Los estados de descarga que persiste el cliente usan enum `pending | downloading | completed | error` (ver `docs/tecnico/02-modelo-datos.md`). La UI los presenta en español según esta tabla. Nunca informar éxito antes de verificar los bytes.

## Estados de descarga

| Estado interno | Etiqueta UI | Presentación y acciones |
|---|---|---|
| `pending` | Pendiente | En cola; permitir cancelar y mostrar que espera red/cuota si aplica |
| `downloading` | Descargando N % | Progreso `bytesReceived / expectedBytes`; cancelar; evitar porcentaje si no se conoce tamaño |
| `completed` | Disponible offline | Confirmado tras persistencia y checksum; reproducible sin conexión |
| `error` | Error | Motivo comprensible, conservar pista y permitir reintentar/quitar |

Un cierre inesperado durante `downloading` se reconcilia al abrir: si Cache API tiene recurso completo y checksum válido, completar; si es parcial/inválido, borrar y marcar `pending` o `error`. Una playlist solo es `Disponible offline` si su metadata y todas las pistas requeridas están completadas.

## Red perdida y recuperada

1. Escuchar eventos `online`/`offline`, pero tratar `navigator.onLine` como indicio; un request puede fallar aunque sea `true`.
2. En error de red al reproducir, comprobar copia local y checksum antes del fallback. Si existe, cambiar a fuente local sin cambiar pista ni reiniciar innecesariamente la posición.
3. Sin copia local, mantener cola y posición, mostrar banner no bloqueante “Sin conexión”; permitir saltar a otra pista descargada o reintentar.
4. Al recuperar `online`, hacer una solicitud ligera de verificación antes de reactivar operaciones. No cambiar una fuente offline que esté reproduciéndose bien.
5. Reintentar uploads/operaciones mutables solo si son idempotentes o con clave de idempotencia; no duplicar playlists/favoritos.

## Cuota de disco llena

- Consultar `navigator.storage.estimate()` cuando exista; mostrar uso/cuota como estimación y no tratarlo como espacio garantizado.
- Si la capacidad estimada no alcanza, no iniciar la tarea o detenerla limpiamente; estado `error` con código `QUOTA_EXCEEDED`, progreso conservado solo como diagnóstico y bytes parciales eliminados.
- Ofrecer la vista `/downloads` para que el usuario seleccione qué borrar. Nunca borrar música completada silenciosamente.
- Si la cuota se agota durante escritura, invalidar cache parcial, actualizar estado y explicar cómo liberar espacio/reintentar.
- La solicitud de persistencia del navegador (si disponible) puede mejorar retención, pero su rechazo no bloquea la app; avisar que el navegador podría desalojar datos.

## Estados vacíos y fallos comunes

| Situación | Mensaje/acción |
|---|---|
| Biblioteca sin pistas | “Tu biblioteca está vacía”; mostrar acción de explorar catálogo/cargar contenido autorizado |
| Playlist vacía | Explicar que aún no contiene pistas; ofrecer añadir si permiso owner/editor |
| Sin resultados | Mostrar query y opción de limpiar filtros; no confundir con error |
| Sin descargas | Mostrar estado vacío y acceso a Biblioteca |
| Error del servidor | Mensaje genérico con reintento; log interno con request ID, nunca stack trace al usuario |
| No autorizado | Ocultar datos privados y pedir refrescar permisos/iniciar sesión |
| MIME/tamaño inválido | Rechazo explícito antes de publicar; mostrar formatos y límite configurado |
| Checksum inválido | No reproducir cache; invalidar recurso y habilitar re-descarga con conexión |
| Pista no descargada sin red | Preservar cola, dejar reproducir tracks offline y ofrecer conectar/omitir |
| Fuente externa no configurada | Identificar el proveedor sin resultados y explicar que requiere configuración del servidor |
| Fuente externa no disponible | Informar del proveedor fallido; conservar resultados de otros proveedores y ofrecer reintentar |
| Fuentes externas sin resultados | Indicar que no hubo coincidencias en las fuentes disponibles; no confundirlo con configuración o red fallida |
| Búsqueda externa sin conexión | Indicar que requiere internet y mantener disponibles los resultados del catálogo/descargas |
| Fuente externa no configurada | Identificar el proveedor sin resultados y explicar que requiere configuración del servidor |
| Fuente externa no disponible | Informar del proveedor fallido; conservar resultados de otros proveedores y ofrecer reintentar |
| Fuentes externas sin resultados | Indicar que no hubo coincidencias en las fuentes disponibles; no confundirlo con configuración o red fallida |
| Búsqueda externa sin conexión | Indicar que requiere internet y mantener disponibles los resultados del catálogo/descargas |
| Media Session no soportada | Sin error visible; controles dentro de app siguen activos |

Los mensajes deben anunciarse a tecnologías de asistencia (`aria-live` apropiado), mantener foco y ofrecer acción concreta cuando exista. No usar spinner infinito ni estado de éxito como fallback.
