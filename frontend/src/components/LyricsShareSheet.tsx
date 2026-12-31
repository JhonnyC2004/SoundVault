import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import type { PublicTrack } from "../schemas/track";
import type { LyricLine } from "../services/lyrics-parser";
import { deriveAmbientPalette } from "../utils/artwork-palette";
import { IconDownload, IconShare, IconX } from "./Icons";

const MAX_SHARED_LINES = 4;

function wrapCanvasText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
      }
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

async function renderShareCardBlob(
  track: PublicTrack,
  selectedLines: string[],
): Promise<{ blob: Blob | null; truncated: boolean }> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts if Font Loading API fails.
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { blob: null, truncated: false };
  }

  const palette = deriveAmbientPalette(track.album?.title ?? track.artist.name ?? track.title);
  const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
  grad.addColorStop(0, palette.coverStart);
  grad.addColorStop(0.55, palette.primary);
  grad.addColorStop(1, "#0c0d10");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1080);

  const glow = ctx.createRadialGradient(840, 220, 40, 840, 220, 520);
  glow.addColorStop(0, `${palette.accent}44`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.fillStyle = "rgba(242,238,232,0.95)";
  ctx.font = "600 44px Newsreader, Georgia, serif";
  ctx.fillText(track.title, 96, 148, 888);

  ctx.fillStyle = "rgba(242,238,232,0.72)";
  ctx.font = "500 28px 'IBM Plex Sans', system-ui, sans-serif";
  ctx.fillText(
    track.album ? `${track.artist.name} · ${track.album.title}` : track.artist.name,
    96,
    196,
    888,
  );

  // Pick largest font size that fits selected lyrics cleanly above the brand mark.
  const maxContentHeight = 560;
  let fontSize = 58;
  let lineHeight = 76;
  let paragraphGap = 18;
  let wrappedBlocks: string[][] = [];
  for (const candidate of [58, 50, 44, 38, 34]) {
    fontSize = candidate;
    lineHeight = Math.round(candidate * 1.32);
    paragraphGap = Math.round(candidate * 0.3);
    ctx.font = `600 ${fontSize}px Newsreader, Georgia, serif`;
    wrappedBlocks = selectedLines.map((line) => wrapCanvasText(ctx, line, 888));
    const totalLines = wrappedBlocks.reduce((acc, block) => acc + block.length, 0);
    const totalHeight = totalLines * lineHeight + Math.max(0, wrappedBlocks.length - 1) * paragraphGap;
    if (totalHeight <= maxContentHeight) {
      break;
    }
  }

  ctx.fillStyle = "#f2eee8";
  ctx.font = `600 ${fontSize}px Newsreader, Georgia, serif`;
  let y = 340;
  let truncated = false;
  for (const wrapped of wrappedBlocks) {
    for (const chunk of wrapped) {
      if (y > 895) {
        truncated = true;
        break;
      }
      ctx.fillText(chunk, 96, y);
      y += lineHeight;
    }
    if (truncated) {
      break;
    }
    y += paragraphGap;
  }

  ctx.fillStyle = "#d4a359";
  ctx.beginPath();
  ctx.arc(116, 976, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(242,238,232,0.88)";
  ctx.font = "600 28px 'IBM Plex Sans', system-ui, sans-serif";
  ctx.fillText("SoundVault", 148, 986);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((result) => resolve(result), "image/png"));
  return { blob, truncated };
}

export default function LyricsShareSheet({
  open,
  track,
  lines,
  onClose,
}: {
  open: boolean;
  track: PublicTrack;
  lines: readonly LyricLine[];
  onClose: () => void;
}) {
  const shareableLines = lines.filter((line) => !line.isInstrumental && line.text.trim().length > 0);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => (
    shareableLines.slice(0, 2).map((line) => line.id)
  ));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const dialogRef = useAccessibleDialog({ open, onClose });

  useEffect(() => {
    if (open) {
      setSelectedIds(
        lines
          .filter((line) => !line.isInstrumental && line.text.trim().length > 0)
          .slice(0, 2)
          .map((line) => line.id),
      );
      setFeedback(null);
      setBusy(false);
    } else {
      setFeedback(null);
      setBusy(false);
    }
  }, [open, track.id, lines]);

  if (!open) {
    return null;
  }

  const palette = deriveAmbientPalette(track.album?.title ?? track.artist.name ?? track.title);
  const selectedTexts = shareableLines
    .filter((line) => selectedIds.includes(line.id))
    .map((line) => line.text);

  const toggleLine = (id: string): void => {
    setFeedback(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= MAX_SHARED_LINES) {
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleDownload = (): void => {
    if (selectedTexts.length === 0) {
      return;
    }
    setBusy(true);
    setFeedback(null);
    void renderShareCardBlob(track, selectedTexts).then(({ blob, truncated }) => {
      if (!blob) {
        setFeedback("No se pudo generar la imagen.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${track.title.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-soundvault.png`;
      anchor.click();
      URL.revokeObjectURL(url);
      setFeedback(truncated
        ? "Tarjeta descargada en PNG (se recortó parte del texto por longitud)."
        : "Tarjeta descargada en PNG.");
    }).finally(() => setBusy(false));
  };

  const handleNativeShare = (): void => {
    if (selectedTexts.length === 0) {
      return;
    }
    setBusy(true);
    setFeedback(null);
    void renderShareCardBlob(track, selectedTexts).then(async ({ blob, truncated }) => {
      if (!blob) {
        setFeedback("No se pudo generar la imagen.");
        return;
      }
      const file = new File([blob], "soundvault-letra.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${track.title} — ${track.artist.name}`,
          text: selectedTexts.join("\n"),
        });
        setFeedback(truncated
          ? "Tarjeta compartida (parte del texto se ajustó por longitud)."
          : "Tarjeta compartida.");
      } else {
        handleDownload();
      }
    }).catch((shareError: unknown) => {
      if (shareError instanceof DOMException && shareError.name === "AbortError") {
        return;
      }
      setFeedback("No fue posible compartir la tarjeta en este dispositivo.");
    }).finally(() => setBusy(false));
  };

  return createPortal(
    <div
      className="eq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lyrics-share-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet lyrics-share-sheet">
        <header className="eq-header">
          <div>
            <h2 id="lyrics-share-title">Compartir verso</h2>
            <span className="eq-subtitle">Elige hasta {MAX_SHARED_LINES} líneas</span>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar compartir letras"
            onClick={onClose}
          >
            <IconX size={20} />
          </button>
        </header>

        <div
          className="share-card-preview"
          style={{
            background: `linear-gradient(145deg, ${palette.coverStart}, ${palette.primary}, #0c0d10)`,
          }}
        >
          <span className="share-card-track">{track.title}</span>
          <span className="share-card-artist">{track.artist.name}</span>
          <div className="share-card-lines">
            {selectedTexts.length === 0 ? (
              <p className="share-card-empty">Selecciona al menos una línea abajo.</p>
            ) : (
              selectedTexts.map((text, index) => <p key={index}>{text}</p>)
            )}
          </div>
          <span className="share-card-brand">● SoundVault</span>
        </div>

        <ul className="share-line-picker" aria-label="Líneas disponibles">
          {shareableLines.map((line) => {
            const active = selectedIds.includes(line.id);
            return (
              <li key={line.id}>
                <button
                  type="button"
                  className={active ? "share-line-option active" : "share-line-option"}
                  aria-pressed={active}
                  onClick={() => toggleLine(line.id)}
                >
                  {line.text}
                </button>
              </li>
            );
          })}
        </ul>

        {feedback && <p className="share-feedback" role="status">{feedback}</p>}

        <div className="form-actions">
          <button
            type="button"
            className="button button-primary"
            disabled={busy || selectedTexts.length === 0}
            onClick={handleNativeShare}
          >
            <IconShare size={16} />
            <span>Compartir</span>
          </button>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy || selectedTexts.length === 0}
            onClick={handleDownload}
          >
            <IconDownload size={16} />
            <span>Descargar PNG</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
