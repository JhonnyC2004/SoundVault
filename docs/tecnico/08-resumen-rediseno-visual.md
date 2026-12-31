# SoundVault — Resumen Maestro de Arquitectura y Diseño (Estado Actual)

Documento autocontenido y actualizado con el estado real de **SoundVault** (`main`, tras la ronda **Editorial Dark Hi-Fi**, empaquetado **Capacitor 9** y **APK Android verde** en GitHub Actions).

> **Repositorio:** `https://github.com/JhonnyC2004/SoundVault.git` (`main`)
> **Licencia / Autoría:** Código 100 % original de **SoundVault**. Fuentes estrictamente legales y autorizadas (`Catálogo SoundVault`, `Audius` con flag `is_downloadable`, y `Música local`).

---

## 1. Stack Tecnológico Exacto

| Capa | Tecnologías y versiones |
| :--- | :--- |
| **Frontend** | React `19.2`, TypeScript `5.9` (`strict`), Vite `7.3`, Dexie `4.4` (IndexedDB), Cache API, Web Audio API, Zod `4.6`, Vitest `5.1`, Service Worker (`public/sw.js` `v4` con precache de JS/CSS/WOFF2/iconos) |
| **Tipografía offline** | **`@fontsource/ibm-plex-sans`** (`400–700`, `latin` + `latin-ext`) y **`@fontsource/newsreader`** (`500–700`, `latin` + `latin-ext`), 14 archivos `.woff2` locales (~282 KB), **0** peticiones a CDN externos |
| **Estilos modulares** | `frontend/src/styles/`: `tokens.css`, `base.css`, `player.css`, `lyrics.css`, `equalizer.css`, `views.css`, `responsive.css` |
| **Iconografía** | SVGs geométricos propios sin librerías externas (`frontend/src/components/Icons.tsx`) + íconos adaptativos y splash `#0C0D10` generados para Android, iOS y PWA |
| **Móvil (Capacitor 9)** | `@capacitor/core`, `@capacitor/app`, `@capacitor/splash-screen`, `@capacitor/status-bar`, proyectos `frontend/android/` y `frontend/ios/` |
| **Backend** | Node.js, Express `5.3`, Prisma `6.19`, PostgreSQL `17`, `argon2`, `jose` (JWT), `busboy`, `file-type`, `music-metadata`, `express-rate-limit`, CSRF double-submit, `origin-guard` multi-origen, Zod `4.6` |
| **CI/CD** | `.github/workflows/ci.yml` + `.github/workflows/android-apk.yml` (Node.js 24, Java 21, Gradle cache, artifact `soundvault-android-apk-*`) |

---

## 2. Tokens de Diseño Reales (`frontend/src/styles/tokens.css`)

Dirección **Editorial Dark Hi-Fi** (carbón/pizarra mate + latón satinado):

* `--sv-bg`: `#0c0d10` | `--sv-bg-elevated`: `#14161b`
* `--sv-bar-bg`: `rgb(16 17 22 / 92%)` | `--sv-surface`: `rgb(22 24 30 / 92%)` | `--sv-surface-solid`: `#181a21` | `--sv-surface-raised`: `#20232b` | `--sv-surface-hover`: `#292d37`
* `--sv-border`: `rgb(242 238 232 / 9%)` | `--sv-border-strong`: `rgb(242 238 232 / 16%)`
* `--sv-text`: `#f2eee8` (**16.81:1** sobre `--sv-bg`) | `--sv-text-muted`: `#a8a29a` (**7.68:1**) | `--sv-text-subtle`: `#97928b` | `--sv-placeholder`: `#948e86`
* `--sv-accent`: `#d4a359` (**8.50:1**) | `--sv-accent-bright`: `#e6bf7e` | `--sv-accent-ink`: `#14110c` (**8.23:1** sobre `--sv-accent`)
* `--sv-danger`: `#e8747c` | `--sv-success`: `#7db892` | `--sv-warning`: `#e0a958` | `--sv-focus`: `#e6bf7e`
* `--sv-font-sans`: `"IBM Plex Sans", ...` | `--sv-font-display`: `"Newsreader", ...`
* Layout: `--sv-sidebar-width: 244px`, `--sv-panel-width: 340px`, `--sv-player-height: 92px`, `--sv-mobile-nav-height: 66px`

---

## 3. Rutas y Funcionalidades Implementadas

| Ruta | Componente | Estado real |
| :--- | :--- | :--- |
| `/` | `TrackCatalog` (`App.tsx`) + `DiscoverSection` + `RecentHistory` | Mix Diario, *Porque escuchas a*, *Iniciar radio*, subtítulo editorial de las 3 fuentes, play reveal en `:hover`, vista Lista/Cuadrícula, fallback offline |
| `/search` | `SearchView.tsx` | Pestañas **Audius** (tendencias, búsqueda, filtro *Solo descargables*, chip `"MP3"` en `<=380px`, Undo al reemplazar cola) y **Catálogo**, historial de 12 chips |
| `/library` | `LibraryView` (`PlaylistViews.tsx`) | Tarjetas con miniaturas ambientales deterministas, filtro rápido por nombre/rol, modal de creación con `isDirty` y `aria-describedby` |
| `/playlists/:playlistId` | `PlaylistDetailView` (`PlaylistViews.tsx`) | Pestañas *Pistas / Gestionar / Miembros*, invitación por **correo electrónico**, reordenamiento drag & drop + `Alt+↑/↓` + menú `⋯`, descarga offline estimada |
| `/favorites` | `FavoritesView.tsx` | Favoritos paginados con *Deshacer* y `pendingIds` |
| `/downloads` | `DownloadsView.tsx` | Cola, descargando, verificadas offline (singular/plural exacto), filtro, cuota del navegador y persistencia |
| `/artists/:artistId` | `ArtistView.tsx` | Hero dinámico, `← Volver` (`44px`), discografía y respaldo offline |
| `/albums/:albumId` | `AlbumView.tsx` | Hero con portada (`<TrackCover />`), `← Volver`, *Reproducir álbum* y respaldo offline |
| `/import` | `PlaylistImportView.tsx` | CSV/JSON/TXT → catálogo autorizado, autoguardado con debounce en `sessionStorage`, botón *Limpiar*, `Reintentar` |
| `/local` | `LocalAudioView.tsx` | Audio local + parser binario ID3v2.3/v2.4 + portada embebida + letras `.lrc` con offset y *Sincronizar* + nota de sesión efímera |
| `/login` | `LoginView.tsx` | **Implementado completo:** tabs *Iniciar sesión / Crear cuenta* WAI-ARIA, foco + `aria-describedby` en errores, `?next=` seguro, vista de cuenta y copia de correo |

---

## 4. Arquitectura de Audio y Componentes Clave

* **Coordinación central (`audio/playback-coordinator.ts`):** exclusividad entre `catalog`, `audius` y `local` + **volumen y silencio maestro unificados (`masterVolume` / `masterMuted`)**.
* **Singletons fuera de React:** `audio-engine.ts`, `audius-player.ts` (en `globalThis`, `retryCurrentTrack`, restauración de `audio.src` en Undo, supresión de abort programático, fade-in/out de Audius), `local-file-player.ts` (`retryCurrentTrack`, deduplicación de lote, revocación diferida para Undo), `equalizer.ts` (5 bandas + presets + preamp + switch WCAG **8.23:1**), `stream-retry.ts`.
* **UI transversal:** `NowPlayingSheet.tsx` (split 2 columnas en escritorio, gestos swipe, letras `fillHeight`, nota inline de alcance), `QueueList.tsx` (cola compartida con `ActionMenu`, `Alt+↑/↓`, `aria-live`, Undo por índice exacto y multipista), `ActionMenu.tsx` (pila popover independiente de modales), `HelpModal.tsx` (5 temas profundos enlazables por evento `sv:open-help`), `ShortcutsModal.tsx`, `TrackCover.tsx` (fallback elegante con `onError`), `ToastHost.tsx` (reachable vía `Tab` con `.skip-link` `inert` en modales).
* **MediaSession:** sincronizada en las 3 fuentes (`metadata`, `playbackState`, `seekto`, `setPositionState` y `forceRefresh()` al volver a `Catálogo`).

---

## 5. Verificación y Estado de Mobile Build

* **Calidad frontend:** `typecheck`, `lint`, **31/31 archivos (87/87 tests)**, `vite build` y `npx cap sync android` en verde.
* **Escaneos Impeccable CLI:** **7/7 en cero absoluto** (`detect` en `src`, `/` `1440×900`, `/` `390×844`, `/search` `390×844`, `/login` `1440×900`; `measure align` en `/` `1440×900` y `/search` `390×844`).
* **Responsive verificado en vivo:** `0` scroll horizontal desde `320×800` hasta `1440×900`; `0` errores de consola.
* **Android APK:** `.github/workflows/android-apk.yml` compilado en verde con **Node.js 24** (run `52899495230`, artifact `soundvault-android-apk-6`, **6.93 MB**).

## 6. Invariantes Técnicos (no romper)

1. Los componentes React nunca llaman `fetch`, Dexie, Cache API ni manipulan `HTMLAudioElement` directamente.
2. `public/sw.js` se registra solo en `import.meta.env.PROD`; en desarrollo se desregistra para evitar mezclas de chunks HMR.
3. Mantener contraste WCAG AA (`>= 4.5:1` texto, `>= 3:1` controles no textuales), targets táctiles `>= 44×44 px` y `prefers-reduced-motion: reduce`.
4. No agregar scraping/descarga de YouTube ni Spotify ni copiar assets de terceros.
