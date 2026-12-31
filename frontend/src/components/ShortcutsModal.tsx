import { createPortal } from "react-dom";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { IconX } from "./Icons";

const SHORTCUTS = [
  { keys: "Espacio", label: "Reproducir o pausar el reproductor activo" },
  { keys: "← / →", label: "Retroceder o avanzar 5 segundos" },
  { keys: "N / P", label: "Pista siguiente o anterior" },
  { keys: "↑ / ↓", label: "Subir o bajar volumen" },
  { keys: "M", label: "Silenciar o activar sonido" },
  { keys: "L", label: "Cambiar modo de repetición (Catálogo)" },
  { keys: "/", label: "Ir a Buscar y enfocar el buscador" },
  { keys: "Alt + ↑ / ↓", label: "Reordenar pista seleccionada en playlist o cola" },
  { keys: "Esc", label: "Cerrar la ventana o menú superior" },
  { keys: "?", label: "Abrir esta guía de atajos" },
] as const;

export default function ShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useAccessibleDialog({ open, onClose });

  if (!open) {
    return null;
  }

  return createPortal(
    <div
      className="eq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-dialog-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet shortcuts-sheet">
        <header className="eq-header">
          <div>
            <h2 id="shortcuts-dialog-title">Atajos de teclado</h2>
            <span className="eq-subtitle">Funcionan con Catálogo, Audius y Música local</span>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar guía de atajos"
            onClick={onClose}
          >
            <IconX size={20} />
          </button>
        </header>
        <dl className="shortcuts-list">
          {SHORTCUTS.map((item) => (
            <div className="shortcut-row" key={item.keys}>
              <dt><kbd>{item.keys}</kbd></dt>
              <dd>{item.label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>,
    document.body,
  );
}
