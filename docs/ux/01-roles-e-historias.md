# SoundVault — Roles e historias de usuario

Especificación UX de roles y criterios de aceptación medibles para SoundVault.

## Roles

- **Visitante:** consulta el catálogo público de demostración y escucha contenido autorizado público; no modifica biblioteca ni descarga.
- **Oyente registrado:** reproduce, busca, gestiona favoritos y playlists propias, y descarga contenido autorizado para uso offline.
- **Propietario de playlist:** crea y administra nombre, descripción, visibilidad, pistas y orden de sus playlists.
- **Editor de playlist:** puede editar metadata y pistas de playlists donde tiene membresía; no puede cambiar propiedad, visibilidad o eliminar la playlist.
- **Lector de playlist:** puede ver playlist accesible, no modificarla.
Los roles editor/lector se aplican mediante permisos comprobados en backend, no por ocultar controles. El modelo y las rutas están definidos en `docs/tecnico/02-modelo-datos.md` y `03-contrato-api.md`.

## Historias y aceptación

| ID | Historia | Criterios de aceptación medibles | Contrato / backlog |
|---|---|---|---|
| HU-01 | Como oyente, quiero reproducir una pista autorizada del catálogo para escucharla desde la aplicación. | Al activar Play, el estado cambia a reproduciendo al recibir datos decodificables; se muestra pista, duración y progreso. Seek solicita/reproduce el rango correspondiente cuando el servidor lo admite. Un error muestra acción de reintento sin bloquear navegación. | `GET /api/tracks`, `GET /api/tracks/:trackId/stream`; T-05, T-08, T-11 |
| HU-02 | Como oyente, quiero que la música continúe al navegar y al terminar una pista. | Cambiar de ruta o panel no reinicia elemento, pista ni posición. Si la siguiente pista está disponible, la cola avanza una sola vez al evento `ended`; la UI refleja la nueva pista. | Streams; T-11, T-12 |
| HU-03 | Como oyente, quiero controlar una cola de reproducción. | Puedo añadir, quitar y reordenar una entrada; `currentEntryId` sigue apuntando a la misma entrada al mover otras; la cola persiste al recargar la PWA. | `player_state` local; T-12 |
| HU-04 | Como oyente, quiero activar shuffle real sin repeticiones inmediatas. | Fisher–Yates genera una permutación de N entradas: cada una aparece una vez por ciclo y ninguna se repite antes de completar el ciclo; el primer elemento nuevo no coincide con el último reproducido si N > 1. | `player_state` local; T-12 |
| HU-05 | Como oyente, quiero elegir repetición desactivada, de playlist o de pista. | `off`, `all` y `one` se distinguen en estado/UI. En `one` no se avanza al terminar; en `all` se reinicia la cola; en `off` se detiene al final. | `player_state` local; T-12 |
| HU-06 | Como propietario, quiero crear, editar y borrar playlists. | Crear produce playlist privada vacía; cambios sobreviven a nueva sesión; borrar requiere confirmación y no elimina los archivos de las pistas. Owner puede completar operaciones; lector recibe `403` o `404` según contrato. | `/api/playlists`; T-13 |
| HU-07 | Como propietario/editor, quiero cambiar el orden de las pistas de una playlist. | Drag-and-drop y alternativa de teclado permiten reordenar; el orden guardado coincide tras recargar; un conflicto/error restaura el último orden confirmado y no deja posiciones duplicadas. | `PUT /api/playlists/:playlistId/order`; T-14 |
| HU-08 | Como oyente, quiero marcar o desmarcar favoritos y consultar mi colección. | La acción es idempotente; un track aparece una sola vez en favoritos; estado y lista se actualizan tras respuesta exitosa y se recuperan al recargar. | `/api/me/favorites`; T-15 |
| HU-09 | Como oyente, quiero buscar pistas, artistas, álbumes y playlists. | La búsqueda espera 300 ms tras el último carácter antes de solicitar; muestra resultados paginados por tipo; cancelar/cambiar query no permite que una respuesta antigua reemplace la actual. | `GET /api/search`; T-05, T-16 |
| HU-10 | Como oyente, quiero descargar una pista para escucharla sin red. | Solo un contenido completo con tamaño y checksum verificados se etiqueta “Disponible offline”; bytes y metadata sobreviven al cierre/reapertura de la PWA; al activar modo avión la pista descargada reproduce sin petición al backend. | `GET /api/tracks/:trackId/stream`, IndexedDB/Cache; T-18 |
| HU-11 | Como oyente, quiero descargar una playlist completa para uso offline. | Se recorren todas las páginas de tracks; cada recurso único se descarga como máximo una vez; progreso total muestra completados/total; playlist solo se indica lista si cada pista necesaria está disponible o se informa claramente de fallos parciales. | `GET /api/playlists/:playlistId/tracks` y streams; T-19 |
| HU-12 | Como oyente, quiero seguir usando contenido descargado cuando pierdo la red y recuperarme al volver. | Una pista offline verificada sigue reproduciéndose tras perder red; si la pista no está descargada se conserva cola/posición y se informa; `online` habilita reintentos sin reiniciar una reproducción local. | Catálogo/streams + estados locales; T-17 a T-20 |
| HU-13 | Como oyente, quiero ver lo reproducido recientemente. | La pista se registra al iniciar reproducción válida; la vista muestra las 50 últimas entradas en orden descendente y no registra intentos fallidos como reproducción. | `/api/me/history`; T-05, T-16 |
| HU-14 | Como oyente, quiero descubrir metadata de canciones en fuentes externas. | Puedo consultar YouTube y Spotify si están configurados; cada resultado identifica su fuente y abre un enlace oficial. Si un proveedor no está configurado o falla, se informa sin bloquear los demás. Los resultados externos no se reproducen ni descargan desde SoundVault. | `GET /api/search/external`; T-21 |

## Trazabilidad de cierre

- Las rutas citadas se definen en `docs/tecnico/03-contrato-api.md`; los campos persistentes en `02-modelo-datos.md`.
- Las tareas referidas están en `docs/tecnico/05-backlog-fases.md`. El backlog debe conservar al menos una tarea y criterio verificable para cada historia.
- La parte puramente cliente (cola, shuffle, repeat y descargas) no requiere endpoints mutables: se prueba sobre `player_state`, `download_queue`, `offline_tracks` y `offline_playlists`.
