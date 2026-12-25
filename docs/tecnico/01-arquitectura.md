# SoundVault — Arquitectura técnica

Especificación técnica de topología, capas y responsabilidades de SoundVault.

## Alcance y stack de SoundVault

PWA de música sin anuncios para contenido autorizado: catálogo demo libre de derechos y/o archivos subidos con derechos de uso. No extraer audio de Spotify, YouTube Music ni de otros servicios.

| Componente | Tecnología | Responsabilidad |
|---|---|---|
| `frontend/` | React + TypeScript `strict` + Vite | UI y cliente PWA |
| PWA | Web App Manifest + Service Worker | Instalable, app shell cacheada; no cachear audio automáticamente |
| Persistencia offline | Dexie.js (IndexedDB) + Cache API | Metadata, cola/estados y bytes descargados explícitamente |
| `backend/` | Node.js + Express + TypeScript | REST, validación, auth y streams de audio |
| Datos | PostgreSQL + Prisma | Usuarios, catálogo, playlists, favoritos e historial |
| Validación | Zod | Inputs HTTP, configuración y respuestas críticas |
| Pruebas | Vitest | Unitarias e integración |

## Topología de monorepo

```text
frontend/
  src/
    components/       # React visual: props, eventos y render
    stores/           # estado UI/player; sin acceso directo al navegador
    services/         # API client y OfflineStorage (Dexie + Cache API)
    audio/            # PlayerService, AudioEngine singleton, fuente online/offline
    schemas/           # esquemas Zod de contratos
  public/
    manifest.webmanifest
    sw.js              # app shell y recursos estáticos, nunca auto-descarga audio
backend/
  src/
    routes/ validators/ controllers/ services/ repositories/ middleware/ storage/
  prisma/
    schema.prisma
    seed.ts
docs/
  ux/
  tecnico/
```

Flujo: React UI → store/hooks → servicio frontend → API REST; el servicio player coordina PlayerStore y AudioEngine; OfflineStorage encapsula Dexie/Cache. En servidor: `routes → validators (Zod) → controllers → services → repositories (Prisma) → PostgreSQL / AudioStorage`.

## Responsabilidades e invariantes

- Componentes React nunca llaman `fetch`, Dexie, Cache API ni operan `HTMLAudioElement`. Solo `AudioEngine` crea/controla el elemento y vive como singleton fuera de React.
- PlayerService preserva pista, posición, cola, volumen, repeat y shuffle durante navegación y escribe snapshot local en `player_state`.
- OfflineStorage administra schema versionado Dexie, transferencias explícitas, progreso, tamaño, checksum, reintento y limpieza. Nada se etiqueta offline sin validar bytes y metadata.
- Service Worker sirve app shell offline y puede enrutar recursos locales; no precachea catálogo de audio ni garantiza tareas de background. La PWA solo promete contenido cuya descarga haya terminado y siga en almacenamiento.
- `AudioSourceResolver` elige stream HTTP o Blob URL de audio cacheado verificado. Blob URL se revoca al liberar/reemplazar fuente; URL cacheada nunca incluye secretos.
- Controllers traducen HTTP; services ejecutan reglas/permisos; repositories contienen consultas Prisma; storage adapter maneja bytes. Ninguna capa omite la autorización del track.
- Uploads solo de contenido autorizado, guardados fuera del webroot mediante adapter; la DB almacena key privada, nunca path expuesto.

## Streaming con HTTP Range

`GET /api/tracks/:trackId/stream` debe autorizar track y soportar un rango de bytes:

- Solicitud sin `Range`: `200 OK`, `Content-Type`, `Content-Length`, `Accept-Ranges: bytes`.
- Rango válido `bytes=start-end`, `bytes=start-` o `bytes=-suffix`: `206 Partial Content`, `Content-Range: bytes start-end/total`, `Content-Length`, `Accept-Ranges: bytes`.
- Rango inválido/no satisfacible: `416 Range Not Satisfiable`, `Content-Range: bytes */total`.
- Leer solo el segmento requerido desde AudioStorage; soportar backpressure, cancelar stream ante desconexión y no cargar el archivo entero en RAM.
- El cliente HTML audio solicita ranges para seek; pruebas verifican límites, final de archivo, rango suffix, cero bytes y `416`.

## Reproducción offline real

“Descargado” significa bytes completos guardados localmente y checksum/versión confirmados; cachear metadata o app shell no cuenta como descarga de audio.

1. Usuario solicita guardar pista/playlist; OfflineStorage verifica cuota y evita tareas/bytes duplicados.
2. El cliente obtiene audio autorizado desde stream API y consume el cuerpo en modo acotado, reportando progreso; persiste bytes en Cache API y metadata/estado en Dexie.
3. Verifica tamaño y checksum; completa en una operación lógica consistente. Al fallo/cancelación, elimina la entrada parcial y registra estado recuperable.
4. En reproducción, el resolver consulta `offline_tracks`, valida recurso y entrega Blob URL a AudioEngine; solo cae a red ante ausencia local y conectividad disponible.
5. Al arrancar, reconciliar estados en curso con Cache API. `navigator.storage.estimate()` es orientativo; permitir liberar espacio desde UI, no borrar completados silenciosamente.

PWA y navegador pueden suspender una tarea al cerrar pestaña; reportar reanudación al reabrir y no prometer descargas de background no soportadas.

## Configuración y calidad

Configurar PostgreSQL, JWT secret, upload limits, storage adapter y CORS mediante entorno; validar configuración con Zod al arrancar. No commitear secretos. Las fases se cierran con `npm run lint`, `npm run typecheck`, `npm test`; ver backlog técnico.

La búsqueda externa de metadatos usa adaptadores backend para APIs oficiales de YouTube y Spotify. Sus credenciales son opcionales y solo viven en el entorno del servidor. Los resultados externos son referencias con enlaces oficiales: no son pistas del catálogo y no se envían al reproductor ni a OfflineStorage.
