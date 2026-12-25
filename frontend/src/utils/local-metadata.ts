export interface ExtractedAudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string;
  coverBytes?: Uint8Array;
  coverMimeType?: string;
}

export function baseNameWithoutExt(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").trim().toLowerCase();
}

function decodeSynchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) & 0x7f) << 21
    | ((bytes[offset + 1] ?? 0) & 0x7f) << 14
    | ((bytes[offset + 2] ?? 0) & 0x7f) << 7
    | ((bytes[offset + 3] ?? 0) & 0x7f)
  );
}

function decodeUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) << 24)
    | ((bytes[offset + 1] ?? 0) << 16)
    | ((bytes[offset + 2] ?? 0) << 8)
    | (bytes[offset + 3] ?? 0)
  ) >>> 0;
}

function decodeText(encodingByte: number, payload: Uint8Array): string {
  try {
    if (encodingByte === 1 || encodingByte === 2) {
      // UTF-16 with BOM (1) or UTF-16BE (2)
      const isLE = encodingByte === 1 && payload[0] === 0xff && payload[1] === 0xfe;
      const start = encodingByte === 1 && (payload[0] === 0xff || payload[0] === 0xfe) ? 2 : 0;
      const decoder = new TextDecoder(isLE ? "utf-16le" : "utf-16be");
      return decoder.decode(payload.subarray(start)).replace(/\0+$/g, "").trim();
    }
    if (encodingByte === 3) {
      return new TextDecoder("utf-8").decode(payload).replace(/\0+$/g, "").trim();
    }
    return new TextDecoder("iso-8859-1").decode(payload).replace(/\0+$/g, "").trim();
  } catch {
    return "";
  }
}

function findNullTerminator(bytes: Uint8Array, start: number, doubleByte: boolean): number {
  if (doubleByte) {
    for (let index = start; index + 1 < bytes.length; index += 2) {
      if (bytes[index] === 0 && bytes[index + 1] === 0) {
        return index;
      }
    }
    return -1;
  }
  for (let index = start; index < bytes.length; index += 1) {
    if (bytes[index] === 0) {
      return index;
    }
  }
  return -1;
}

function parseApicFrame(frameData: Uint8Array): { bytes: Uint8Array; mimeType: string } | null {
  if (frameData.length < 4) {
    return null;
  }
  const encoding = frameData[0] ?? 0;
  const mimeEnd = findNullTerminator(frameData, 1, false);
  if (mimeEnd < 0) {
    return null;
  }
  const mimeRaw = new TextDecoder("iso-8859-1").decode(frameData.subarray(1, mimeEnd)).trim();
  const mimeType = mimeRaw.startsWith("image/") ? mimeRaw : "image/jpeg";
  // Skip picture type byte (1 byte) and description string.
  const descStart = mimeEnd + 2;
  const doubleByte = encoding === 1 || encoding === 2;
  const descEnd = findNullTerminator(frameData, descStart, doubleByte);
  if (descEnd < 0) {
    return null;
  }
  const imgStart = descEnd + (doubleByte ? 2 : 1);
  if (imgStart >= frameData.length) {
    return null;
  }
  return {
    bytes: frameData.slice(imgStart),
    mimeType,
  };
}

function parseUsltFrame(frameData: Uint8Array): string {
  if (frameData.length < 5) {
    return "";
  }
  const encoding = frameData[0] ?? 0;
  const doubleByte = encoding === 1 || encoding === 2;
  // Byte 1..3 is ISO-639-2 language code.
  const descStart = 4;
  const descEnd = findNullTerminator(frameData, descStart, doubleByte);
  if (descEnd < 0) {
    return "";
  }
  const textStart = descEnd + (doubleByte ? 2 : 1);
  if (textStart >= frameData.length) {
    return "";
  }
  return decodeText(encoding, frameData.subarray(textStart));
}

/**
 * Lightweight zero-dependency ID3v2.3 / ID3v2.4 parser for local MP3 files.
 * Extracts title (TIT2), artist (TPE1), album (TALB), embedded lyrics (USLT), and cover art (APIC).
 */
export function parseId3v2Buffer(buffer: ArrayBuffer): ExtractedAudioMetadata {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 10) {
    return {};
  }
  // Check "ID3" header magic.
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return {};
  }
  const versionMajor = bytes[3] ?? 0;
  if (versionMajor !== 3 && versionMajor !== 4) {
    return {};
  }
  const flags = bytes[5] ?? 0;
  const tagSize = decodeSynchsafe(bytes, 6);
  const endLimit = Math.min(bytes.length, 10 + tagSize);

  let offset = 10;
  // Skip extended header if present (bit 6).
  if ((flags & 0x40) !== 0 && offset + 4 <= endLimit) {
    const extSize = versionMajor === 4 ? decodeSynchsafe(bytes, offset) : decodeUint32BE(bytes, offset);
    offset += extSize + (versionMajor === 4 ? 0 : 4);
  }

  const metadata: ExtractedAudioMetadata = {};

  while (offset + 10 <= endLimit) {
    const id = String.fromCharCode(
      bytes[offset] ?? 0,
      bytes[offset + 1] ?? 0,
      bytes[offset + 2] ?? 0,
      bytes[offset + 3] ?? 0,
    );
    if (!/^[A-Z0-9]{4}$/.test(id)) {
      break;
    }
    const frameSize = versionMajor === 4
      ? decodeSynchsafe(bytes, offset + 4)
      : decodeUint32BE(bytes, offset + 4);
    if (frameSize <= 0 || offset + 10 + frameSize > endLimit) {
      break;
    }
    const frameData = bytes.subarray(offset + 10, offset + 10 + frameSize);
    offset += 10 + frameSize;

    if (id === "TIT2" && frameData.length > 1) {
      const text = decodeText(frameData[0] ?? 0, frameData.subarray(1));
      if (text) {
        metadata.title = text;
      }
    } else if (id === "TPE1" && frameData.length > 1) {
      const text = decodeText(frameData[0] ?? 0, frameData.subarray(1));
      if (text) {
        metadata.artist = text;
      }
    } else if (id === "TALB" && frameData.length > 1) {
      const text = decodeText(frameData[0] ?? 0, frameData.subarray(1));
      if (text) {
        metadata.album = text;
      }
    } else if (id === "USLT" && !metadata.lyrics) {
      const lyrics = parseUsltFrame(frameData);
      if (lyrics) {
        metadata.lyrics = lyrics;
      }
    } else if (id === "APIC" && !metadata.coverBytes) {
      const cover = parseApicFrame(frameData);
      if (cover) {
        metadata.coverBytes = cover.bytes;
        metadata.coverMimeType = cover.mimeType;
      }
    }
  }

  return metadata;
}
