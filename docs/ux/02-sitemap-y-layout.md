# SoundVault — Sitemap y layout

Especificación UX de rutas, navegación y layout persistente de SoundVault.

## Rutas

| Ruta | Vista | Acceso |
|---|---|---|
| `/login` | Inicio/cierre de sesión | Público |
| `/` | Inicio, recomendaciones del catálogo autorizado y recientes | Visitante/oyente |
| `/search` | Búsqueda con filtros de pistas, artistas, álbumes y playlists; consulta opcional de metadata externa | Visitante/oyente |
| `/library` | Biblioteca y playlists propias/compartidas | Oyente |
| `/favorites` | Pistas favoritas | Oyente |
| `/playlists/:playlistId` | Detalle, pistas y acciones según permiso | Accesible |
| `/artists/:artistId` | Discografía del artista | Accesible |
| `/albums/:albumId` | Pistas del álbum | Accesible |
| `/downloads` | Vista dedicada de Descargas Offline, progreso, cuota y errores | Oyente |

Rutas protegidas redirigen a `/login` conservando el destino. Un recurso inexistente o no autorizado presenta una pantalla accesible, sin exponer metadata privada.

## Layout persistente

```text
┌────────────────┬──────────────────────────┬──────────────────┐
│ Sidebar        │ Área principal scroll    │ Panel lateral    │
│ Inicio         │ Ruta activa              │ Cola / Letras    │
│ Buscar         │                          │ (colapsable)     │
│ Biblioteca     │                          │                  │
│ Descargas      │                          │                  │
├────────────────┴──────────────────────────┴──────────────────┤
│ Reproductor inferior fijo (global y persistente)             │
└───────────────────────────────────────────────────────────────┘
```

- **Sidebar:** navegación, biblioteca, favoritos, playlists fijadas y acceso visible a Descargas Offline.
- **Área principal:** una ruta a la vez; scroll independiente, header con título/acciones y listas paginadas o virtualizadas.
- **Búsqueda:** selector visible para catálogo SoundVault, YouTube, Spotify o ambos proveedores. Los resultados externos se distinguen por fuente y solo ofrecen abrir el sitio oficial; reproducción y descarga offline son exclusivas de pistas autorizadas del catálogo.
- **Búsqueda:** selector visible para catálogo SoundVault, YouTube, Spotify o ambos proveedores. Los resultados externos se distinguen por fuente y solo ofrecen abrir el sitio oficial; reproducción y descarga offline son exclusivas de pistas autorizadas del catálogo.
- **Reproductor inferior fijo:** portada, título/artista, favorito, play/pausa, anterior/siguiente, progreso, volumen, shuffle, repeat, cola y modo offline. Se monta una sola vez por sesión de aplicación.
- **Panel lateral:** tabs “Cola” y “Letras”. Cola editable según estado del player. Letras muestra contenido solo si existe una fuente autorizada; si no, presenta estado vacío. En pantallas estrechas funciona como drawer, no reduce el área principal a un ancho inutilizable.
- **Descargas Offline:** ruta dedicada con secciones En cola, Descargando, Disponibles offline y Errores; tamaño usado y espacio disponible estimado.

El contenido del área principal añade padding inferior igual o superior a la altura del reproductor fijo para que ningún control quede cubierto. El sidebar, área y panel lateral pueden colapsar sin desmontar el reproductor.

## Adaptación por viewport

- Escritorio: sidebar y reproductor siempre visibles; panel cola/letras opcional.
- Tablet: sidebar colapsable; panel lateral en drawer.
- Móvil: navegación compacta/drawer, reproductor compacto inferior con vista expandida; cola/letras en pantalla o drawer. Mantener controles esenciales y targets táctiles de al menos 44 × 44 CSS px.
- En cualquier viewport, la navegación no desmonta el singleton de audio ni restablece la cola.

## Tema y ergonomía

| Token | Valor | Uso |
|---|---|---|
| `--color-bg` | `#0B0F17` | Fondo principal |
| `--color-surface` | `#121826` | Sidebar, paneles y reproductor |
| `--color-surface-raised` | `#1B2433` | Cards, menús y hover |
| `--color-text` | `#F4F7FB` | Texto primario |
| `--color-text-muted` | `#A7B2C2` | Texto secundario |
| `--color-accent` | `#1DB954` | Acción/estado activo |
| `--color-danger` | `#FF6B75` | Errores/destructivo |
| `--color-focus` | `#7CCBFF` | Indicador de foco |

Verificar contraste WCAG AA: mínimo 4.5:1 para texto normal y 3:1 para texto grande y componentes gráficos esenciales. Transiciones entre 180–220 ms, desactivadas/reducidas con `prefers-reduced-motion: reduce`. Foco de teclado siempre visible; los estados no se comunican solo con color.
