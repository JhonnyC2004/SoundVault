# Guía de Empaquetado Nativo y Almacenamiento en la Nube (Fase 5)

Esta guía documenta cómo llevar el frontend React/Vite existente de **SoundVault** a plataformas nativas (**Android/iOS** y **escritorio Windows/Linux/macOS**) y cómo conectar un almacenamiento de audio **S3 / Cloudflare R2**, sin reescribir la arquitectura actual.

---

## 1. Android / iOS con Capacitor

Usa **Capacitor** cuando necesites reproducción real en segundo plano, controles nativos de pantalla de bloqueo, descargas persistentes fuera de la cuota del navegador y empaquetado `.apk` / `.ipa`.

### Pasos de configuración inicial
```bash
cd frontend
npm install @capacitor/core @capacitor/cli
npx cap init SoundVault com.soundvault.app --web-dir=dist
npm run build
npm install @capacitor/android @capacitor/ios
npx cap add android
npx cap add ios
npx cap sync
```

### Checklist antes de publicar
- Configura `VITE_API_BASE_URL` apuntando a tu dominio HTTPS de producción (evita `http://localhost`).
- Añade `CORS_ORIGIN` correspondiente (`capacitor://localhost` o `https://localhost`) en el entorno del backend.
- Para **Foreground Service** y controles de notificación nativos, integra un plugin de audio en segundo plano y mantén el contrato `PlayerService` desacoplado de las vistas.
- Para **haptics** nativos en controles de reproductor, reemplaza `navigator.vibrate` por `@capacitor/haptics`.

---

## 2. Escritorio (Windows, Linux, macOS) con Tauri v2

Usa **Tauri v2** para instaladores ligeros (`.exe`/`.msi`, `.deb`/`.AppImage`, `.dmg`) reutilizando el mismo `frontend/dist`.

### Pasos de configuración inicial
```bash
cd frontend
npm install -D @tauri-apps/cli
npx tauri init
```
Valores recomendados en `tauri.conf.json`:
- `build.frontendDist`: `../dist`
- `build.devUrl`: `http://localhost:5173`
- `build.beforeDevCommand`: `npm run dev`
- `build.beforeBuildCommand`: `npm run build`

### Capacidades recomendadas en escritorio
- **System Tray** (minimizar a bandeja manteniendo música activa).
- **Atajos globales** (`Play/Pause`, `Next`, `Prev`) con `@tauri-apps/plugin-global-shortcut`.
- **Auto-updater** verificando tu endpoint `GET /api/meta/version` o GitHub Releases.

---

## 3. Almacenamiento en la Nube (S3 / Cloudflare R2)

El backend ya expone la fábrica `createAudioStorage(...)` en `backend/src/storage/storage-factory.ts` y la variable `AUDIO_STORAGE_PROVIDER` (`local` | `s3`) en `env-schema.ts`.

### Para activar S3 o Cloudflare R2 en producción
1. Instala `@aws-sdk/client-s3` únicamente en `backend/`.
2. Implementa `S3AudioStorage implements AudioStorage` soportando:
   - `write(storageKey, source, mimeType)` con `PutObjectCommand` (o multipart upload).
   - `read(storageKey, range?)` con `GetObjectCommand` pasando `Range: bytes=${start}-${end}`.
   - `getMetadata(storageKey)` con `HeadObjectCommand`.
   - `delete(storageKey)` con `DeleteObjectCommand`.
3. Registra el adaptador en `createAudioStorage(configuration, s3AdapterFactory)` dentro de `backend/src/app.ts`.
4. Mantén el bucket **privado** (sin lectura pública) para respetar el control de acceso por track y sesión.

---

## 4. Despliegue de Base de Datos y Salud

- Aplica siempre las migraciones pendientes al desplegar:
  ```bash
  npm run db:deploy --workspace @soundvault/backend
  ```
- Verifica el estado del servicio con:
  - `GET /api/health` → `{ "status": "ok" }`
  - `GET /api/meta/version` → versión activa, proveedor de storage y banderas de funciones (`lyrics`, `discover`, `radio`, `externalSearch`).
