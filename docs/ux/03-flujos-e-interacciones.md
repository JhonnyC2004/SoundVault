# SoundVault — Flujos e interacciones

Especificación UX de reproducción, playlists, descargas y controles de SoundVault.

## Reproducción continua

1. Usuario activa una pista desde catálogo, playlist, favoritos o cola.
2. `PlayerStore` delega a `PlayerService`; el singleton `AudioEngine` resuelve URL online o recurso offline verificado.
3. La pista se añade a la cola si no forma parte de ella y pasa a estado cargando; UI mantiene el reproductor global.
4. Al recibir datos decodificables, `AudioEngine` reproduce y publica metadata, duración y progreso; `Media Session` se sincroniza.
5. En `ended`, PlayerService aplica repeat/shuffle y reproduce la siguiente entrada una vez. Cambiar ruta no interviene en esta secuencia.
6. Fallos de fuente pasan al flujo de red/error en `04-estados-y-errores.md`; no se vacía la cola.

## Cola

- Una entrada tiene ID propio para permitir que la misma pista aparezca más de una vez en una cola manual, aunque una playlist impida duplicados.
- Añadir agrega al final; mover actualiza el orden, no la pista actual; quitar una entrada ajena a la pista actual no altera su progreso.
- Al quitar la entrada actual, conservar posición/estado determinísticamente y avanzar a la siguiente válida; si no queda ninguna, estado idle.
- `player_state` persiste cola, entrada actual, posición, volumen, shuffle y repeat. La restauración valida que IDs y recursos sigan disponibles.

## Shuffle Fisher–Yates y repeat

1. Al activar shuffle, construir un arreglo de IDs de entrada pendientes (no la pista actual).
2. Aplicar Fisher–Yates desde `i = n - 1` hasta `1`: obtener `j` uniformemente en `[0, i]` y permutar `array[i]` con `array[j]`. Inyectar fuente RNG en tests para resultados reproducibles.
3. Si el primer elemento pendiente coincide con el último reproducido y hay al menos dos elementos, intercambiarlo con otro elemento pendiente.
4. Consumir la permutación sin reemplazo hasta el final; entonces generar el siguiente ciclo, evitando repetir inmediatamente la última pista cuando haya alternativas.
5. Desactivar shuffle restaura orden de cola original sin perder pista actual.
6. `repeat=one`: al terminar reiniciar la misma fuente; `repeat=all`: al final volver al inicio (respetando shuffle activo); `repeat=off`: detener en la última entrada.

Pruebas: para N > 1, cada entrada aparece exactamente una vez por ciclo; no hay duplicados ni repetición inmediata; N=0/1 no falla; RNG límite no produce índice fuera de rango.

## Playlists y reordenamiento

1. Crear playlist desde Biblioteca; validar nombre requerido; servidor guarda como privada por defecto.
2. Añadir pistas seleccionadas en un orden determinista; rechazar duplicados y tracks inaccesibles con feedback por elemento.
3. Reordenar por drag-and-drop. Alternativa teclado: enfocar una pista y usar `Alt+ArrowUp/Down` para moverla una posición, anunciando nuevo índice para lector de pantalla.
4. Enviar el orden completo mediante `PUT /api/playlists/:playlistId/order`; solo mostrar como persistido tras éxito. Ante error restaurar el último orden confirmado.
5. Eliminar pistas/lista requiere confirmación para acción destructiva. Borrar playlist nunca borra archivos de audio.
6. Habilitar/deshabilitar acciones con permiso efectivo, pero siempre confiar en autorización de backend.

## Favoritos y búsqueda

- Toggle de favorito hace `PUT`/`DELETE` idempotente y se refleja solo tras éxito o actualización optimista reversible.
- Buscar espera 300 ms tras el último carácter, cancela solicitudes anteriores y descarta respuestas obsoletas; filtros de tipo y paginación conservan query.
- Sin red, búsqueda se limita a metadata `offline_tracks` disponible y etiqueta resultados como biblioteca descargada.
- En modo externo, la UI consulta `GET /api/search/external` tras el mismo debounce, anuncia el estado de cada proveedor y enlaza cada resultado a su plataforma oficial en otra pestaña. Estos resultados no entran en la cola, el player ni OfflineStorage; para reproducir offline, el usuario debe elegir una pista autorizada del catálogo SoundVault.

## Descarga individual y playlist completa

### Una pista

1. Activar “Descargar” llama al servicio Offline, que comprueba red, estado previo, permisos, cuota y espacio estimado.
2. Crear registro `pending` en `download_queue` e `offline_tracks`; marcar `downloading` al comenzar bytes.
3. Descargar el stream completo autorizado; exponer progreso `bytesReceived / expectedBytes`, persistir los bytes en Cache API y metadata en IndexedDB.
4. Comprobar tamaño y checksum/versión. Solo después pasar a `completed`/“Disponible offline”.
5. Cancelar o fallar deja estado recuperable `error`/pendiente; elimina bytes parciales y nunca muestra la pista como lista.

### Playlist

1. Obtener playlist y todas las páginas de pistas (`GET /api/playlists/:id/tracks`).
2. Mostrar confirmación con número de pistas, tamaño estimado y disponibilidad de espacio.
3. Encolar pistas una sola vez por `trackId`; una pista ya verificada se reutiliza sin duplicar bytes. Mostrar `completadas / total`.
4. Descargar en concurrencia limitada (máximo 2 pistas simultáneas) para evitar agotar memoria/red.
5. Marcar playlist offline disponible solo si metadata y todas las pistas requeridas están verificadas; si hay fallos, mostrar lista de errores y acciones reintentar/quitar.

Si el navegador no garantiza ejecución en background, indicarlo: reanudar al reabrir la PWA, no prometer descarga con app cerrada.

## Atajos de teclado

| Tecla | Acción |
|---|---|
| `Space` | Play/Pause |
| `ArrowLeft` / `ArrowRight` | Seek −/+ 5 segundos |
| `ArrowDown` / `ArrowUp` | Volumen −/+ 5 % |
| `M` | Silenciar/activar audio |
| `L` | Ciclar repetición `off → all → one` |

Ignorar todos los atajos al enfocar `input`, `textarea`, `select`, `[contenteditable="true"]` o controles que gestionan esas teclas. Respetar teclas modificadoras y `event.defaultPrevented`; no interceptar mientras se escribe.

## Media Session API

- Actualizar `navigator.mediaSession.metadata` al cambiar pista (título, artista, álbum y carátula disponible).
- Registrar `play`, `pause`, `previoustrack`, `nexttrack`, `seekbackward`, `seekforward` y `seekto` cuando el navegador soporte la acción.
- Los callbacks delegan en PlayerService; nunca manipulan el audio desde componentes.
- Limpiar/reemplazar handlers al inicializar singleton; si Media Session no existe, la app sigue funcionando.
