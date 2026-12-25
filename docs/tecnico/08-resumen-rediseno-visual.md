# SoundVault — Resumen Maestro para Rediseño Visual Profesional (Handoff IA)

Documento autocontenido con **todas las fases completadas, stack, arquitectura, rutas, componentes, tokens actuales, invariantes técnicos y prompt de arranque** para continuar el rediseño visual profesional de **SoundVault** en otra IA o con un equipo de diseño.

> **Repositorio:** `https://github.com/JhonnyC2004/SoundVault.git` (`main`)
> **Último commit en `origin/main`:** `9c9f860` (más 3 commits locales pendientes de push: `c4a761c`, `d650da5`, `fea6af6`, además de este documento).
> **Licencia / Autoría:** Código 100% original de **SoundVault**. No copiar código GPL-3.0 ni assets de apps de terceros, ni añadir extractores/descargadores de YouTube o Spotify.

---

## 1. ¿Qué es SoundVault?

**SoundVault** es una **PWA full-stack de música sin anuncios**, con streaming de contenido autorizado, reproducción nativa y descargas reales offline (con verificación de checksum), catálogo propio en PostgreSQL, música abierta gratuita desde **Audius** (con descarga MP3 permitida por el artista) y reproductor de música local en el equipo (etiquetas **ID3v2**, carátula embebida y letras `.lrc`).

### Stack Tecnológico Exacto

| Capa | Tecnologías y versiones |
| :--- | :--- |
| **Frontend** | React `19.2`, TypeScript `5.9` (`strict`), Vite `7.3`, Dexie `4.4` (IndexedDB), Cache API, Web Audio API, Zod `4.6`, Vitest `5.1`, Service Worker (`public/sw.js`) |
| **Estilos actuales** | CSS plano (`frontend/src/styles/tokens.css` + `frontend/src/styles.css` — **2,831 líneas**) |
| **Iconografía actual** | SVGs geométricos propios sin librerías externas (`frontend/src/components/Icons.tsx`) |
| **Backend** | Node.js, Express `5.3`, Prisma `6.19`, PostgreSQL `17` (Docker Compose), `argon2`, `jose` (JWT), `busboy`, `file-type`, `music-metadata`, `express-rate-limit`, CSRF double-submit, `origin-guard`, Zod `4.6`, Supertest + Vitest |
| **APIs externas legales** | **Audius** (`api.audius.co/v1`, sin key), **LRCLib** (`lrclib.net`, letras), **Google Translate GTX** (traducción con caché en backend), **YouTube Data API v3 / Spotify Web API** (solo referencia de metadatos opcionales en backend) |
| **CI/CD** | GitHub Actions (`.github/workflows/ci.yml`) con `postgres:17-alpine`, `lint`, `typecheck`, `test` y `build` |

---

## 2. Todas las Fases y Commits Completados

### Base Original (`03ca028` → `3ca9016`)
* **Fundación:** monorepo `frontend/` + `backend/`, TypeScript `strict`, Docker PostgreSQL + `postgres-test` (`tmpfs`), Prisma schema + migración inicial + seed demo CC0 (`10+` pistas).
* **Auth y seguridad:** registro/login JWT en cookie segura, `argon2`, CSRF, `origin-guard`, rate limiting.
* **Catálogo y uploads:** artistas, álbumes, búsqueda paginada por cursor, historial, uploads privados con validación MIME/`file-type`/`music-metadata`, checksum y **streaming HTTP Range (`200`/`206`/`416`)**.
* **PWA y player core:** manifest, Service Worker, `AudioEngine` singleton, `PlayerService`, cola, shuffle Fisher–Yates, repeat, atajos de teclado, Media Session API.
* **Playlists y favoritos:** CRUD con visibilidad `PRIVATE`/`PUBLIC` y roles `EDITOR`/`VIEWER`, reordenamiento atómico con rollback y drag-and-drop accesible, favoritos idempotentes.

### Plan de Evolución Completado (`3121a5c` → `fea6af6`)

| Fase | Commit(s) | Qué quedó implementado |
| :--- | :--- | :--- |
| **Fase 0 — Base Offline & Auth FE** | `3121a5c`, `436ecfe`, `7e9fe8a`, `e1f7e25` | Esquema Dexie (`offline_tracks`, `offline_playlists`, `download_queue`, `player_state`), Cache API, `OfflineStore`, `DownloadsView`, `OfflineDownloadButton`, reconciliación `online`/`offline`, `authStore` en frontend, búsqueda externa opcional de metadatos, scripts `dev` y config Vite. |
| **Fase 1 — Sistema Visual Obsidian Glass** | `88794e3` | Tokens `--sv-*` en `styles/tokens.css`, iconos SVG propios + logo `SoundVaultLogo`, sidebar translúcido, barra tablet de iconos, navegación inferior + mini-player flotante en móvil, toggle **Lista ↔ Cuadrícula** en catálogo, skeletons de carga. |
| **Fase 2 — Reproductor Inmersivo & Audio Pro** | `88794e3`, `08085b6` | `NowPlayingSheet` a pantalla completa (fondo degradado animado GPU, swipe-down para minimizar, swipe izq/der para cambiar pista, `Escape`, pestañas *Portada / Letras / Cola*), paleta dinámica desde RGBA/hash (`artwork-palette.ts`), **Ecualizador Web Audio API de 5 bandas** (`60 Hz – 14 kHz`, 6 presets, preamp, `EqualizerSheet`), **Sleep Timer** (`5–60 min`) con fade-out de 10s, **retry/resume** con backoff exponencial (`stream-retry.ts`). |
| **Fase 3 — Letras Sincronizadas a 60 fps** | `48e6233`, `190b8ba`, `cd45536` | Modelo Prisma `TrackLyrics` + migración `20261225000000_track_lyrics`, endpoints `GET/PUT/DELETE /api/tracks/:trackId/lyrics` con caché + lookup opcional a **LRCLib**, parser **PLAIN / LRC (línea y palabra) / TTML** + pausas instrumentales + búsqueda binaria, `LyricsView` a 60 fps (`requestAnimationFrame` + CSS custom prop `--sv-word-progress` sin re-renders por frame, blur progresivo, auto-scroll con botón *Sincronizar*, offset `-0.1s/+0.1s`), `LyricsEditorSheet` y `LyricsShareSheet` (exportación PNG `1080×1080` vía `<canvas>` + Web Share API). |
| **Fase 4 — Descubrimiento, Artistas, Importador & Local** | `b8ef8f2`, `a1042b0`, `864ae44`, `a03ca69` | Endpoints `GET /api/discover` (Mix Diario determinista + *Porque escuchas a `<Artista>`*) y `GET /api/tracks/:trackId/radio`, `DiscoverSection`, `ArtistView` y `AlbumView` con encabezados Hero y respaldo offline, agrupación de álbumes offline (`offline-albums.ts`), historial de **12 búsquedas** en `SearchView`, importador de metadata CSV/JSON/TXT con matching contra catálogo autorizado (`/import`), reproductor de **música local** (`/local`) con parser binario **ID3v2.3/v2.4** propio (`TIT2`, `TPE1`, `TALB`, `USLT`, `APIC` portada embebida) y archivos `.lrc` emparejados. |
| **Fase 5 — Storage Adapter, CI/CD & Docs Nativos** | `5a09573`, `b104724`, `7152801` | Fábrica `storage-factory.ts` (`AUDIO_STORAGE_PROVIDER=local|s3`), `GET /api/health` y `GET /api/meta/version`, workflow `.github/workflows/ci.yml`, guía `07-empaquetado-nativo.md` (Capacitor Android/iOS, Tauri v2 escritorio, S3/R2). |
| **Extra — Audius Nativo (sin embeds YT)** | `4f9e4a9` *(reemplazado)*, `4a7f540`, `3ea1704`, `b3ce442`, `cdf9b41`, `9c9f860` | Se probaron embeds YT/Spotify y luego se **eliminaron por completo** a petición del usuario. Reemplazados por **Audius** (`GET /api/audius/search`, `/trending`, `/tracks/:id/stream`, `/tracks/:id/download` solo cuando `is_downloadable: true`). Reproducción unificada directo en `BottomPlayer` + `NowPlayingSheet` (portada HD real, cola Audius, botón `↓ MP3`, ecualizador conectado). Corrección de Service Worker (`sw.js` v2, desregistrado en dev) y slider móvil al 100% de ancho. |
| **Pulido Final Web *(commits locales)*** | `c4a761c`, `d650da5`, `fea6af6` | **Traducción de letras** (`GET /api/tracks/:trackId/lyrics/translate?lang=...` con caché + selector de idioma en `LyricsView`), **Crossfade equal-power** (`1–12s`, `crossfade.ts` dentro de `EqualizerSheet` y conectado a `AudiusPlayer`), **Feedback y Soporte** (`POST /api/feedback` + `FeedbackModal` desde el sidebar). |

---

## 3. Mapa de Rutas de la App

| Ruta | Componente | Notas |
| :--- | :--- | :--- |
| `/` | `TrackCatalog` (`App.tsx`) + `DiscoverSection` + `RecentHistory` | Mix Diario, *Porque escuchas a*, botón *Iniciar radio*, catálogo Lista/Cuadrícula, fallback offline con álbumes agrupados |
| `/search` | `SearchView.tsx` | Pestañas **`Audius · Gratis y descarga`** (default, tendencias + búsqueda + filtro *Solo descargables*) y **`Catálogo SoundVault`** + historial de 12 chips |
| `/library` | `LibraryView` (`PlaylistViews.tsx`) + atajos `/import` y `/local` | Playlists propias/compartidas + creación |
| `/playlists/:playlistId` | `PlaylistDetailView` (`PlaylistViews.tsx`) | Reordenamiento drag-and-drop/teclado, miembros EDITOR/VIEWER, descarga completa de playlist |
| `/favorites` | `FavoritesView.tsx` | Favoritos paginados |
| `/downloads` | `DownloadsView.tsx` | Cola, descargando, disponibles offline, errores, cuota `navigator.storage.estimate()` |
| `/artists/:artistId` | `ArtistView.tsx` | Encabezado Hero dinámico, canciones, discografía, respaldo offline |
| `/albums/:albumId` | `AlbumView.tsx` | Encabezado Hero con portada, Play all, pistas, respaldo offline |
| `/import` | `PlaylistImportView.tsx` | Importa CSV/JSON/TXT de metadata → matching contra catálogo autorizado |
| `/local` | `LocalAudioView.tsx` | Audio local MP3/FLAC/WAV/M4A/OGG + etiquetas ID3v2 + portada embebida + letras `.lrc` sincronizadas |
| `/login` | Placeholder actual | **Oportunidad visual:** actualmente muestra pantalla pendiente; el `authService` y `authStore` ya existen en `frontend/src/services/auth-service.ts` y `stores/authStore.ts` |

---

## 4. Estructura de Archivos Clave del Frontend (`frontend/src/`)

* **Entrada y shell:** `main-view.tsx`, `App.tsx`, `styles/tokens.css`, `styles.css`
* **Audio (singletons fuera de React):**
  * `audio/audio-engine.ts` (`HTMLAudioElement` del catálogo)
  * `audio/audius-player.ts` (singleton en `globalThis.__soundvaultAudiusPlayer`, elevado a `App.tsx`)
  * `audio/local-file-player.ts` (`HTMLAudioElement` para `/local`)
  * `audio/equalizer.ts` (grafo Web Audio API 5 bandas + presets + persistencia)
  * `audio/crossfade.ts` (curva equal-power + persistencia)
  * `audio/stream-retry.ts` (backoff exponencial)
* **Stores (`useSyncExternalStore`):** `playerStore.ts`, `offlineStore.ts`, `authStore.ts`, `equalizerStore.ts`
* **Componentes (`components/`):** `Icons.tsx`, `NowPlayingSheet.tsx`, `EqualizerSheet.tsx`, `LyricsView.tsx`, `LyricsEditorSheet.tsx`, `LyricsShareSheet.tsx`, `FeedbackModal.tsx`, `DiscoverSection.tsx`, `ArtistView.tsx`, `AlbumView.tsx`, `SearchView.tsx`, `TrackRow.tsx`, `PlaylistViews.tsx`, `FavoritesView.tsx`, `DownloadsView.tsx`, `OfflineDownloadButton.tsx`, `PlaylistImportView.tsx`, `LocalAudioView.tsx`, `RecentHistory.tsx`, `RouteLink.tsx`
* **Servicios & Utilidades:** `api-client.ts`, `audius-service.ts`, `auth-service.ts`, `catalog-service.ts`, `favorite-service.ts`, `history-service.ts`, `lyrics-service.ts`, `lyrics-parser.ts`, `offline-storage.ts`, `offline-search.ts`, `playlist-service.ts`, `playlist-importer.ts`, `playlist-order.ts`, `search-service.ts`, `external-search-service.ts`, `audio-source-resolver.ts`, `media-session.ts`, `keyboard-shortcuts.ts`, `utils/artwork-palette.ts`, `utils/local-metadata.ts`, `utils/offline-albums.ts`, `utils/search-history.ts`

---

## 5. Tokens de Diseño Actuales (`frontend/src/styles/tokens.css`)

* `--sv-bg`: `#05070b` | `--sv-bg-elevated`: `#0b1019`
* `--sv-surface`: `rgb(16 22 34 / 72%)` | `--sv-surface-solid`: `#101622` | `--sv-surface-raised`: `rgb(27 36 51 / 84%)`
* `--sv-border`: `rgb(255 255 255 / 9%)` | `--sv-border-strong`: `rgb(255 255 255 / 16%)`
* `--sv-text`: `#f4f7fb` | `--sv-text-muted`: `#9aa6b8` | `--sv-text-subtle`: `#6f7d91`
* `--sv-accent`: `#1db954` | `--sv-accent-bright`: `#34e874` | `--sv-accent-glow`: `rgb(29 185 84 / 28%)`
* `--sv-danger`: `#ff6b75` | `--sv-focus`: `#7ccbff`
* `--sv-glass-blur`: `blur(24px) saturate(160%)`
* `--sv-sidebar-width`: `244px` | `--sv-panel-width`: `340px` | `--sv-player-height`: `92px` | `--sv-mobile-nav-height`: `66px`

*(Existen alias `--color-*` por compatibilidad hacia atrás.)*

---

## 6. Invariantes Técnicos (NO romper durante el rediseño)

1. **Separación de capas:** componentes React nunca llaman `fetch`, Dexie, Cache API ni manipulan `HTMLAudioElement` directamente.
2. **Única fuente de verdad de reproducción:** `audiusState` vive elevado en `App.tsx` y `getAudiusPlayer()` reside en `globalThis.__soundvaultAudiusPlayer` para evitar desincronización con Vite HMR.
3. **Service Worker (`public/sw.js`):** solo se registra en `import.meta.env.PROD`; en desarrollo se desregistra y limpia cachés para no mezclar chunks de React.
4. **Accesibilidad y movimiento:** mantener contraste WCAG AA (`>= 4.5:1`), targets táctiles `>= 44×44 px`, `aria-label`s / roles ARIA, navegación por teclado y `@media (prefers-reduced-motion: reduce)`.
5. **Calidad obligatoria:** al cerrar cada cambio ejecutar `npm run lint`, `npm run typecheck`, `npm test` (requiere Docker `postgres-test` para integración backend) y `npm run build --workspace @soundvault/frontend`.
6. **Legalidad:** no extraer audio de YouTube/Spotify ni copiar código/SVGs GPL-3.0 de terceros.

---

## 7. Oportunidades Clave para el Rediseño Visual Profesional

Áreas concretas con mayor impacto visual y técnico para atacar en la siguiente iteración:

1. **Modularizar `frontend/src/styles.css` (2,831 líneas):** dividir por dominio (layout, player, lyrics, views, modals) o migrar a CSS Modules / Tailwind v4 manteniendo tokens `--sv-*`.
2. **Pantalla de `/login` y perfil de usuario real:** hoy `/login` es un placeholder; diseñar una vista de acceso/registro y perfil conectada al `authService` existente.
3. **`NowPlayingSheet` en escritorio (widescreen):** actualmente usa `max-width: 560px` centrado; en pantallas grandes (`>= 1024px`) luce brutal un **layout de 2 columnas** (izquierda: portada protagonista + controles; derecha: letras sincronizadas a 60 fps o cola en vivo, estilo Apple Music Desktop).
4. **Sistema tipográfico y espaciado editorial:** cargar una fuente moderna (`Inter` / `Plus Jakarta Sans` / `Space Grotesk` para display) con pesos calibrados, mejor ritmo vertical y cards con aspect-ratio/hover refinado.
5. **Menú contextual unificado (`TrackContextMenu`) con `backdrop-filter: blur()`** y acciones rápidas en filas de catálogo/Audius/playlists (Reproducir a continuación, Añadir a cola, Añadir a playlist, Ir al artista, Descargar, Compartir).
6. **Fallback elegante para portadas rotas** (ej. cuando un nodo espejo de Audius no responde, reemplazar el ícono de imagen rota con un `onError` que muestre el gradiente + disco).
7. **Micro-animaciones y transiciones:** *View Transitions API* entre rutas, transición *shared-element* del mini-player hacia `NowPlayingSheet`, animaciones de barras de ecualizador en la pista activa.
8. **Code-splitting:** el bundle JS principal está en `~889 kB` (`dist/assets/index-*.js`); usar `React.lazy` + `Suspense` para rutas pesadas (`/import`, `/local`, `NowPlayingSheet`, `EqualizerSheet`, `LyricsShareSheet`).
9. **Integrar letras y favorito/playlist en pistas Audius:** opcionalmente conectar `LRCLib` por `(title, artist)` también cuando suena una pista Audius.
10. **Mejorar `TrackRow` y `SearchView` en móvil:** optimizar densidad de botones (`Escuchar` + `Descargar` sin saturar filas estrechas).

---

## 8. Comandos Rápidos y Estado de Servicios

```powershell
# Levantar PostgreSQL (dev y test)
docker compose --profile test up -d --wait postgres postgres-test

# Migraciones (dev)
npm run db:deploy --workspace @soundvault/backend

# Calidad completa
npm run lint
npm run typecheck
npm test          # Frontend (26 archivos, 68 tests) + Backend (14+ archivos, 54+ tests)
npm run build --workspace @soundvault/backend
npm run build --workspace @soundvault/frontend

# Desarrollo local
npm run start --workspace @soundvault/backend   # http://localhost:3000
npm run dev --workspace @soundvault/frontend    # http://localhost:5173
```

---

## 9. Prompt Listo para Copiar y Pegar en la Otra IA

```text
Actúa como un Senior Product Designer + Staff Frontend Engineer especializado en apps musicales de estética premium (nivel Apple Music / Tidal / Spotify Desktop, pero con identidad propia de SoundVault).

Lee primero `docs/tecnico/08-resumen-rediseno-visual.md` y `frontend/src/styles/tokens.css`.
Tu objetivo es llevar el diseño visual de SoundVault al siguiente nivel profesional SIN romper ninguno de los invariantes técnicos ni tests existentes.

Prioridades de rediseño:
1. Mantener el esquema oscuro obsidian glass con acento propio (puedes refinar la paleta y tipografía manteniendo contraste WCAG AA >= 4.5:1).
2. Rediseñar `NowPlayingSheet` con layout widescreen de 2 columnas en escritorio (portada + controles a la izquierda, letras sincronizadas 60 fps o cola a la derecha) y mantener el gesto swipe-down en móvil.
3. Unificar la experiencia de `BottomPlayer`, `Sidebar`, `Home` (`DiscoverSection`), `SearchView` (Audius + Catálogo), `ArtistView`, `AlbumView`, `LibraryView`, `DownloadsView`, `LocalAudioView` y diseñar una pantalla real de `/login` usando `authService`/`authStore`.
4. Añadir `onError` fallback elegante para portadas externas rotas de Audius, mejorar la densidad móvil de las filas (`TrackRow`) y crear un `TrackContextMenu` con blur.
5. Modularizar `frontend/src/styles.css` (2,831 líneas) en archivos CSS limpios por dominio y aplicar code-splitting con `React.lazy` donde aporte.

Reglas estrictas:
- No rompas los invariantes: React nunca llama `fetch`, Dexie ni manipula `HTMLAudioElement` directamente; respeta `audiusState` elevado en `App.tsx` y `sw.js` solo en PROD.
- No agregues extractores/descargadores de YouTube o Spotify ni copies assets GPL-3.0.
- Entrega los cambios por módulos/commits atómicos verificando `npm run lint`, `npm run typecheck`, `npm test` (frontend) y `npm run build --workspace @soundvault/frontend`.
```
