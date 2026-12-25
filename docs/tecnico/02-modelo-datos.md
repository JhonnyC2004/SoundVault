# SoundVault — Modelo de datos

Especificación lógica y schema Prisma de referencia de SoundVault. Las claves son UUID; timestamps UTC. Tracks de catálogo solo pueden proceder de demo libre de derechos o upload/licencia autorizada. `storageKey` nunca se devuelve por API.

## Prisma schema

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum PlaylistVisibility {
  PRIVATE
  PUBLIC
}

enum PlaylistRole {
  EDITOR
  VIEWER
}

enum TrackVisibility {
  PRIVATE
  PUBLIC
}

model User {
  id                 String          @id @default(uuid()) @db.Uuid
  email              String          @unique
  passwordHash       String
  displayName        String
  createdAt          DateTime        @default(now())
  updatedAt          DateTime        @updatedAt
  uploadedTracks     Track[]         @relation("TrackUploader")
  playlists          Playlist[]      @relation("PlaylistOwner")
  playlistMembership PlaylistMember[]
  playlistTrackAdditions PlaylistTrack[]
  favorites          UserFavorite[]
  playHistory        PlayHistory[]
}

model Artist {
  id        String   @id @default(uuid()) @db.Uuid
  name      String
  normalizedName String @unique
  createdAt DateTime @default(now())
  albums    Album[]
  tracks    Track[]
}

model Album {
  id        String   @id @default(uuid()) @db.Uuid
  title     String
  artistId  String   @db.Uuid
  coverKey  String?
  createdAt DateTime @default(now())
  artist    Artist   @relation(fields: [artistId], references: [id], onDelete: Restrict)
  tracks    Track[]

  @@unique([artistId, title])
  @@index([artistId, title])
}

model Track {
  id             String   @id @default(uuid()) @db.Uuid
  title          String
  artistId       String   @db.Uuid
  albumId        String?  @db.Uuid
  uploadedById   String   @db.Uuid
  visibility     TrackVisibility @default(PRIVATE)
  durationMs     Int
  mimeType       String
  sizeBytes      BigInt
  licenseName    String   @default("User-authorized")
  sourceAttribution String?
  storageKey     String   @unique
  checksum       String
  coverKey       String?
  version        Int      @default(1)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
  artist         Artist   @relation(fields: [artistId], references: [id], onDelete: Restrict)
  album          Album?   @relation(fields: [albumId], references: [id], onDelete: SetNull)
  uploadedBy     User     @relation("TrackUploader", fields: [uploadedById], references: [id], onDelete: Restrict)
  playlistTracks PlaylistTrack[]
  favorites      UserFavorite[]
  playHistory    PlayHistory[]

  @@index([artistId, title])
  @@index([albumId])
  @@index([uploadedById, createdAt])
}

model Playlist {
  id          String             @id @default(uuid()) @db.Uuid
  ownerId     String             @db.Uuid
  name        String
  description String?
  visibility  PlaylistVisibility @default(PRIVATE)
  createdAt   DateTime           @default(now())
  updatedAt   DateTime           @updatedAt
  owner       User               @relation("PlaylistOwner", fields: [ownerId], references: [id], onDelete: Cascade)
  tracks      PlaylistTrack[]
  members     PlaylistMember[]

  @@index([ownerId, updatedAt])
  @@index([visibility, updatedAt])
}

model PlaylistTrack {
  playlistId String   @db.Uuid
  trackId    String   @db.Uuid
  position   Int
  addedAt    DateTime @default(now())
  addedById  String?  @db.Uuid
  playlist   Playlist @relation(fields: [playlistId], references: [id], onDelete: Cascade)
  track      Track    @relation(fields: [trackId], references: [id], onDelete: Cascade)
  addedBy    User?    @relation(fields: [addedById], references: [id], onDelete: SetNull)

  @@id([playlistId, trackId])
  @@index([playlistId, position])
  @@index([trackId])
}

model PlaylistMember {
  playlistId String       @db.Uuid
  userId     String       @db.Uuid
  role       PlaylistRole
  createdAt  DateTime     @default(now())
  playlist   Playlist     @relation(fields: [playlistId], references: [id], onDelete: Cascade)
  user       User         @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([playlistId, userId])
  @@index([userId, createdAt])
}

model UserFavorite {
  userId    String   @db.Uuid
  trackId   String   @db.Uuid
  createdAt DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  track     Track    @relation(fields: [trackId], references: [id], onDelete: Cascade)

  @@id([userId, trackId])
  @@index([userId, createdAt])
}

model PlayHistory {
  id         String   @id @default(uuid()) @db.Uuid
  userId     String   @db.Uuid
  trackId    String   @db.Uuid
  playedAt   DateTime @default(now())
  progressMs Int      @default(0)
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  track      Track    @relation(fields: [trackId], references: [id], onDelete: Cascade)

  @@index([userId, playedAt])
  @@index([trackId])
}
```

La implementación Prisma debe validar longitudes y rangos a nivel Zod/servicio; `sizeBytes` y `durationMs` son enteros positivos. Si se altera el schema, mantener nombres/semántica y actualizar contratos y migraciones.

## Reglas del dominio

- Artist tiene albums/tracks; Album pertenece a un Artist; Track requiere Artist, puede pertenecer a Album, y tiene un uploader/propietario.
- Playlist es privada por defecto. Owner puede editar permisos/visibilidad y borrar; Editor edita nombre/descripción y tracks; Viewer solo lee. El público solo lee playlists públicas.
- Para track privado, playlist pública no concede acceso al audio. Autorizar stream y descarga sobre cada track.
- `PlaylistTrack` no permite duplicado por playlist; posiciones comienzan en 0 y se recompactan de forma transaccional al borrar/reordenar.
- Favorito idempotente por clave compuesta `(userId, trackId)`.
- Registrar historial solo al iniciar reproducción válida; no generar registro por request de metadata fallido.
- Política de borrado: borrar playlist elimina relaciones, no tracks. El borrado de cuenta elimina favoritos, historial, membresías y playlists propias; se bloquea mientras el usuario tenga tracks cargados hasta que se transfieran o eliminen explícitamente. No borrar un archivo mientras tenga referencias activas.

## IndexedDB mediante Dexie

Usar nombres exactos y versionar schema Dexie. La UI no abre tablas directamente.

| Tabla | Clave / índices | Campos mínimos |
|---|---|---|
| `offline_tracks` | PK `trackId`; índices `downloadState`, `updatedAt` | `title`, `artistName`, `albumTitle?`, `durationMs`, `mimeType`, `sizeBytes`, `checksum`, `version`, `downloadState`, `audioCacheKey`, `coverCacheKey?`, `bytesReceived`, `errorCode?`, `updatedAt` |
| `offline_playlists` | PK `playlistId`; índice `updatedAt` | `name`, `trackIds[]` ordenados, `visibility`, `serverUpdatedAt`, `cachedAt`, `downloadState`, `expectedTrackCount` |
| `download_queue` | PK `id`; índices `trackId`, `state`, `createdAt` | `trackId`, `playlistId?`, `state`, `bytesReceived`, `expectedBytes?`, `attempt`, `errorCode?`, `createdAt`, `updatedAt` |
| `player_state` | PK constante `id = "current"` | `queueEntries[]` (cada una `{ entryId, trackId }`), `currentEntryId?`, `positionMs`, `volume`, `shuffle`, `repeatMode`, `updatedAt` |

Estados de descarga persistidos: `pending | downloading | completed | error`; UI los traduce a Pendiente, Descargando %, Disponible offline y Error. `completed` solo tras checksum y bytes verificados. `download_queue` no duplica una descarga activa por track; descargas repetidas reutilizan recurso completo.

Los bytes de audio y carátula se guardan en Cache API versionada; Dexie mantiene metadata/estado/key. El checksum es SHA-256 de los bytes de audio almacenados. Tamaño usado contabiliza recursos únicos completados y verificados, no tareas parciales; cuota del navegador siempre es estimada.

Los resultados de proveedores externos son efímeros y no se persisten como `Track`, `offline_tracks` ni entradas de cola. Solo un track autorizado del catálogo puede reproducirse o descargarse desde SoundVault.
