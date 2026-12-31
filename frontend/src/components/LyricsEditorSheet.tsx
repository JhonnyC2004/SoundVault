import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import type { LyricsFormat, TrackLyrics } from "../schemas/lyrics";
import type { PublicTrack } from "../schemas/track";
import { ApiRequestError } from "../services/api-client";
import { getLyricsService } from "../services/lyrics-service";
import ConfirmDialog from "./ConfirmDialog";
import { openHelpModal } from "./HelpModal";
import { IconX } from "./Icons";

export default function LyricsEditorSheet({
  open,
  track,
  initialLyrics,
  onClose,
  onSaved,
}: {
  open: boolean;
  track: PublicTrack;
  initialLyrics: TrackLyrics | null;
  onClose: () => void;
  onSaved: (saved: TrackLyrics) => void;
}) {
  const [format, setFormat] = useState<LyricsFormat>(initialLyrics?.format ?? "LRC");
  const [language, setLanguage] = useState(initialLyrics?.language ?? "es");
  const [content, setContent] = useState(initialLyrics?.content ?? "");
  const [syncOffsetMs, setSyncOffsetMs] = useState(initialLyrics?.syncOffsetMs ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const contentRef = useRef<HTMLTextAreaElement | null>(null);

  const isDirty = (
    format !== (initialLyrics?.format ?? "LRC")
    || language !== (initialLyrics?.language ?? "es")
    || content !== (initialLyrics?.content ?? "")
    || syncOffsetMs !== (initialLyrics?.syncOffsetMs ?? 0)
  );

  const requestClose = (): void => {
    if (isDirty && !saving) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  };

  const dialogRef = useAccessibleDialog({ open, onClose: requestClose });

  useEffect(() => {
    if (open) {
      setFormat(initialLyrics?.format ?? "LRC");
      setLanguage(initialLyrics?.language ?? "es");
      setContent(initialLyrics?.content ?? "");
      setSyncOffsetMs(initialLyrics?.syncOffsetMs ?? 0);
      setError(null);
      setSaving(false);
      setConfirmDiscardOpen(false);
    }
  }, [open, initialLyrics]);

  if (!open) {
    return null;
  }

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault();
    if (!content.trim()) {
      setError("Escribe o pega al menos una línea.");
      contentRef.current?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    void getLyricsService().saveForTrack(track.id, {
      format,
      content: content.trim(),
      language: language.trim() || "es",
      syncOffsetMs: Math.round(syncOffsetMs),
    }).then((saved) => {
      onSaved(saved);
      onClose();
    }).catch((requestError: unknown) => {
      setError(
        requestError instanceof ApiRequestError
          ? requestError.message
          : "No se pudieron guardar las letras.",
      );
    }).finally(() => setSaving(false));
  };

  return createPortal(
    <div
      className="eq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lyrics-editor-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          requestClose();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet lyrics-editor-sheet">
        <header className="eq-header">
          <div>
            <h2 id="lyrics-editor-title">Editar letras</h2>
            <span className="eq-subtitle">{track.title} · {track.artist.name}</span>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar editor de letras"
            onClick={requestClose}
          >
            <IconX size={20} />
          </button>
        </header>

        <form className="feedback-form" onSubmit={handleSubmit} noValidate>

          <div className="lyrics-editor-row">
            <label className="filter-field">
              Formato
              <select
                value={format}
                onChange={(event) => setFormat(event.currentTarget.value as LyricsFormat)}
              >
                <option value="LRC">Sincronizada por línea (LRC)</option>
                <option value="TTML">Sincronizada por palabra (TTML)</option>
                <option value="PLAIN">Texto sin sincronizar</option>
              </select>
            </label>
            <label className="filter-field">
              Idioma
              <input
                type="text"
                maxLength={12}
                value={language}
                onChange={(event) => setLanguage(event.currentTarget.value)}
              />
            </label>
            <label className="filter-field">
              Ajuste (ms · {(syncOffsetMs / 1000).toFixed(2)} s)
              <input
                type="number"
                min={-10000}
                max={10000}
                step={50}
                title="Valores negativos adelantan la letra; positivos la retrasan"
                value={syncOffsetMs}
                onChange={(event) => setSyncOffsetMs(Number(event.currentTarget.value) || 0)}
              />
            </label>
          </div>

          <label className="lyrics-editor-textarea-label">
            Contenido
            <textarea
              ref={contentRef}
              rows={10}
              aria-invalid={Boolean(error && !content.trim()) || undefined}
              aria-describedby={error ? "lyrics-editor-error" : undefined}
              placeholder={"[00:01.00] Escribe aquí tu primera línea\n[00:04.50] Segunda línea sincronizada"}
              value={content}
              onChange={(event) => {
                setContent(event.currentTarget.value);
                if (error) {
                  setError(null);
                }
              }}
            />
            <small className="field-hint">
              Usa tiempos <code>[mm:ss.xx]</code> en LRC o etiquetas TTML.{" "}
              <button
                type="button"
                className="inline-help-link"
                onClick={() => openHelpModal("lyrics")}
              >
                Ver guía de formatos
              </button>
            </small>
          </label>

          {error && <p id="lyrics-editor-error" className="notice notice-error" role="alert">{error}</p>}

          <div className="form-actions">
            <button type="submit" className="button button-primary" disabled={saving}>
              {saving ? "Guardando…" : "Guardar letras"}
            </button>
            <button type="button" className="button button-secondary" onClick={requestClose}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
      <ConfirmDialog
        open={confirmDiscardOpen}
        title="¿Descartar cambios sin guardar?"
        message="Tienes ediciones pendientes en las letras. Si cierras ahora, perderás los cambios."
        confirmLabel="Descartar"
        danger
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
      />
    </div>,
    document.body,
  );
}
