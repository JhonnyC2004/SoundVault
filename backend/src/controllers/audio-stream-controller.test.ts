import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";

import { attachStreamCancellation } from "./audio-stream-controller.js";

describe("audio stream disconnect handling", () => {
  it("destroys the storage stream when the client disconnects", () => {
    const request = new EventEmitter();
    const response = Object.assign(new EventEmitter(), { writableEnded: false });
    const audio = new PassThrough();

    attachStreamCancellation(audio, request, response);
    response.emit("close");

    expect(audio.destroyed).toBe(true);
  });

  it("does not interrupt a response that has already ended", () => {
    const request = new EventEmitter();
    const response = Object.assign(new EventEmitter(), { writableEnded: true });
    const audio = new PassThrough();

    attachStreamCancellation(audio, request, response);
    response.emit("close");

    expect(audio.destroyed).toBe(false);
    audio.destroy();
  });
});
