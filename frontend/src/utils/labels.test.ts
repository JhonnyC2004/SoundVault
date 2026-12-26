import { describe, expect, it } from "vitest";

import {
  formatDownloadErrorCode,
  formatIsoDateEs,
  formatPlaybackError,
  formatPlaylistRole,
  formatRepeatMode,
} from "./labels";

describe("labels formatters", () => {
  it("maps repeat modes, playlist roles, and download error codes into Spanish", () => {
    expect(formatRepeatMode("off")).toBe("desactivado");
    expect(formatRepeatMode("all")).toBe("repetir todas");
    expect(formatRepeatMode("one")).toBe("repetir esta pista");

    expect(formatPlaylistRole("OWNER")).toBe("Propietario");
    expect(formatPlaylistRole("EDITOR")).toBe("Editor");
    expect(formatPlaylistRole("VIEWER")).toBe("Lector");

    expect(formatDownloadErrorCode("QUOTA_EXCEEDED")).toBe("espacio insuficiente en el dispositivo");
    expect(formatDownloadErrorCode("CHECKSUM_MISMATCH")).toBe("archivo incompleto, vuelve a intentar");
    expect(formatDownloadErrorCode("UNKNOWN_CODE")).toBe("no se pudo completar");
    expect(formatPlaybackError("OFFLINE_TRACK_UNAVAILABLE")).toContain("no hay conexión");
  });

  it("formats ISO date keys in Spanish without timezone shifts", () => {
    const formatted = formatIsoDateEs("2026-12-26");
    expect(formatted).toContain("26");
    expect(formatted.toLowerCase()).toContain("diciembre");
    expect(formatted).toContain("2026");
  });
});
