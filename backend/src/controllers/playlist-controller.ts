import type { Request, Response } from "express";

import { authenticatedUserId } from "./authenticated-user.js";
import type { PlaylistService } from "../services/playlist-service.js";
import type { CatalogQuery } from "../validators/catalog-schemas.js";
import type {
  PlaylistAddTracks,
  PlaylistCreate,
  PlaylistMemberInvite,
  PlaylistMemberUpdate,
  PlaylistOrder,
  PlaylistParams,
  PlaylistPatch,
  PlaylistTrackParams,
  PlaylistMemberParams,
} from "../validators/playlist-schemas.js";

export function createPlaylistController(service: PlaylistService) {
  return {
    list: async (
      query: CatalogQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(
        await service.list(query, response.locals.authenticatedUser?.id),
      );
    },
    create: async (
      input: PlaylistCreate,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(201).json(
        await service.create(authenticatedUserId(response), input),
      );
    },
    get: async (
      params: PlaylistParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(
        await service.get(params.playlistId, response.locals.authenticatedUser?.id),
      );
    },
    update: async (
      input: { params: PlaylistParams; body: PlaylistPatch },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(await service.update(
        input.params.playlistId,
        authenticatedUserId(response),
        input.body,
      ));
    },
    delete: async (
      params: PlaylistParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.delete(params.playlistId, authenticatedUserId(response));
      response.status(204).end();
    },
    tracks: async (
      input: { params: PlaylistParams; query: CatalogQuery },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(await service.listTracks(
        input.params.playlistId,
        input.query,
        response.locals.authenticatedUser?.id,
      ));
    },
    addTracks: async (
      input: { params: PlaylistParams; body: PlaylistAddTracks },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(201).json(await service.addTracks(
        input.params.playlistId,
        authenticatedUserId(response),
        input.body,
      ));
    },
    removeTrack: async (
      params: PlaylistTrackParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.removeTrack(
        params.playlistId,
        params.trackId,
        authenticatedUserId(response),
      );
      response.status(204).end();
    },
    reorder: async (
      input: { params: PlaylistParams; body: PlaylistOrder },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.reorder(
        input.params.playlistId,
        authenticatedUserId(response),
        input.body,
      );
      response.status(204).end();
    },
    members: async (
      params: PlaylistParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(await service.listMembers(
        params.playlistId,
        authenticatedUserId(response),
      ));
    },
    setMemberRole: async (
      input: { params: PlaylistMemberParams; body: PlaylistMemberUpdate },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.setMemberRole(
        input.params.playlistId,
        input.params.userId,
        authenticatedUserId(response),
        input.body,
      );
      response.status(204).end();
    },
    inviteMember: async (
      input: { params: PlaylistParams; body: PlaylistMemberInvite },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.inviteMemberByEmail(
        input.params.playlistId,
        authenticatedUserId(response),
        input.body,
      );
      response.status(204).end();
    },
    removeMember: async (
      params: PlaylistMemberParams,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      await service.removeMember(
        params.playlistId,
        params.userId,
        authenticatedUserId(response),
      );
      response.status(204).end();
    },
  };
}
