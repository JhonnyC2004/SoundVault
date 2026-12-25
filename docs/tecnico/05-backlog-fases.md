# SoundVault — Backlog técnico por fases

Backlog de implementación de SoundVault. Estados permitidos: `Pendiente`, `En progreso`, `Bloqueado`, `Hecho`. Por defecto todo inicia `Pendiente`; cambiar a `Hecho` exige evidencias y pasar los checks de fase. Las dependencias se expresan por ID.

| ID | Fase | Tarea | Dependencias | Criterio de aceptación | Estado |
|---|---|---|---|---|---|
| T-01 | 1 | Inicializar monorepo `frontend/` y `backend/`, TypeScript `strict`, scripts lint/typecheck/test y Vitest | — | `npm run lint`, `npm run typecheck` y `npm test` pasan en estructura mínima; configuración valida env mediante Zod; ninguna app funcional aún | Hecho |
| T-02 | 1 | Configurar Docker PostgreSQL, Prisma schema, migraciones y seed reproducible | T-01 | `docker compose up` inicia DB de desarrollo; migración limpia crea todos los modelos requeridos; seed se puede repetir sin duplicar registros | Hecho |
| T-03 | 1 | Implementar registro/login JWT, cookie segura, CSRF y límites de tasa | T-02 | Pruebas cubren credenciales válidas/invalidas, cookie, CSRF, expiración y rate limit; nunca se persiste contraseña en claro | Hecho |
| T-04 | 1 | Cargar catálogo demo con licencia libre y metadatos Artist/Album/Track | T-02, T-03 | Seed crea mínimo 10 pistas públicas y autorizadas distribuidas en 3 artistas y 3 álbumes; registra licencia/atribución por pista; `GET /tracks` las lista y ningún archivo se sirve desde webroot | Hecho |
| T-05 | 2 | Implementar repositorios/capas de catálogo, artistas, álbumes, búsqueda e historial | T-03, T-04 | Endpoints paginan hasta 100, aplican permisos y Zod; pruebas verifican búsqueda por tipo, cursor y últimas 50 reproducciones | Hecho |
| T-06 | 2 | Crear upload autenticado y controles de MIME, tamaño, nombre y rate limit | T-03 | Archivos no permitidos, spoof MIME, exceso de tamaño y tasa responden códigos documentados; upload válido privado crea storage key no pública | Hecho |
| T-07 | 2 | Extraer metadata/duración, resolver Artist/Album, checksum y cleanup | T-06 | Upload de fixture válida crea Track verificable; metadatos requeridos ausentes rechazan sin registro/blob huérfano; checksum coincide con bytes persistidos | Hecho |
| T-08 | 2 | Implementar endpoint de streaming HTTP Range | T-04, T-07 | Pruebas `200`, `206` (start-end, abierto, suffix), `416`, permiso privado y desconexión; bytes y Content-Range coinciden; uso de memoria no escala al tamaño total | Hecho |
| T-09 | 3 | Crear PWA React/Vite, manifest, registro Service Worker y shell offline | T-01 | Auditoría de instalación confirma manifest e iconos; app shell abre sin red; SW no cachea audio automático | Hecho |
| T-10 | 3 | Implementar rutas base, layout oscuro y reproductor inferior persistente | T-09 | Sidebar, área principal, player fijo y panel cola/letras siguen layout UX; cambio de ruta mantiene montada la instancia de player | Hecho |
| T-11 | 3 | Implementar AudioEngine singleton y resolución de fuente API | T-08, T-10 | Play/pausa/seek funcionan con stream; singleton conserva elemento y posición tras navegación; errores de stream llegan al store sin catch silencioso | Hecho |
| T-12 | 3 | Implementar cola, Fisher–Yates, repeat, hotkeys y Media Session | T-11 | Tests reproducibles verifican cada entrada una vez/ciclo, sin repetición inmediata, modos repeat, exclusión de campos de texto y acciones Media Session compatibles; cola sobrevive navegación | Hecho |
| T-13 | 4 | Implementar CRUD de playlists y lectura según visibilidad/rol | T-03, T-05 | Owner crea/edita/borra; privado no se filtra; Editor/Viewer tienen permisos esperados; playlist pública no concede acceso a tracks privados | Hecho |
| T-14 | 4 | Implementar añadir/quitar/reordenar, permisos y drag-and-drop accesible | T-13 | Duplicados devuelven conflicto; orden completo persiste atómicamente; rollback UI ante fallo; teclado puede mover pista y lector anuncia posición | Hecho |
| T-15 | 4 | Implementar favoritos y vistas de colección | T-05, T-10 | PUT/DELETE idempotentes; clave única impide duplicados; favoritos paginados se recuperan tras recarga | Hecho |
| T-16 | 4 | Implementar UI de búsqueda, resultados por tipo, filtros y recientes | T-05, T-10 | Debounce de 300 ms, paginación, respuesta obsoleta ignorada; pistas/artistas/álbumes/playlists enlazan a rutas correctas | Hecho |
| T-21 | 4 | Añadir búsqueda externa de metadatos con APIs oficiales | T-16 | YouTube/Spotify se configuran solo en backend; respuestas externas se validan, reportan estado por proveedor y enlazan a su origen; sin audio externo en player/descargas; pruebas cubren configuración, datos inválidos y fallos | En progreso |
| T-17 | 5 | Implementar estado de red, fallback app shell y reconciliación al reconectar | T-09, T-11 | Tests offline/online verifican que cola y posición se conservan; una fuente local no se reinicia al reconectar; sin cache audio implícito | Pendiente |
| T-18 | 5 | Implementar Dexie/Cache API y descarga individual con progreso/checksum | T-08, T-17 | Estados `pending/downloading/completed/error`; bytes persisten tras recarga; checksum malo o descarga parcial nunca es reproducible; cálculo de bytes excluye parciales | Pendiente |
| T-19 | 5 | Implementar descarga completa de playlist, cuota y gestor de espacio | T-14, T-18 | Descarga paginada sin duplicar tracks, máximo 2 concurrentes, progreso total; falla parcial visible; cuota insuficiente no borra completados y permite reintento | Pendiente |
| T-20 | 5 | Ejecutar suite de integración/regresión, accesibilidad y rendimiento offline | T-12, T-15, T-16, T-19 | Pruebas HU-01–HU-13 cubiertas en rutas principales; catálogo/playlist paginados; reproducción descargada funciona en modo avión; `npm run lint`, `npm run typecheck`, `npm test` en verde | Pendiente |

**Alcance acordado para T-12:** la cola vive en el singleton y se conserva al cambiar de ruta; restaurar `player_state` tras recarga mediante Dexie queda diferido, sin incluir descargas offline ni Cache API en esta etapa.

## Mapa de trazabilidad HU → contrato → tarea

| Historia UX | Endpoints / estado técnico | Tareas |
|---|---|---|
| HU-01 reproducción | `GET /tracks`, `GET /tracks/:trackId/stream` | T-05, T-08, T-11 |
| HU-02 continuidad | Stream + singleton AudioEngine | T-11, T-12 |
| HU-03 cola | `player_state` Dexie | T-12 |
| HU-04 shuffle | Fisher–Yates en PlayerService | T-12 |
| HU-05 repeat | `player_state` / PlayerService | T-12 |
| HU-06 CRUD playlist | `GET/POST /playlists`, `GET/PATCH/DELETE /playlists/:playlistId`, `GET/PUT/DELETE /playlists/:playlistId/members/:userId` | T-13 |
| HU-07 reorder | `POST/DELETE /playlists/:playlistId/tracks`, `PUT /playlists/:playlistId/order` | T-14 |
| HU-08 favoritos | `GET /me/favorites`, `PUT/DELETE /me/favorites/:trackId` | T-15 |
| HU-09 búsqueda | `GET /search?q=&type=&limit=&cursor=` | T-05, T-16 |
| HU-14 búsqueda externa | `GET /search/external?q=&source=&limit=` | T-21 |
| HU-10 descarga pista | `GET /tracks/:trackId/stream` + `offline_tracks`, `download_queue`, Cache API | T-08, T-18 |
| HU-11 playlist offline | `GET /playlists/:playlistId/tracks` + streams | T-14, T-19 |
| HU-12 red/fallback | `navigator.onLine`, OfflineStorage, AudioSourceResolver | T-17 a T-20 |
| HU-13 historial | `/me/history` | T-05, T-16 |

## Cierre de fase

Antes de avanzar fase: actualizar contrato/documentación afectada, completar pruebas Vitest de negocio e integración, ejecutar y revisar los tres comandos de calidad. Ninguna tarea se marca `Hecho` sin criterio medido, evidencia y dependencias completadas.
