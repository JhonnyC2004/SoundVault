import { HttpError } from "../errors/http-error.js";
import type {
  PlaylistRecord,
  PlaylistRepository,
} from "../repositories/playlist-repository.js";
import type { TrackRepository } from "../repositories/track-repository.js";
import type { CatalogQuery } from "../validators/catalog-schemas.js";
import type {
  PlaylistAddTracks,
  PlaylistCreate,
  PlaylistMemberInvite,
  PlaylistMemberUpdate,
  PlaylistOrder,
  PlaylistPatch,
} from "../validators/playlist-schemas.js";
import { decodeTrackCursor, encodeTrackCursor } from "./track-cursor.js";
import { decodePlaylistCursor, encodePlaylistCursor } from "./playlist-cursor.js";
import { toPublicTrack } from "./track-service.js";

type PlaylistRole = "OWNER" | "EDITOR" | "VIEWER" | "PUBLIC";

function toPlaylistSummary(
  record: PlaylistRecord,
  role: PlaylistRole,
  trackCount = record._count.tracks,
) {
  return {
    id: record.id,
    ownerId: record.ownerId,
    name: record.name,
    description: record.description,
    visibility: record.visibility,
    trackCount,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    role,
  };
}

export class PlaylistService {
  constructor(
    private readonly repository: PlaylistRepository,
    private readonly trackRepository: TrackRepository,
  ) {}

  async list(
    query: CatalogQuery,
    userId: string | undefined,
  ) {
    const cursor = decodeTrackCursor(query.cursor);
    const records = await this.repository.listAccessible(
      query.limit + 1,
      cursor
        ? { id: cursor.id, createdAt: new Date(cursor.createdAt) }
        : undefined,
      userId,
    );
    const pageRecords = records.slice(0, query.limit);
    const roles = userId
      ? await this.repository.findMemberRoles(
          pageRecords.map(({ id }) => id),
          userId,
        )
      : new Map<string, "EDITOR" | "VIEWER">();
    const visibleTrackCounts = await this.repository.visibleTrackCounts(
      pageRecords.map(({ id }) => id),
      userId,
    );
    const lastRecord = pageRecords.at(-1);
    return {
      items: pageRecords.map((record) => toPlaylistSummary(
        record,
        this.roleFor(record, userId, roles.get(record.id)),
        visibleTrackCounts.get(record.id) ?? 0,
      )),
      nextCursor: records.length > query.limit && lastRecord
        ? encodeTrackCursor({
            id: lastRecord.id,
            createdAt: lastRecord.createdAt.toISOString(),
          })
        : null,
    };
  }

  async create(userId: string, input: PlaylistCreate) {
    const record = await this.repository.create(userId, input);
    return toPlaylistSummary(record, "OWNER");
  }

  async get(playlistId: string, userId: string | undefined) {
    const { record, role } = await this.requireReadable(playlistId, userId);
    const visibleTrackCounts = await this.repository.visibleTrackCounts(
      [record.id],
      userId,
    );
    return toPlaylistSummary(record, role, visibleTrackCounts.get(record.id) ?? 0);
  }

  async update(playlistId: string, userId: string, input: PlaylistPatch) {
    const { record, role } = await this.requireManager(playlistId, userId);
    if (role === "EDITOR" && input.visibility !== undefined) {
      throw new HttpError(403, "FORBIDDEN", "No tienes permiso para cambiar la visibilidad.");
    }
    const updated = await this.repository.update(playlistId, input);
    const visibleTrackCounts = await this.repository.visibleTrackCounts(
      [updated.id],
      userId,
    );
    return toPlaylistSummary(updated, role, visibleTrackCounts.get(record.id) ?? 0);
  }

  async delete(playlistId: string, userId: string): Promise<void> {
    const { record } = await this.requireReadable(playlistId, userId);
    if (record.ownerId !== userId) {
      throw new HttpError(403, "FORBIDDEN", "No tienes permiso para eliminar esta playlist.");
    }
    await this.repository.delete(playlistId);
  }

  async listTracks(
    playlistId: string,
    query: CatalogQuery,
    userId: string | undefined,
  ) {
    await this.requireReadable(playlistId, userId);
    const cursor = decodePlaylistCursor(query.cursor);
    const records = await this.repository.listTracks(
      playlistId,
      query.limit + 1,
      cursor,
      userId,
    );
    const pageRecords = records.slice(0, query.limit);
    const lastRecord = pageRecords.at(-1);
    return {
      items: pageRecords.map((record) => ({
        position: record.position,
        track: toPublicTrack(record.track),
      })),
      nextCursor: records.length > query.limit && lastRecord
        ? encodePlaylistCursor({ position: lastRecord.position })
        : null,
    };
  }

  async addTracks(
    playlistId: string,
    userId: string,
    input: PlaylistAddTracks,
  ) {
    await this.requireManager(playlistId, userId);
    const visibleTrackIds = await this.trackRepository.findVisibleIds(
      input.trackIds,
      userId,
    );
    if (visibleTrackIds.length !== input.trackIds.length) {
      throw new HttpError(404, "NOT_FOUND", "Una o más pistas no están disponibles.");
    }
    await this.repository.appendTracks(playlistId, input.trackIds, userId);
    return this.listTracks(playlistId, { limit: 100 }, userId);
  }

  async removeTrack(playlistId: string, trackId: string, userId: string): Promise<void> {
    await this.requireManager(playlistId, userId);
    if (!await this.repository.removeTrack(playlistId, trackId)) {
      throw new HttpError(404, "NOT_FOUND", "Pista no encontrada en la playlist.");
    }
  }

  async reorder(
    playlistId: string,
    userId: string,
    input: PlaylistOrder,
  ): Promise<void> {
    await this.requireManager(playlistId, userId);
    await this.repository.reorderTracks(playlistId, input.trackIds);
  }

  async listMembers(playlistId: string, userId: string) {
    const { role } = await this.requireReadable(playlistId, userId);
    if (role !== "OWNER" && role !== "EDITOR") {
      throw new HttpError(403, "FORBIDDEN", "No tienes permiso para ver los miembros.");
    }
    const members = await this.repository.listMembers(playlistId);
    return {
      items: members.map((member) => ({
        userId: member.userId,
        displayName: member.user.displayName,
        role: member.role,
        createdAt: member.createdAt,
      })),
    };
  }

  async setMemberRole(
    playlistId: string,
    targetUserId: string,
    userId: string,
    input: PlaylistMemberUpdate,
  ): Promise<void> {
    const { record } = await this.requireReadable(playlistId, userId);
    if (record.ownerId !== userId) {
      throw new HttpError(403, "FORBIDDEN", "Solo el propietario puede gestionar miembros.");
    }
    if (targetUserId === record.ownerId) {
      throw new HttpError(400, "VALIDATION_ERROR", "El propietario no puede añadirse como miembro.");
    }
    if (!await this.repository.userExists(targetUserId)) {
      throw new HttpError(404, "NOT_FOUND", "Usuario no encontrado.");
    }
    await this.repository.setMemberRole(playlistId, targetUserId, input.role);
  }

  async inviteMemberByEmail(
    playlistId: string,
    userId: string,
    input: PlaylistMemberInvite,
  ): Promise<void> {
    const { record } = await this.requireReadable(playlistId, userId);
    if (record.ownerId !== userId) {
      throw new HttpError(403, "FORBIDDEN", "Solo el propietario puede gestionar miembros.");
    }
    const targetUserId = await this.repository.findUserIdByEmail(input.email);
    if (!targetUserId) {
      throw new HttpError(
        404,
        "NOT_FOUND",
        "No encontramos ninguna cuenta registrada con ese correo.",
      );
    }
    if (targetUserId === record.ownerId) {
      throw new HttpError(400, "VALIDATION_ERROR", "El propietario no puede añadirse como miembro.");
    }
    await this.repository.setMemberRole(playlistId, targetUserId, input.role);
  }

  async removeMember(
    playlistId: string,
    targetUserId: string,
    userId: string,
  ): Promise<void> {
    const { record } = await this.requireReadable(playlistId, userId);
    if (record.ownerId !== userId) {
      throw new HttpError(403, "FORBIDDEN", "Solo el propietario puede gestionar miembros.");
    }
    await this.repository.removeMember(playlistId, targetUserId);
  }

  private async requireReadable(
    playlistId: string,
    userId: string | undefined,
  ): Promise<{ record: PlaylistRecord; role: PlaylistRole }> {
    const record = await this.repository.findVisibleById(playlistId, userId);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", "Playlist no encontrada.");
    }
    return { record, role: await this.roleOf(record, userId) };
  }

  private async requireManager(
    playlistId: string,
    userId: string,
  ): Promise<{ record: PlaylistRecord; role: "OWNER" | "EDITOR" }> {
    const { record, role } = await this.requireReadable(playlistId, userId);
    if (role !== "OWNER" && role !== "EDITOR") {
      throw new HttpError(403, "FORBIDDEN", "No tienes permiso para modificar esta playlist.");
    }
    return { record, role };
  }

  private async roleOf(
    record: PlaylistRecord,
    userId: string | undefined,
  ): Promise<PlaylistRole> {
    if (userId === record.ownerId) {
      return "OWNER";
    }
    if (userId) {
      const membership = await this.repository.findMemberRole(record.id, userId);
      if (membership) {
        return membership;
      }
    }
    if (record.visibility === "PUBLIC") {
      return "PUBLIC";
    }
    throw new HttpError(404, "NOT_FOUND", "Playlist no encontrada.");
  }

  private roleFor(
    record: PlaylistRecord,
    userId: string | undefined,
    membership: "EDITOR" | "VIEWER" | undefined,
  ): PlaylistRole {
    if (userId === record.ownerId) {
      return "OWNER";
    }
    if (membership) {
      return membership;
    }
    return "PUBLIC";
  }
}
