# SoundVault — Reglas de Arquitectura y Desarrollo

Reglas técnicas y de calidad para desarrollar SoundVault.

## 1. Principios de ingeniería

- **Desarrollo guiado por especificaciones:** Antes de implementar una funcionalidad, verifica los contratos en `docs/tecnico/`: modelo de datos, endpoints de API, estados del reproductor y esquema de IndexedDB.
- **Separación estricta de responsabilidades:** La UI no debe llamar directamente a `fetch` ni manipular IndexedDB o `HTMLAudioElement` dentro de componentes visuales.
- **Tipado estricto:** Usa TypeScript con `strict` activado en el frontend y valida con Zod cada entrada de API y respuesta crítica.

## 2. Arquitectura frontend (`frontend/`)

- **Estado del reproductor (`stores/playerStore.ts`):** El motor de audio debe vivir fuera del árbol de componentes React, como singleton o servicio desacoplado. Cambiar de vista o pestaña no debe cortar ni reiniciar la reproducción.
- **Capa offline (`services/offlineStorage.ts`):** Gestiona todas las descargas de audio, carátulas y metadata para el modo sin conexión mediante IndexedDB (Dexie) y Cache API. Registra el estado (`pending`, `downloading`, `completed`, `error`), el tamaño en bytes y el checksum o versión.
- **Detección de red:** Detecta `navigator.onLine` y los fallos de red para cambiar transparentemente al catálogo descargado, sin pantallas rotas ni bloqueos.
- **Integración nativa:** Implementa `navigator.mediaSession` para los controles multimedia del sistema operativo y atajos de teclado globales (`Space`, flechas, `M`, `L`). Ignora los eventos cuando el foco esté dentro de un `<input>` o `<textarea>`.

## 3. Arquitectura backend (`backend/`)

- **Estructura en capas:** `routes` → `validators (Zod)` → `controllers` → `services` → `repositories (Prisma)`.
- **Streaming eficiente:** `GET /api/tracks/:id/stream` debe admitir cabeceras HTTP `Range` y responder con `206 Partial Content`, `Accept-Ranges: bytes` y `Content-Range`, para permitir seeking instantáneo y descargas confiables.
- **Seguridad:** Usa autenticación JWT, hashing seguro de contraseñas y rate limiting en autenticación y uploads. Sanitiza nombres de archivo y valida estrictamente los MIME types de audio permitidos: `audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/wav` y `audio/flac`.

## 4. Diseño UI/UX y rendimiento

- **Estética:** Usa un tema oscuro profundo (`#0B0F17` / `#121826`), alto contraste, tipografía limpia y transiciones suaves de `180ms–220ms`, respetando `prefers-reduced-motion`.
- **Listas largas:** Virtualiza o pagina catálogos y playlists grandes para mantener 60 FPS constantes.
- **Sin anuncios ni fricciones:** No muestres banners promocionales ni interrumpas la cola de reproducción.

## 5. Calidad, pruebas y entregables

- Toda regla de negocio crítica debe contar con pruebas unitarias y de integración con Vitest. Esto incluye la cola de reproducción, shuffle sin repetición inmediata, cálculos de almacenamiento offline, permisos de playlists y streaming parcial.
- Una fase no se considera cerrada hasta que pasen `npm run lint`, `npm run typecheck` y `npm test`.
