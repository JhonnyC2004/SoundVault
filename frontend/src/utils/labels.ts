import type { RepeatMode } from "../services/media-session";

export function formatRepeatMode(mode: RepeatMode): string {
  switch (mode) {
    case "all":
      return "repetir todas";
    case "one":
      return "repetir esta pista";
    default:
      return "desactivado";
  }
}

export function formatPlaylistRole(role: string): string {
  switch (role) {
    case "OWNER":
      return "Propietario";
    case "EDITOR":
      return "Editor";
    case "VIEWER":
      return "Lector";
    default:
      return role;
  }
}

export function formatIsoDateEs(dateKey: string): string {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return dateKey;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (Number.isNaN(date.getTime())) {
    return dateKey;
  }
  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatDownloadErrorCode(code: string | null | undefined): string {
  if (!code) {
    return "";
  }
  switch (code) {
    case "NETWORK_ERROR":
    case "OFFLINE":
      return "sin conexión";
    case "INTEGRITY_MISMATCH":
    case "CHECKSUM_MISMATCH":
    case "BYTE_LENGTH_MISMATCH":
      return "archivo incompleto, vuelve a intentar";
    case "QUOTA_EXCEEDED":
    case "STORAGE_FULL":
      return "espacio insuficiente en el dispositivo";
    case "HTTP_404":
    case "NOT_FOUND":
      return "archivo no encontrado";
    case "HTTP_401":
    case "UNAUTHORIZED":
      return "requiere iniciar sesión";
    case "HTTP_403":
    case "FORBIDDEN":
      return "sin permiso para descargar";
    case "ABORTED":
    case "CANCELLED":
      return "cancelada";
    default:
      return "no se pudo completar";
  }
}

export function formatPlaybackError(code: string | null): string {
  if (!code) {
    return "";
  }
  switch (code) {
    case "OFFLINE_TRACK_UNAVAILABLE":
      return "Esta pista no está descargada y no hay conexión. Mantuvimos tu cola.";
    case "AUDIO_PLAYBACK_FAILED":
      return "No se pudo reproducir el audio. Revisa tu conexión o vuelve a intentarlo.";
    default:
      return code;
  }
}

export function formatLyricsSource(source: string): string {
  switch (source) {
    case "LRCLIB":
      return "LRCLib";
    case "MANUAL":
      return "Editada manualmente";
    case "UPLOAD":
      return "Archivo subido";
    case "COMMUNITY":
      return "Comunidad";
    default:
      return source;
  }
}
