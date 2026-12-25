# SoundVault — Contrato REST API

Contrato de API REST de SoundVault. Base `/api`, JSON UTF-8 excepto upload multipart y stream binario. IDs UUID; timestamps ISO 8601 UTC. Todas las rutas mutables requieren JWT de sesión y protección CSRF según `04-seguridad-y-almacenamiento.md`. Zod valida path/query/body y metadata del upload antes del servicio.

## Convenciones comunes

- Paginación por cursor: `?limit=20&cursor=<opaque>`; default 20, máximo 100. Respuesta `{ "items": [], "nextCursor": null }`.
- Respuesta de error: `{ "error": { "code": "VALIDATION_ERROR", "message": "Solicitud no válida", "requestId": "..." } }`. No incluir stack, secretos ni datos privados.
- Status: `400` entrada inválida; `401` sesión ausente/expirada; `403` sin permiso; `404` inexistente/no visible; `409` conflicto; `413` demasiado grande; `415` MIME inválido; `416` Range no satisfacible; `429` rate limit; `500` error interno.
- Metadata Track pública: `{ "id", "title", "durationMs", "mimeType", "sizeBytes", "checksum", "version", "licenseName", "sourceAttribution", "artist": { "id", "name" }, "album": { "id", "title" } | null, "coverUrl", "createdAt" }`. Nunca incluye `storageKey`, hash de contraseña ni path local.
- Tamaños en bytes son enteros seguros JSON; servidor rechaza valores que excedan `Number.MAX_SAFE_INTEGER`. Duración en milisegundos.
- Lectura de contenido público permite visitante; privado requiere sesión y autorización. Playlist pública no concede permiso al audio privado que contenga.

## Payloads Zod de referencia

Los esquemas definen los límites de contrato; pueden residir en paquetes separados frontend/backend, manteniendo igualdad de forma.

```ts
const UuidSchema = z.string().uuid();
const RegisterSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(12).max(128),
  displayName: z.string().trim().min(1).max(80),
}).strict();
const LoginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
}).strict();
const PlaylistCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  visibility: z.enum(["PRIVATE", "PUBLIC"]).default("PRIVATE"),
}).strict();
const PlaylistPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  visibility: z.enum(["PRIVATE", "PUBLIC"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const AddTracksSchema = z.object({
  trackIds: z.array(UuidSchema).min(1).max(100).refine((ids) => new Set(ids).size === ids.length),
}).strict();
const PlaylistOrderSchema = z.object({
  trackIds: z.array(UuidSchema).max(5000).refine((ids) => new Set(ids).size === ids.length),
}).strict();
const FavoriteSchema = z.object({ trackId: UuidSchema }).strict();
const HistorySchema = z.object({
  id: UuidSchema,
  trackId: UuidSchema,
  progressMs: z.number().int().nonnegative(),
}).strict();
const SearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  type: z.enum(["all", "tracks", "artists", "albums", "playlists"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(512).optional(),
}).strict();
const UploadMetadataSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  artistName: z.string().trim().min(1).max(150).optional(),
  albumTitle: z.string().trim().min(1).max(200).optional(),
  licenseName: z.string().trim().min(1).max(100).optional(),
  rightsConfirmed: z.literal("true"),
}).strict();
```

`z` representa Zod. Multipart requiere además un solo archivo `audio`; el límite y MIME real se comprueban en servidor. Upload requiere afirmación explícita `rightsConfirmed=true`; `licenseName` se guarda y por defecto es `User-authorized`. En campos metadata omitidos, el extractor puede completar valores; si no puede obtener `title` o artista, devolver `400 METADATA_REQUIRED` y no persistir un track publicado.

## Auth y sesión JWT

- `GET /auth/csrf` → `200 { "csrfToken": "..." }`; genera token para operaciones mutables y establece cookie CSRF no HttpOnly para eco en header.
- `POST /auth/register` con `RegisterSchema` → `201 { "user": { "id", "email", "displayName" } }`; establece cookie de sesión JWT.
- `POST /auth/login` con `LoginSchema` → `200` misma forma; credenciales inválidas responden error genérico `401`.
- `GET /auth/me` → `200 { "user": { "id", "email", "displayName" } }`.
- `POST /auth/logout` → `204`; invalida/limpia cookie.

Cookie HttpOnly/Secure en producción, SameSite configurado y protección CSRF en métodos mutables; ver seguridad. Rate limit en CSRF, registro y login.

## Catálogo, búsqueda e historial

- `GET /artists?limit=&cursor=` → página de artistas `{ id, name }`.
- `GET /artists/:artistId` → artista y discografía paginada.
- `GET /albums?limit=&cursor=` y `GET /albums/:albumId/tracks?limit=&cursor=` → álbumes/pistas autorizados.
- `GET /tracks?limit=&cursor=&artistId=&albumId=` → tracks visibles para solicitante.
- `GET /tracks/:trackId` → metadata autorizada; `404` para inexistente/no visible.
- `GET /search?q=&type=all&limit=&cursor=` → `{ items: [{ type: "track"|"artist"|"album"|"playlist", ... }], nextCursor }`; valida con `SearchQuerySchema`, aplica permisos y limita query/página.
- `GET /search/external?q=&source=all&limit=10` → búsqueda de metadata en proveedores externos. `q` se recorta y requiere 2–100 caracteres; `source` acepta `all | youtube | spotify` (default `all`); `limit` acepta 1–20 (default 10). Respuesta `{ items: [{ source, id, title, creator, url }], providers: [{ source, status }] }`. `status` es `ready | not_configured | unavailable`; un proveedor no configurado o que falle no invalida los resultados del otro. El endpoint es público y tiene rate limit.
- `GET /me/favorites?limit=&cursor=` → favoritos del usuario autenticado, orden `createdAt DESC`.
- `PUT /me/favorites/:trackId` → `204`, idempotente; inserta o conserva favorito.
- `DELETE /me/favorites/:trackId` → `204`, idempotente.
- `POST /me/history` con `HistorySchema` → `201 { "id", "playedAt" }` al crear o `200` al repetir el mismo ID; UUID cliente hace reintento idempotente (`upsert` por id); rechaza `progressMs > durationMs`.
- `GET /me/history?limit=50&cursor=` → últimas entradas paginadas, orden `playedAt DESC`; default 50, máximo 100.

Visitante puede listar/buscar tracks públicos; favoritos e historial requieren sesión.

La búsqueda externa solo devuelve metadata y enlaces HTTPS oficiales a YouTube o Spotify. No devuelve audio, URLs de stream ni metadata de acceso al reproductor; los resultados no son descargables ni se convierten en tracks SoundVault.

## Upload, extracción de metadata y streaming

### `POST /tracks`

Sesión requerida; `multipart/form-data` con archivo `audio` (exactamente uno), metadata definida por `UploadMetadataSchema`, carátula opcional validada por política de imagen. Devuelve `201` con Track privado por defecto solo tras:

1. Verificar tamaño, magic bytes/MIME, extensión saneada y permiso de carga.
2. Escribir mediante AudioStorage a ubicación privada.
3. Extraer duración y metadata; resolver/crear Artist y Album normalizados.
4. Calcular checksum y persistir metadata en transacción; si falla, limpiar bytes temporales y evitar huérfanos.

Errores: `413` tamaño excedido, `415` formato no permitido, `400 METADATA_REQUIRED`, `429` límite excedido.

### `GET /tracks/:trackId/stream`

Admite una sola unidad `bytes`: `bytes=start-end`, `bytes=start-` o `bytes=-suffix`.

- Sin Range: `200`, `Content-Type`, `Content-Length`, `Accept-Ranges: bytes`.
- Range válido: `206`, `Content-Range: bytes start-end/total`, `Content-Length`, `Accept-Ranges: bytes`.
- Range malformado, múltiple o fuera de tamaño: `416`, `Content-Range: bytes */total`.
- Auth/permiso se evalúan antes de abrir AudioStorage; un track privado ajeno se oculta con `404`.
- Stream con backpressure, cierre al desconectar cliente, sin cargar archivo completo en memoria.

## Playlists

Shape: `{ id, ownerId, name, description, visibility, trackCount, createdAt, updatedAt, role }`; `role` es `OWNER | EDITOR | VIEWER | PUBLIC`.

- `GET /playlists?limit=&cursor=` → propias, compartidas y públicas accesibles.
- `POST /playlists` con `PlaylistCreateSchema` → `201`; privada por defecto.
- `GET /playlists/:playlistId` → metadata y permiso efectivo.
- `PATCH /playlists/:playlistId` con `PlaylistPatchSchema` → owner puede cambiar metadata/visibilidad; editor solo nombre/descripción.
- `DELETE /playlists/:playlistId` → `204`, owner; no elimina audio.
- `GET /playlists/:playlistId/tracks?limit=&cursor=` → pistas ordenadas por `position`, metadata necesaria para reproducir/descargar.
- `POST /playlists/:playlistId/tracks` con `AddTracksSchema` → `201`; owner/editor, todas las pistas autorizadas; duplicados `409`.
- `DELETE /playlists/:playlistId/tracks/:trackId` → `204`; owner/editor; compacta posiciones en transacción.
- `PUT /playlists/:playlistId/order` con `PlaylistOrderSchema` → `204`; debe contener exactamente todas las IDs actuales sin duplicados; owner/editor; reordena atómicamente.
- `GET /playlists/:playlistId/members` → owner/editor.
- `PUT /playlists/:playlistId/members/:userId` body `{ "role": "EDITOR" | "VIEWER" }` → owner.
- `DELETE /playlists/:playlistId/members/:userId` → owner.

Descarga offline completa itera las páginas de tracks y consume los endpoints stream; no existe endpoint que devuelva audio concatenado.
