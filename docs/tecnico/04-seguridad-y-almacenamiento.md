# SoundVault — Seguridad y almacenamiento

Controles de seguridad y políticas de almacenamiento del proyecto SoundVault.

## Autenticación y autorización

- JWT firmado con clave aleatoria de entorno, algoritmo fijo permitido, expiración y claims mínimos (`sub`, `iat`, `exp`). Rechazar algoritmo/issuer/audience inválidos; rotar secretos mediante procedimiento operativo.
- Sesión transportada en cookie `HttpOnly`, `Secure` en producción, `SameSite=Lax` (o más estricto compatible), `Path=/api`; nunca incluir JWT en URL ni logs.
- Métodos mutables requieren token CSRF sincronizado (`X-CSRF-Token`) más validación `Origin`/CORS de allowlist. No permitir `Access-Control-Allow-Origin: *` con credenciales.
- Contraseña con algoritmo adaptativo moderno (Argon2id preferido) y sal única; no almacenar contraseña reversible. Mensaje de login no distingue email inexistente de clave incorrecta.
- Valida ownership/rol en cada lectura privada, mutación, stream y descarga. Playlist pública no amplía permiso de Track privado.
- Rate limit configurable por IP/cuenta para registro, login, CSRF y upload; `429` con `Retry-After`. No bloquear de forma global por fallo de almacenamiento.

## Validación de archivos y uploads

Allowlist de audio: `audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/wav`, `audio/flac`. Verificar magic bytes/contenido real y MIME detectado en servidor; el header/nombre del cliente no es confiable. Rechazar tipos ambiguos, doble extensión, paths, NUL y nombres fuera de política.

- Límites configurables de bytes, duración y tasa; aplicar streaming/backpressure y límite antes de escritura.
- Sanitizar nombre solo para display; generar `storageKey` aleatoria con UUID, mantener archivo fuera del webroot y persistir solo key privada.
- Validar carátulas por allowlist separada, tamaño y decodificación real; no permitir SVG activo por defecto.
- Extraer metadata en proceso aislado/limitado, validar rangos; usar valores manuales si se permiten y rechazar si faltan campos requeridos.
- Calcular checksum del archivo escrito, no del nombre ni metadata; eliminar temporal/original ante fallo DB y limpiar claves sin referencia mediante tarea explícita.
- Respuestas/logs no exponen path físico, checksum de credenciales, headers sensibles ni detalles internos.

## Almacenamiento del servidor

AudioStorage es una interfaz con operaciones de escritura privada, lectura por rango, metadata de tamaño/tipo y borrado. PostgreSQL contiene Track y `storageKey`; bytes viven en almacenamiento privado configurado por entorno. Operaciones DB+blob no son una transacción distribuida: flujo de compensación y tarea de reconciliación deben detectar huérfanos.

Prisma parametriza consultas. Usar migraciones revisables, constraints y transacciones en membresía/orden/favorito. Backups de DB y archivos deben coordinarse; las claves no se incluyen en logs ni respuestas.

## Cuota y persistencia del navegador

- Consultar `navigator.storage.estimate()` para `usage`/`quota`, presentarlo como aproximación; no asumir cuota reservada.
- Solicitar `navigator.storage.persist()` solo en contexto UX apropiado; su rechazo es normal y no debe bloquear.
- Cache API contiene bytes de audio/carátulas explícitamente descargados; Dexie contiene metadata y estado. No cachear streams automáticamente en Service Worker ni descargar sin acción del usuario.
- Almacenamiento bajo presión: nunca eliminar contenido completado de forma silenciosa. Detener tarea, borrar parcial, reportar `QUOTA_EXCEEDED` y permitir selección manual de limpieza.
- Al reabrir, reconciliar `download_queue` con Cache API y checksum. Entrada parcial/inválida se borra y no es reproducible offline.
- Calcular uso por recurso único completado; si recursos compartidos por descargas distintas, contarlos una vez.

## Seguridad de red y operación

- TLS en producción; allowlist CORS exacta; límites de body y timeout; headers de seguridad y Content-Type correcto.
- Nunca ejecutar shells sobre metadata/nombres subidos; aislar decodificadores; parches de dependencias y auditoría del lockfile.
- No guardar secretos en código, docs de ejemplo, fixtures, logs o bundle frontend.
- Errores HTTP genéricos con request ID; logs estructurados sin tokens/passwords ni contenido de audio.

## Proveedores externos de búsqueda

- Solo se consultan APIs oficiales de búsqueda de metadata (YouTube Data API y Spotify Web API); no scraping, extracción de audio ni resolución de URLs de reproducción.
- Claves/API credentials son opcionales, se validan en configuración backend y nunca usan prefijo `VITE_`. Spotify usa Client Credentials desde el servidor; los tokens se mantienen en memoria y no se devuelven al cliente.
- Validar con Zod las respuestas upstream, limitar query/resultados, aplicar timeout y rate limit, y devolver estados genéricos (`not_configured` / `unavailable`) sin cuerpo externo, credenciales ni detalles internos.
- Construir los enlaces de salida desde IDs validados y permitir solo destinos HTTPS oficiales. No insertar metadata externa como Track, fuente del player o descarga offline.
