import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { ApiRequestError, getApiClient } from "../services/api-client";
import { IconCheck, IconX } from "./Icons";

const FeedbackResponseSchema = z.object({
  ticketId: z.string().uuid(),
  status: z.literal("received"),
}).strict();

const APP_VERSION = typeof import.meta.env.VITE_APP_VERSION === "string"
  && import.meta.env.VITE_APP_VERSION.trim().length > 0
  ? import.meta.env.VITE_APP_VERSION.trim()
  : "0.1.0";

export default function FeedbackModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [category, setCategory] = useState<"suggestion" | "bug" | "general">("suggestion");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleClose = (): void => {
    setTicketId(null);
    setError(null);
    setEmailError(null);
    setSending(false);
    onClose();
  };

  const dialogRef = useAccessibleDialog({ open, onClose: handleClose });

  useEffect(() => {
    if (!open) {
      setTicketId(null);
      setError(null);
      setEmailError(null);
      setSending(false);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailError("Introduce un correo electrónico válido o déjalo vacío.");
      return;
    }
    setEmailError(null);
    if (message.trim().length < 5) {
      setError("Cuéntanos un poco más (mínimo 5 caracteres).");
      return;
    }
    setSending(true);
    setError(null);
    void getApiClient().postJson(
      "/feedback",
      {
        category,
        message: message.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        appVersion: APP_VERSION,
      },
      FeedbackResponseSchema,
    ).then((res) => {
      setTicketId(res.ticketId);
      setMessage("");
    }).catch((requestError: unknown) => {
      setError(
        requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudo enviar tu mensaje ahora mismo.",
      );
    }).finally(() => setSending(false));
  };

  return createPortal(
    <div
      className="eq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-dialog-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet feedback-sheet">
        <header className="eq-header">
          <div>
            <h2 id="feedback-dialog-title">Feedback y Soporte</h2>
            <span className="eq-subtitle">Ayúdanos a mejorar SoundVault</span>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar feedback"
            onClick={handleClose}
          >
            <IconX size={20} />
          </button>
        </header>

        <details className="help-accordion">
          <summary>Ayuda rápida: fuentes, offline y letras</summary>
          <dl className="help-faq-list">
            <dt>Fuentes de audio</dt>
            <dd>
              <strong>Catálogo SoundVault</strong> ofrece streaming, descargas offline verificadas, favoritos y letras.
              {" "}<strong>Audius</strong> permite explorar y descargar MP3 autorizados por el artista.
              {" "}<strong>Música local</strong> reproduce tus archivos MP3/FLAC/WAV junto a letras <code>.lrc</code> durante esta sesión.
            </dd>
            <dt>Descargas offline vs. Guardar MP3</dt>
            <dd>
              <strong>Descargas offline</strong> guarda copias verificadas dentro de la app para escuchar sin red.
              {" "}<strong>Guardar MP3</strong> descarga el archivo directamente a la carpeta de descargas de tu dispositivo.
            </dd>
            <dt>Letras sincronizadas (.lrc / TTML)</dt>
            <dd>
              Usa el formato <code>[00:12.50] Verso</code> o adjunta un archivo <code>.lrc</code> con el mismo nombre que tu pista local.
              Ajusta el desfase con <code>-0.1s</code> / <code>+0.1s</code>.
            </dd>
          </dl>
        </details>

        {ticketId ? (
          <div className="lyrics-empty">
            <IconCheck size={32} className="active-control" />
            <h3>¡Gracias por escribirnos!</h3>
            <p>Tu mensaje quedó registrado (ID: {ticketId.slice(0, 8)}).</p>
            <button
              type="button"
              className="button button-primary"
              onClick={handleClose}
            >
              Cerrar
            </button>
          </div>
        ) : (
          <form className="feedback-form" onSubmit={handleSubmit} noValidate>
            <label className="filter-field">
              Tipo de mensaje
              <select
                value={category}
                onChange={(event) => setCategory(event.currentTarget.value as "suggestion" | "bug" | "general")}
              >
                <option value="suggestion">Sugerencia</option>
                <option value="bug">Reportar un error</option>
                <option value="general">Comentario general</option>
              </select>
            </label>
            <label className="filter-field">
              Correo (opcional)
              <input
                type="email"
                placeholder="tu@correo.com"
                aria-invalid={emailError ? "true" : undefined}
                aria-describedby={emailError ? "feedback-email-error" : undefined}
                value={email}
                onChange={(event) => {
                  setEmail(event.currentTarget.value);
                  if (emailError) {
                    setEmailError(null);
                  }
                }}
              />
              {emailError && (
                <small id="feedback-email-error" className="field-hint notice-error" role="alert">
                  {emailError}
                </small>
              )}
            </label>
            <label className="lyrics-editor-textarea-label">
              Mensaje
              <textarea
                rows={5}
                placeholder="¿Qué te gustaría mejorar o qué problema encontraste?"
                aria-describedby="feedback-message-count"
                value={message}
                onChange={(event) => {
                  setMessage(event.currentTarget.value);
                  if (error && event.currentTarget.value.trim().length >= 5) {
                    setError(null);
                  }
                }}
              />
              <small
                id="feedback-message-count"
                className={message.trim().length >= 5 ? "field-hint feedback-count-ok" : "field-hint"}
              >
                {message.trim().length} / 5 caracteres mínimos
              </small>
            </label>
            {error && <p className="notice notice-error" role="alert">{error}</p>}
            <div className="form-actions">
              <button type="submit" className="button button-primary" disabled={sending}>
                {sending ? "Enviando…" : "Enviar"}
              </button>
              <button type="button" className="button button-secondary" onClick={handleClose}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
