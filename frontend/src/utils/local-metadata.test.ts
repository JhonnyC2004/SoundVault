import { describe, expect, it } from "vitest";

import { baseNameWithoutExt, parseId3v2Buffer } from "./local-metadata";

function encodeSynchsafe(value: number): [number, number, number, number] {
  return [
    (value >> 21) & 0x7f,
    (value >> 14) & 0x7f,
    (value >> 7) & 0x7f,
    value & 0x7f,
  ];
}

function makeTextFrame(id: string, text: string): number[] {
  const encoded = new TextEncoder().encode(text);
  const payload = [3, ...encoded]; // UTF-8
  const size = encodeSynchsafe(payload.length);
  return [
    ...id.split("").map((char) => char.charCodeAt(0)),
    ...size,
    0,
    0,
    ...payload,
  ];
}

function makeApicFrame(mime: string, imgBytes: number[]): number[] {
  const mimeBytes = [...mime].map((char) => char.charCodeAt(0));
  const payload = [0, ...mimeBytes, 0, 3, 0, ...imgBytes]; // encoding=0, mime\0, type=3, desc\0, bytes
  const size = encodeSynchsafe(payload.length);
  return [
    ..."APIC".split("").map((char) => char.charCodeAt(0)),
    ...size,
    0,
    0,
    ...payload,
  ];
}

describe("local-metadata", () => {
  it("extracts ID3v2.4 title, artist, album, and embedded cover art", () => {
    const frames = [
      ...makeTextFrame("TIT2", "Canción Local"),
      ...makeTextFrame("TPE1", "Artista Indie"),
      ...makeTextFrame("TALB", "Álbum Demo"),
      ...makeApicFrame("image/png", [137, 80, 78, 71]),
    ];
    const header = [
      0x49, 0x44, 0x33, // "ID3"
      4, 0,             // v2.4.0
      0,                // flags
      ...encodeSynchsafe(frames.length),
    ];
    const buffer = new Uint8Array([...header, ...frames]).buffer;

    const meta = parseId3v2Buffer(buffer);
    expect(meta.title).toBe("Canción Local");
    expect(meta.artist).toBe("Artista Indie");
    expect(meta.album).toBe("Álbum Demo");
    expect(meta.coverMimeType).toBe("image/png");
    expect(Array.from(meta.coverBytes ?? [])).toEqual([137, 80, 78, 71]);
  });

  it("returns empty metadata for non-ID3 buffers and normalizes base names", () => {
    expect(parseId3v2Buffer(new Uint8Array([1, 2, 3, 4]).buffer)).toEqual({});
    expect(baseNameWithoutExt("Mi Pista - Demo.MP3")).toBe("mi pista - demo");
  });
});
