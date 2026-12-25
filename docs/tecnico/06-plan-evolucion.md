# Plan de Evolución de SoundVault (Nivel Producto & Estilo Inmersivo)

> **Principio rector:** Este plan replica **capacidades, patrones de UX e identidad visual oscura minimalista** con **código 100% propio en el stack de SoundVault** (React 19 + TypeScript + Vite + Dexie + Express 5 + Prisma + PostgreSQL). **No se copia código GPL-3.0**, **no se reutilizan logotipos/SVGs de Apolo ni Software Escobedo** y **se respeta el principio legal de SoundVault**: no extraer audio de servicios de terceros.

---

## 1. Mapa de Fases y Dependencias

```mermaid
flowchart LR
    F0["Fase 0: Cierre Base (T-17 a T-21)"] --> F1["Fase 1: Sistema Visual SoundVault"]
    F1 --> F2["Fase 2: Reproductor Inmersivo y Audio Pro"]
    F2 --> F3["Fase 3: Letras Sincronizadas 60 fps"]
    F1 --> F4["Fase 4: Descubrimiento, Perfiles y Playlists"]
    F3 --> F5["Fase 5: Nativo, S3 y CI/CD"]
    F4 --> F5
```

| Fase | Objetivo principal | Estado actual | Entregable verificable |
| :--- | :--- | :--- | :--- |
| **Fase 0** | Cerrar base offline y búsqueda externa | **Hecho** (`3121a5c`, `436ecfe`, `7e9fe8a`) | Descargas offline reales con checksum y búsqueda externa oficial |
| **Fase 1** | Identidad visual oscura, glassmorphism y navegación fluida | **Hecho** (`88794e3`) | Design system propio + shell móvil/escritorio pulido |
| **Fase 2** | Now Playing inmersivo, paleta dinámica, EQ y resiliencia | **Hecho** (`88794e3`, `08085b6`) | Reproductor pantalla completa + EQ Web Audio + retry/resume + fade-out |
| **Fase 3** | Letras sincronizadas LRC/TTML a 60 fps + editor + compartir | **Hecho** (`48e6233`, `190b8ba`, `cd45536`) | Letras con blur progresivo, offset, editor y tarjeta PNG compartible |
| **Fase 4** | Mixes, vistas ricas de artista/álbum, importador y audio local | **Hecho** (`b8ef8f2`, `a1042b0`, `864ae44`) | Home personalizada + artistas/álbumes Hero + importador CSV/JSON + audio local |
| **Fase 5** | Segundo plano nativo (Capacitor/Tauri), S3/R2 y CI/CD | **Base lista** (CI, `storage-factory`, `/api/meta/version`, guía nativa) | Pipeline GitHub Actions + adapter S3/R2 + guía Capacitor/Tauri v2 |

---

## 2. Fase 0 — Cierre de la Base Offline y Búsqueda Externa

Antes de añadir capas visuales o nuevas funciones, verificar y cerrar los pendientes actuales de [05-backlog-fases.md](./05-backlog-fases.md):

| ID | Tarea | Capas afectadas | Criterio de aceptación |
| :--- | :--- | :--- | :--- |
| **SV-01** (`T-21`) | Finalizar búsqueda externa de metadatos (YouTube Data API / Spotify Web API oficiales) | `backend/src/services/external-search-service.ts`, `frontend/src/components/SearchView.tsx` | Validación Zod estricta, estado por proveedor (`ready`/`not_configured`/`unavailable`), sin envío al reproductor ni descargas |
| **SV-02** (`T-17`) | Estado de red (`online`/`offline`), reconciliación al reconectar y `player_state` persistente | `frontend/src/audio/`, `frontend/src/services/offline-storage.ts`, `stores/` | Al recargar o perder red no se pierde la cola ni se reinicia una pista local |
| **SV-03** (`T-18`) | Descarga individual por bloques con progreso real y verificación de checksum en Dexie + Cache API | `frontend/src/services/offline-storage.ts`, `DownloadsView.tsx` | Estados `pending`/`downloading`/`completed`/`error`; bytes parciales nunca reproducibles; progreso en vivo |
| **SV-04** (`T-19`) | Descarga de playlist completa (máx. 2 concurrentes), cuota estimada y gestor de espacio | `offlineStore.ts`, `DownloadsView.tsx` | Reintento ante fallo parcial, uso de `navigator.storage.estimate()` / `persist()`, liberación manual de espacio |
| **SV-05** (`T-20`) | Regresión completa de historias `HU-01`–`HU-14` | `frontend/` y `backend/` tests | `npm run lint`, `npm run typecheck`, `npm test` en verde |

---

## 3. Fase 1 — Sistema Visual Propio de SoundVault (Estética Inmersiva)

Mantener la elegancia oscura estilo reproductor premium, pero con **la firma visual de SoundVault**:

### Tokens de diseño propuestos (`frontend/src/styles/tokens.css`)
| Token | Propuesta SoundVault | Referencia de estilo |
| :--- | :--- | :--- |
| `--sv-bg` | `#05070B` (negro obsidiana profundo) | Fondo puro oscuro de alto contraste |
| `--sv-surface` | `rgba(16, 22, 34, 0.72)` + `backdrop-filter: blur(24px) saturate(160%)` | Glassmorphism translúcido |
| `--sv-surface-elevated` | `rgba(27, 36, 51, 0.82)` | Tarjetas, menús contextuales y sheets |
| `--sv-accent` | `#1DB954` (esmeralda SoundVault, personalizable) | Acento propio |
| `--sv-accent-glow` | `rgba(29, 185, 84, 0.28)` | Resplandor sutil en controles activos |
| `--sv-text` / `--sv-muted` | `#F4F7FB` / `#9AA6B8` | Contraste WCAG AA >= 4.5:1 |

### Tareas de la Fase 1
1. **SV-10 — Tokens CSS, tipografía e iconos propios.**
2. **SV-11 — Shell adaptativo móvil/tablet/escritorio** (sidebar translúcido colapsable, mini-player flotante en móvil con targets >= 44×44 px).
3. **SV-12 — Micro-interacciones, transiciones, menú contextual con blur, alternancia Lista ↔ Cuadrícula, gestos táctiles y skeletons.**

---

## 4. Fase 2 — Reproductor Inmersivo y Motor de Audio Avanzado

1. **SV-20 — Vista `Now Playing` a pantalla completa** (transición fluida desde mini-player, carrusel swipe, modos Portada/Letras/Cola, barra interactiva con buffer y háptica).
2. **SV-21 — Paleta dinámica desde portada (`artwork-palette.ts`)** (extracción vía `<canvas>` offscreen, caché, degradado animado GPU pausable con `prefers-reduced-motion`).
3. **SV-22 — Ecualizador con Web Audio API (`AudioGraph`)** (`BiquadFilterNode` 5–10 bandas, `GainNode`, presets, persistencia y manejo CORS).
4. **SV-23 — Sleep Timer con fade-out y recuperación inteligente de stream** (reintento exponencial reanudando en el segundo exacto; crossfade opcional).

---

## 5. Fase 3 — Letras Sincronizadas a 60 fps

1. **SV-30 — Modelo `TrackLyrics` en Prisma + API REST con caché en Postgres** (consulta `LRCLib` + edición manual autorizada).
2. **SV-31 — Parser y sincronizador LRC/TTML (`lyrics-parser.ts`)** con tests unitarios.
3. **SV-32 — Vista `LyricsView` a 60 fps** (`requestAnimationFrame` + CSS custom properties sin `setState` por frame, blur progresivo, auto-scroll inteligente, puntos instrumentales, offset `-0.1s` / `+0.1s`, traducción).
4. **SV-33 — Editor manual (`CustomLyricsEditorSheet`) y exportación de tarjeta (`LyricsShareSheet`)** vía `<canvas>` y Web Share API.

---

## 6. Fase 4 — Descubrimiento, Artistas, Perfiles e Importadores

1. **SV-40 — Inicio personalizado y Mixes diarios (`recommendations-service.ts`)** + Home offline con tarjetas de playlists/álbumes/descargas.
2. **SV-41 — Vistas enriquecidas `ArtistView` (Hero + degradado) y `OfflineAlbumView`.**
3. **SV-42 — Búsqueda mejorada con historial de 12 búsquedas + Autoplay/Radio automática.**
4. **SV-43 — Importador de metadata de playlists (Spotify / Apple Music)** + `track-matcher.ts` propio contra el catálogo autorizado.
5. **SV-44 — Reproducción de audio local del dispositivo** (File System Access API / `<input type="file">`).

---

## 7. Fase 5 — Plataforma Nativa, Almacenamiento en la Nube y CI/CD

1. **SV-50 — Empaquetado nativo con Capacitor (Android/iOS) y/o Tauri v2 (Escritorio).**
2. **SV-51 — Adaptador `AudioStorage` para S3 / Cloudflare R2.**
3. **SV-52 — Observabilidad opcional, feedback y aviso de nueva versión.**
4. **SV-53 — CI/CD en GitHub Actions** (`lint`, `typecheck`, `test`, `build` con `postgres-test`).

---

## 8. Checklist de Calidad e Higiene Legal

- [ ] Código 100% original en SoundVault (sin copiar ni traducir archivos GPL-3.0 de terceros).
- [ ] Assets e identidad propios (logo, favicon, SVGs, nombre y textos de SoundVault).
- [ ] Solo audio autorizado (sin scrapers de InnerTube ni extracción de audio de terceros).
- [ ] Invariantes respetados (`React → stores → services → API`; `routes → validators → controllers → services → repositories → Prisma`).
- [ ] `npm run lint`, `npm run typecheck` y `npm test` en verde al cerrar cada fase.
