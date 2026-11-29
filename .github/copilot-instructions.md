# SoundVault — Instrucciones de Copilot

SoundVault es una PWA de música personal sin anuncios, con streaming de contenido autorizado, reproducción offline real y gestión avanzada de playlists. No implementes funcionalidades de la aplicación hasta consultar las especificaciones vigentes.

## Especificaciones obligatorias

Antes de cada cambio funcional, consulta:

- `docs/tecnico/01-arquitectura.md`
- `docs/tecnico/02-modelo-datos.md`
- `docs/tecnico/03-contrato-api.md`
- `docs/tecnico/04-seguridad-y-almacenamiento.md`
- `docs/tecnico/05-backlog-fases.md`
- Los documentos aplicables en `docs/ux/`: roles e historias, sitemap/layout, flujos/interacciones y estados/errores.
- `docs/tecnico/reglas-arquitectura.md`

`docs/README.md` es el índice de documentación. `docs/ux/` es la fuente normativa de comportamiento y presentación; `docs/tecnico/` es la fuente normativa de arquitectura, datos, API, seguridad y entrega. Si un contrato cambia, actualiza todos los documentos afectados y verifica la correspondencia HU ↔ endpoint ↔ tarea de backlog.

## Límites de arquitectura

- En componentes visuales React está prohibido llamar directamente a `fetch`, manipular `IndexedDB`/Cache API o acceder a `HTMLAudioElement`. UI → hooks/stores → servicios; las capas de servicio encapsulan red y almacenamiento.
- El motor de audio y su `HTMLAudioElement` viven en un singleton/servicio desacoplado del ciclo de montaje React. Navegar, cambiar de vista o cerrar un panel nunca debe reiniciar la pista ni vaciar la cola.
- Dexie/IndexedDB y Cache API se acceden exclusivamente a través del servicio offline. Una descarga solo se marca disponible después de persistir y verificar los bytes y metadata; conserva progreso, tamaño, checksum/versión y errores.
- Backend: `routes → validators (Zod) → controllers → services → repositories (Prisma)`. Valida cada entrada HTTP y toda respuesta crítica externa con Zod; la autorización se aplica en backend, no solo en UI.
- TypeScript `strict` es obligatorio. Mantén tipos seguros y los patrones existentes; evita `any`, conversiones inseguras, errores tragados y respuestas que finjan éxito.
- Conserva streaming por `Range` con `206 Partial Content` y `416` correctamente; no cargues archivos de audio completos en memoria en el backend.
- No incorpores anuncios, scraping ni mecanismos para extraer audio de Spotify, YouTube Music u otros terceros. El catálogo debe usar demos libres de derechos o contenido subido/licenciado con autorización.
- Respeta permisos de playlists, MIME allowlist, límites de upload/rate, sanitización, accesibilidad y `prefers-reduced-motion`.

## Pruebas y cierre

Añade pruebas Vitest enfocadas a las reglas de negocio afectadas: Range streaming, permisos, favoritos, orden y duplicados, Fisher–Yates sin repetición inmediata, cuota/descargas offline, fallback de red y persistencia de la cola. Ejecuta `npm run lint`, `npm run typecheck` y `npm test`; las tres deben estar en verde para cerrar una fase. No declares una comprobación pasada si no la ejecutaste. Haz solo cambios dentro de la tarea y documenta desviaciones necesarias.
