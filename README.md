# SoundVault

SoundVault es una PWA de música personal sin anuncios, con streaming de contenido autorizado, descargas reales para reproducción offline y gestión avanzada de playlists.

## Documentación

La documentación normativa está separada por ámbito:

- [Experiencia de usuario](./docs/ux/): roles e historias, navegación/layout, interacciones y estados.
- [Especificación técnica](./docs/tecnico/): arquitectura, modelo de datos, API, seguridad/almacenamiento y backlog.
- [Índice completo de documentos](./docs/README.md).
- [Reglas para Copilot](./.github/copilot-instructions.md).

Consulta los contratos antes de implementar funcionalidades. El trabajo inicial configura la base del monorepo y los contratos técnicos; el backlog de implementación está en [docs/tecnico/05-backlog-fases.md](./docs/tecnico/05-backlog-fases.md).

## Estructura

```text
frontend/    # PWA React + TypeScript + Vite
backend/     # API Node.js + Express + Prisma + PostgreSQL
docs/ux/     # Especificaciones de experiencia de usuario
docs/tecnico/ # Contratos y especificaciones técnicas
```

El catálogo debe contener demos libres de derechos o contenido subido/licenciado con autorización. No se extrae audio de servicios de terceros.

## Desarrollo local

Requisitos: Node.js y Docker Compose. Copia `.env.example` a `.env` y sustituye los valores locales de ejemplo antes de usar el entorno fuera de desarrollo.

```powershell
Copy-Item .env.example .env
npm install
docker compose up -d postgres
npm run db:generate --workspace backend
npm run db:migrate --workspace backend
npm run db:seed --workspace backend
```

El catálogo demo usa audio sintético original bajo licencia CC0 y el seed lo actualiza de forma idempotente. La base de pruebas se inicia por separado con `docker compose --profile test up -d postgres-test`; sus datos son temporales. Los comandos `npm run lint`, `npm run typecheck` y `npm test` ejecutan las verificaciones de ambos workspaces desde la raíz.

El backend ejecuta las pruebas de integración contra `DATABASE_TEST_URL`; antes, inicia `postgres-test`. `npm test` genera el cliente Prisma y aplica las migraciones a esa base aislada antes de correr Vitest.

La API incluye catálogo de artistas/álbumes, búsqueda, historial, upload privado y streaming HTTP Range. El upload requiere sesión, CSRF y `rightsConfirmed=true`; `UPLOAD_MAX_BYTES`, `UPLOAD_MAX_DURATION_SECONDS` y `RATE_LIMIT_UPLOAD_MAX` configuran sus límites. Los archivos temporales se eliminan al terminar y los bytes persistidos quedan fuera del webroot.

En el frontend, `AudioEngine` y `PlayerService` son singletons desacoplados de las vistas; el hook `usePlayerStore` permite observar el reproductor sin manipular el elemento de audio desde componentes. La cola avanzada, la persistencia offline y la interfaz completa pertenecen a tareas posteriores del backlog.
