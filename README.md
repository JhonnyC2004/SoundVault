# SoundVault

SoundVault es una PWA de música personal sin anuncios, con streaming de contenido autorizado, descargas reales para reproducción offline y gestión avanzada de playlists.

## Documentación

La documentación normativa está separada por ámbito:

- [Experiencia de usuario](./docs/ux/): roles e historias, navegación/layout, interacciones y estados.
- [Especificación técnica](./docs/tecnico/): arquitectura, modelo de datos, API, seguridad/almacenamiento y backlog.
- [Índice completo de documentos](./docs/README.md).
- [Reglas para Copilot](./.github/copilot-instructions.md).

Consulta los contratos antes de implementar funcionalidades. El repositorio está en fase documental; el backlog de implementación está en [docs/tecnico/05-backlog-fases.md](./docs/tecnico/05-backlog-fases.md).

## Estructura

```text
frontend/    # PWA React + TypeScript + Vite
backend/     # API Node.js + Express + Prisma + PostgreSQL
docs/ux/     # Especificaciones de experiencia de usuario
docs/tecnico/ # Contratos y especificaciones técnicas
```

El catálogo debe contener demos libres de derechos o contenido subido/licenciado con autorización. No se extrae audio de servicios de terceros.
