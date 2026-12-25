import { useEffect } from "react";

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
import { useState } from "react";
import { equalizerStore, useEqualizerStore } from "../stores/equalizerStore";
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

  const updateCrossfade = (next: CrossfadeSettings): void => {
    setCrossfade(next);
    saveCrossfadeSettings(next);
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="eq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Ecualizador de audio"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="eq-sheet">
        <header className="eq-header">
          <div className="eq-title-group">
            <IconSliders size={20} className="active-control" />
            <div>
              <h2>Ecualizador</h2>
              <span className="eq-subtitle">Web Audio API · 5 bandas</span>
            </div>
          </div>
          <div className="eq-header-actions">
            <button
              className="icon-button"
              aria-label="Restablecer ecualizador"
              onClick={() => equalizerStore.reset()}
            >
              <IconRotateCcw size={18} />
            </button>
            <button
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
            {eq.enabled ? "Ecualización activa" : "Bypass (sin modificar)"}
          </span>
          <button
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
              key={preset.id}
              className={eq.presetId === preset.id && eq.enabled ? "eq-preset-pill active" : "eq-preset-pill"}
              aria-pressed={eq.presetId === preset.id && eq.enabled}
              onClick={() => equalizerStore.selectPreset(preset.id)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="eq-bands" aria-label="Bandas de frecuencia">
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

        <div className="eq-preamp">
          <div className="eq-preamp-header">
            <label htmlFor="eq-preamp-slider">Preamplificación / ganancia</label>
            <span>{formatDb(eq.preampDb)}</span>
          </div>
          <input
            id="eq-preamp-slider"
            type="range"
            min={EQ_MIN_PREAMP_DB}
            max={EQ_MAX_PREAMP_DB}
            step="0.5"
            value={eq.preampDb}
            onChange={(event) => equalizerStore.setPreamp(Number(event.currentTarget.value))}
          />
        </div>

        <div className="eq-crossfade">
          <div className="eq-enable-row">
            <span className="eq-enable-label">
              Crossfade ({crossfade.enabled ? `${crossfade.durationSeconds}s` : "desactivado"})
            </span>
            <button
              role="switch"
              aria-checked={crossfade.enabled}
              aria-label="Activar crossfade"
              className={crossfade.enabled ? "eq-switch is-on" : "eq-switch"}
              onClick={() => updateCrossfade({ ...crossfade, enabled: !crossfade.enabled })}
            >
              <span className="eq-switch-thumb" />
            </button>
          </div>
          {crossfade.enabled && (
            <input
              type="range"
              aria-label="Duración de crossfade en segundos"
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
    </div>
  );
}
