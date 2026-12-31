import { useState } from "react";
import { createPortal } from "react-dom";

import { getAudiusPlayer } from "../audio/audius-player";
import {
  EQUALIZER_PRESETS,
  EQ_BANDS,
  EQ_MAX_GAIN_DB,
  EQ_MAX_PREAMP_DB,
  EQ_MIN_GAIN_DB,
  EQ_MIN_PREAMP_DB,
} from "../audio/equalizer";
import {
  loadCrossfadeSettings,
  saveCrossfadeSettings,
  type CrossfadeSettings,
} from "../audio/crossfade";
import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { equalizerStore, useEqualizerStore } from "../stores/equalizerStore";
import { showToast } from "../stores/toastStore";
import { IconRotateCcw, IconSliders, IconX } from "./Icons";

function formatDb(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return rounded > 0 ? `+${rounded} dB` : `${rounded} dB`;
}

export default function EqualizerSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const eq = useEqualizerStore();
  const [crossfade, setCrossfade] = useState<CrossfadeSettings>(() => loadCrossfadeSettings());
  const dialogRef = useAccessibleDialog({ open, onClose });

  const updateCrossfade = (next: CrossfadeSettings): void => {
    setCrossfade(next);
    saveCrossfadeSettings(next);
  };

  const handleReset = (): void => {
    const previous = {
      enabled: eq.enabled,
      presetId: eq.presetId,
      gains: [...eq.gains],
      preampDb: eq.preampDb,
    };
    equalizerStore.reset();
    showToast("Ecualizador restablecido.", {
      action: {
        label: "Deshacer",
        onAction: () => {
          equalizerStore.setEnabled(previous.enabled);
          if (previous.presetId !== "custom") {
            equalizerStore.selectPreset(previous.presetId);
          }
          previous.gains.forEach((gain, index) => equalizerStore.setBandGain(index, gain));
          equalizerStore.setPreamp(previous.preampDb);
          showToast("Ajustes del ecualizador restaurados.");
        },
      },
    });
  };

  if (!open) {
    return null;
  }

  return createPortal(
    <div
      className="eq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eq-dialog-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="eq-sheet">
        <header className="eq-header">
          <div className="eq-title-group">
            <IconSliders size={20} className="active-control" />
            <div>
              <h2 id="eq-dialog-title">Audio y transiciones</h2>
              <span className="eq-subtitle">Ecualizador de 5 bandas y fundido entre pistas</span>
            </div>
          </div>
          <div className="eq-header-actions">
            <button
              type="button"
              className="icon-button"
              aria-label="Restablecer ecualizador"
              title="Restablecer ecualizador"
              onClick={handleReset}
            >
              <IconRotateCcw size={18} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Cerrar ecualizador"
              onClick={onClose}
            >
              <IconX size={20} />
            </button>
          </div>
        </header>

        <div className="eq-enable-row">
          <span className="eq-enable-label">
            {eq.enabled ? "Ecualización activa" : "Desactivado (sonido original)"}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={eq.enabled}
            aria-label="Activar ecualizador"
            className={eq.enabled ? "eq-switch is-on" : "eq-switch"}
            onClick={() => equalizerStore.setEnabled(!eq.enabled)}
          >
            <span className="eq-switch-thumb" />
          </button>
        </div>

        <div className="eq-presets" role="group" aria-label="Presets de ecualización">
          {EQUALIZER_PRESETS.map((preset) => (
            <button
              type="button"
              key={preset.id}
              className={eq.presetId === preset.id && eq.enabled ? "eq-preset-pill active" : "eq-preset-pill"}
              aria-pressed={eq.presetId === preset.id && eq.enabled}
              onClick={() => equalizerStore.selectPreset(preset.id)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div
          className={eq.enabled ? "eq-bands" : "eq-bands is-bypassed"}
          role="group"
          aria-label="Bandas de frecuencia"
          aria-disabled={!eq.enabled}
        >
          {EQ_BANDS.map((band, index) => {
            const gain = eq.gains[index] ?? 0;
            return (
              <div className="eq-band" key={band.id}>
                <span className="eq-band-value">{formatDb(gain)}</span>
                <div className="eq-slider-track">
                  <input
                    className="eq-vertical-slider"
                    type="range"
                    aria-label={`Banda ${band.label}`}
                    aria-orientation="vertical"
                    aria-valuetext={formatDb(gain)}
                    disabled={!eq.enabled}
                    min={EQ_MIN_GAIN_DB}
                    max={EQ_MAX_GAIN_DB}
                    step="0.5"
                    value={gain}
                    onChange={(event) => equalizerStore.setBandGain(index, Number(event.currentTarget.value))}
                  />
                </div>
                <span className="eq-band-label">{band.label}</span>
              </div>
            );
          })}
        </div>

        <div className={eq.enabled ? "eq-preamp" : "eq-preamp is-bypassed"}>
          <div className="eq-preamp-header">
            <label htmlFor="eq-preamp-slider">Preamplificación / ganancia</label>
            <span>{formatDb(eq.preampDb)}</span>
          </div>
          <input
            id="eq-preamp-slider"
            type="range"
            aria-valuetext={formatDb(eq.preampDb)}
            disabled={!eq.enabled}
            min={EQ_MIN_PREAMP_DB}
            max={EQ_MAX_PREAMP_DB}
            step="0.5"
            value={eq.preampDb}
            onChange={(event) => equalizerStore.setPreamp(Number(event.currentTarget.value))}
          />
        </div>

        <div className="eq-crossfade" role="group" aria-labelledby="eq-crossfade-heading">
          <h3 id="eq-crossfade-heading" className="eq-section-label">Fundido entrada/salida (solo Audius)</h3>
          <div className="eq-enable-row">
            <span className="eq-enable-label">
              Fundido suave ({crossfade.enabled ? `${crossfade.durationSeconds} s` : "desactivado"})
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={crossfade.enabled}
              aria-label="Activar fundido de entrada y salida en Audius"
              className={crossfade.enabled ? "eq-switch is-on" : "eq-switch"}
              onClick={() => {
                const next = { ...crossfade, enabled: !crossfade.enabled };
                updateCrossfade(next);
                if (!next.enabled) {
                  getAudiusPlayer().refreshVolume();
                }
              }}
            >
              <span className="eq-switch-thumb" />
            </button>
          </div>
          <p className="field-hint">
            Aplica un fundido suave al inicio y al final de cada pista de Audius (no afecta al catálogo ni a archivos locales).
          </p>
          {crossfade.enabled && (
            <input
              type="range"
              aria-label="Duración del fundido suave en segundos"
              aria-valuetext={`${crossfade.durationSeconds} segundos`}
              min={1}
              max={12}
              step={1}
              value={crossfade.durationSeconds}
              onChange={(event) => updateCrossfade({
                ...crossfade,
                durationSeconds: Number(event.currentTarget.value),
              })}
            />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
