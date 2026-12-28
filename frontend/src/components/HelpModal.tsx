import { createPortal } from "react-dom";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { IconHelpCircle, IconX } from "./Icons";

export const OPEN_HELP_EVENT = "sv:open-help";

export function openHelpModal(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_HELP_EVENT));
  }
}

export default function HelpModal({
  open,
  onClose,
  onOpenFeedback,
}: {
  open: boolean;
  onClose: () => void;
  onOpenFeedback?: () => void;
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
      aria-labelledby="help-dialog-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet help-sheet">
        <header className="eq-header">
          <div className="eq-title-group">
            <IconHelpCircle size={22} className="active-control" />
            <div>
              <h2 id="help-dialog-title">Ayuda y guía rápida</h2>
              <span className="eq-subtitle">Cómo funciona SoundVault</span>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar ayuda"
            onClick={onClose}
          >
            <IconX size={20} />
          </button>
        </header>

        <dl className="help-guide-list">
          <div className="help-guide-card">
            <dt>Fuentes de audio</dt>
            <dd>
              <strong>Catálogo SoundVault</strong> incluye streaming, descargas offline verificadas, favoritos, playlists y letras sincronizadas.
              {" "}<strong>Audius</strong> ofrece streaming abierto y descarga de MP3 autorizados por el artista.
              {" "}<strong>Música local</strong> reproduce tus propios archivos (MP3, FLAC, WAV, M4A, OGG) directamente en el navegador.
            </dd>
          </div>
          <div className="help-guide-card">
            <dt>Descargas offline vs. Guardar MP3</dt>
            <dd>
              <strong>Descargas offline</strong> guarda copias verificadas dentro de la app para escuchar sin conexión. Usa <em>Proteger descargas offline</em> para pedir al navegador que no borre tu bóveda automáticamente.
              {" "}<strong>Guardar MP3</strong> en Audius descarga el archivo directamente a la carpeta de descargas de tu dispositivo.
            </dd>
          </div>
          <div className="help-guide-card">
            <dt>Letras sincronizadas (.lrc y TTML)</dt>
            <dd>
              En el editor usa <code>[00:12.50] Verso</code> para LRC o etiquetas TTML por palabra. En Música local, selecciona un archivo <code>.lrc</code> con el mismo nombre o usa <em>Adjuntar .lrc</em>. Ajusta el desfase en tiempo real con <code>-0.1s</code> / <code>+0.1s</code>.
            </dd>
          </div>
          <div className="help-guide-card">
            <dt>Playlists colaborativas y menú contextual</dt>
            <dd>
              Invita colaboradores escribiendo su <strong>correo electrónico</strong> en la pestaña <em>Miembros</em> con rol Lector o Editor. Usa el botón <code>⋯</code> en cada pista o tarjeta para añadir a playlists, enviar a la cola o reordenar pistas.
            </dd>
          </div>
          <div className="help-guide-card">
            <dt>Gestos en móvil y atajos de escritorio</dt>
            <dd>
              En el reproductor expandido, desliza hacia abajo para minimizar o desliza izquierda/derecha sobre la portada para cambiar de pista. En escritorio, pulsa <code>?</code> para ver los atajos de teclado.
            </dd>
          </div>
        </dl>

        <div className="form-actions">
          {onOpenFeedback && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                onClose();
                onOpenFeedback();
              }}
            >
              Enviar feedback o reportar un error
            </button>
          )}
          <button
            type="button"
            className="button button-primary"
            onClick={onClose}
          >
            Entendido
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
