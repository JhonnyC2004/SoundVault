import { createPortal } from "react-dom";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { IconX } from "./Icons";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useAccessibleDialog({ open, onClose: onCancel });

  if (!open) {
    return null;
  }

  return createPortal(
    <div
      className="eq-backdrop confirm-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet confirm-sheet">
        <header className="eq-header">
          <h2 id="confirm-dialog-title">{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar confirmación"
            onClick={onCancel}
          >
            <IconX size={20} />
          </button>
        </header>
        <p id="confirm-dialog-desc" className="section-description confirm-dialog-desc">
          {message}
        </p>
        <div className="form-actions">
          <button
            type="button"
            className={danger ? "button button-danger" : "button button-primary"}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
