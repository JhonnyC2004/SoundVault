import {
  PlaylistMembersSchema,
  PlaylistPageSchema,
  PlaylistSummarySchema,
  PlaylistTracksPageSchema,
  type PlaylistRole,
} from "../schemas/playlist";
import { ApiClient, getApiClient } from "./api-client";

export interface PlaylistInput {
  name: string;
  description?: string;
  visibility?: "PRIVATE" | "PUBLIC";
}

export interface PlaylistPatch {
  name?: string;
  description?: string | null;
  visibility?: "PRIVATE" | "PUBLIC";
}

export class PlaylistService {
  constructor(private readonly api: ApiClient = getApiClient()) {}

  list(limit = 20, cursor?: string, signal?: AbortSignal) {
    return this.api.getJson(
      this.withQuery("/playlists", { limit, cursor }),
      PlaylistPageSchema,
      signal,
    );
  }

  create(input: PlaylistInput) {
    return this.api.postJson("/playlists", input, PlaylistSummarySchema);
  }

  get(playlistId: string, signal?: AbortSignal) {
    return this.api.getJson(
      `/playlists/${encodeURIComponent(playlistId)}`,
      PlaylistSummarySchema,
      signal,
    );
  }

  update(playlistId: string, input: PlaylistPatch) {
    return this.api.patchJson(
      `/playlists/${encodeURIComponent(playlistId)}`,
      input,
      PlaylistSummarySchema,
    );
  }

  async delete(playlistId: string): Promise<void> {
    await this.api.deleteVoid(`/playlists/${encodeURIComponent(playlistId)}`);
  }

  listTracks(playlistId: string, limit = 100, cursor?: string, signal?: AbortSignal) {
    return this.api.getJson(
      this.withQuery(
        `/playlists/${encodeURIComponent(playlistId)}/tracks`,
        { limit, cursor },
      ),
      PlaylistTracksPageSchema,
      signal,
    );
  }

  addTracks(playlistId: string, trackIds: string[]) {
    return this.api.postJson(
      `/playlists/${encodeURIComponent(playlistId)}/tracks`,
      { trackIds },
      PlaylistTracksPageSchema,
    );
  }

  async removeTrack(playlistId: string, trackId: string): Promise<void> {
    await this.api.deleteVoid(
      `/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(trackId)}`,
    );
  }

  async reorder(playlistId: string, trackIds: string[]): Promise<void> {
    await this.api.putVoid(
      `/playlists/${encodeURIComponent(playlistId)}/order`,
      { trackIds },
    );
  }

  listMembers(playlistId: string, signal?: AbortSignal) {
    return this.api.getJson(
      `/playlists/${encodeURIComponent(playlistId)}/members`,
      PlaylistMembersSchema,
      signal,
    );
  }

  async setMemberRole(
    playlistId: string,
    userId: string,
    role: Exclude<PlaylistRole, "OWNER" | "PUBLIC">,
  ): Promise<void> {
    await this.api.putVoid(
      `/playlists/${encodeURIComponent(playlistId)}/members/${encodeURIComponent(userId)}`,
      { role },
    );
  }

  async inviteMemberByEmail(
    playlistId: string,
    email: string,
    role: Exclude<PlaylistRole, "OWNER" | "PUBLIC">,
  ): Promise<void> {
    await this.api.postVoid(
      `/playlists/${encodeURIComponent(playlistId)}/members`,
      { email, role },
    );
  }

  async removeMember(playlistId: string, userId: string): Promise<void> {
    await this.api.deleteVoid(
      `/playlists/${encodeURIComponent(playlistId)}/members/${encodeURIComponent(userId)}`,
    );
  }

  private withQuery(
    path: string,
    params: { limit: number; cursor?: string },
  ): string {
    const query = new URLSearchParams({ limit: String(params.limit) });
    if (params.cursor) {
      query.set("cursor", params.cursor);
    }
    return `${path}?${query.toString()}`;
  }
}

let singleton: PlaylistService | undefined;

export function getPlaylistService(): PlaylistService {
  singleton ??= new PlaylistService();
  return singleton;
}
