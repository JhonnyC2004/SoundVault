import { createPortal } from "react-dom";

import {
  dismissToast,
  pauseToast,
  resumeToast,
  useToastStore,
} from "../stores/toastStore";
import { IconX } from "./Icons";

export default function ToastHost() {
  const toasts = useToastStore();

  return createPortal(
    <div
      className="toast-host"
      role="status"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="toast-item"
          onMouseEnter={() => pauseToast(toast.id)}
          onMouseLeave={() => resumeToast(toast.id)}
          onFocus={() => pauseToast(toast.id)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              resumeToast(toast.id);
            }
          }}
        >
          <span className="toast-message">{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                const callback = toast.action?.onAction;
                dismissToast(toast.id);
                callback?.();
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            className="icon-button toast-close"
            aria-label="Cerrar notificación"
            onClick={() => dismissToast(toast.id)}
          >
            <IconX size={16} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
