# Compilación Móvil de SoundVault (Capacitor — Android e iOS)

SoundVault está empaquetado con **Capacitor 9** sobre la aplicación web móvil (`frontend/`), manteniendo una única base de código React/TypeScript con fuentes de audio estrictamente legales (catálogo autorizado de SoundVault con bóveda offline verificada, streaming/MP3 autorizados por el artista en Audius y archivos propios en Música local).

---

## 1. Configuración de variables antes de compilar

1. En `E:\Workspace\SoundVault\.env` (o en el entorno de build móvil), apunta `VITE_API_BASE_URL` a la URL pública HTTPS de tu backend de SoundVault (por ejemplo `https://api.tu-dominio.com/api`, o tu IP LAN en pruebas locales):
   ```env
   VITE_API_BASE_URL=https://api.tu-dominio.com/api
   ```
2. En el backend, habilita en `CORS_ORIGIN` tanto tu origen web como los orígenes nativos de Capacitor separados por coma:
   ```env
   CORS_ORIGIN=https://tu-dominio.com,https://localhost,capacitor://localhost
   ```

---

## 2. Compilar para Android (APK / AAB)

### Opción rápida: descargar el APK desde GitHub Actions (sin instalar Android Studio)
El repositorio incluye el workflow automático [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml):
1. En cada push a `main` que modifique `frontend/` (o ejecutándolo manualmente desde la pestaña **Actions → Android APK → Run workflow**), GitHub compila `soundvault-debug-<n>.apk`.
2. Para apuntar el APK a tu servidor backend público, define la variable `VITE_API_BASE_URL` en **Settings → Secrets and variables → Actions → Variables** (o ingrésala directamente al pulsar **Run workflow**).
3. Abre la ejecución completada en **Actions**, descarga el artefacto `soundvault-android-apk-<n>` e instala el `.apk` en tu dispositivo Android.

### Requisitos previos (compilación local en Android Studio)
- **Node.js 22+** y **npm 10+**
- **JDK 21** (incluido con Android Studio)
- **Android Studio** con Android SDK Platform 37 y Build-Tools instalados

### Pasos
```bash
# 1. Compilar el frontend y sincronizar los assets + plugins en frontend/android
npm run cap:sync:android --workspace @soundvault/frontend

# 2. Abrir el proyecto nativo en Android Studio
npm run mobile:android
```

Dentro de **Android Studio**:
- Para probar en dispositivo/emulador: pulsa **Run ▶**.
- Para generar un APK de depuración por terminal (con `JAVA_HOME` y `ANDROID_HOME` configurados):
  ```bash
  cd frontend/android
  ./gradlew assembleDebug
  ```
- Para publicar en Google Play: **Build → Generate Signed App Bundle / APK → Android App Bundle (`.aab`)**.

---

## 3. Compilar para iOS (IPA / TestFlight / App Store)

### Requisitos previos
- **macOS** con **Xcode 16+** instalado
- **Node.js 22+** y **npm 10+**

### Pasos (ejecutar en macOS)
```bash
# 1. Instalar dependencias del monorepo
npm install

# 2. Compilar el frontend y sincronizar assets + plugins Swift Package Manager en frontend/ios
npm run cap:sync:ios --workspace @soundvault/frontend

# 3. Abrir el proyecto en Xcode
npm run mobile:ios
```

Dentro de **Xcode**:
1. Selecciona el target **App** → pestaña **Signing & Capabilities** y elige tu equipo de desarrollo (Apple Developer Team).
2. Verifica que **Background Modes → Audio, AirPlay, and Picture in Picture** esté activo (ya viene declarado en `Info.plist` bajo `UIBackgroundModes: ["audio"]`).
3. Ejecuta en simulador o dispositivo físico con **Run ▶**, o empaqueta mediante **Product → Archive**.

> **Nota sobre Windows:** El proyecto `frontend/ios/` ya está generado y configurado (`Info.plist`, `capacitor.config.ts` y `CapApp-SPM`), pero la creación de symlinks SPM de iOS y la compilación de `.ipa` requieren ejecutarse en macOS con `npm run cap:sync:ios --workspace @soundvault/frontend`.

---

## 4. Integraciones nativas incluidas

- **`@capacitor/status-bar`:** barra de estado oscura (`#0c0d10`) alineada con la estética *Editorial Dark Hi-Fi*.
- **`@capacitor/splash-screen`:** pantalla de arranque oscura con ocultación limpia tras hidratar la app.
- **`@capacitor/app`:** manejo del botón físico **Atrás** en Android (cierra modales abiertos con `Escape`, navega atrás en el historial o minimiza la app sin cerrarla abruptamente).
- **Audio y offline:** desactiva el registro de Service Worker redundante dentro del WebView nativo manteniendo IndexedDB/Dexie para la bóveda offline verificada y el soporte `MediaSession`.
- **Íconos y pantallas splash personalizados:** generados desde `frontend/scripts/generate-brand-assets.mjs` hacia `frontend/assets/`, `frontend/android/app/src/main/res/`, `frontend/ios/App/App/Assets.xcassets/` y `frontend/public/icons/`. Para regenerarlos tras cambiar el diseño, ejecuta `npm run cap:assets --workspace @soundvault/frontend`.
