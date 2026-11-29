import type { Request, Response } from "express";

import type { CatalogService } from "../services/catalog-service.js";
import type {
  AlbumParams,
  ArtistParams,
  CatalogQuery,
  SearchQuery,
} from "../validators/catalog-schemas.js";

export function createCatalogController(catalogService: CatalogService) {
  return {
    listArtists: async (
      query: CatalogQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(await catalogService.listArtists(
        query,
        response.locals.authenticatedUser?.id,
      ));
    },
    getArtist: async (
      input: { params: ArtistParams; query: CatalogQuery },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(
        await catalogService.getArtist(
          input.params.artistId,
          input.query,
          response.locals.authenticatedUser?.id,
        ),
      );
    },
    listAlbums: async (
      query: CatalogQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(await catalogService.listAlbums(
        query,
        response.locals.authenticatedUser?.id,
      ));
    },
    albumTracks: async (
      input: { params: AlbumParams; query: CatalogQuery },
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(await catalogService.getAlbumTracks(
        input.params.albumId,
        input.query,
        response.locals.authenticatedUser?.id,
      ));
    },
    search: async (
      query: SearchQuery,
      _request: Request,
      response: Response,
    ): Promise<void> => {
      response.status(200).json(await catalogService.search(
        query,
        response.locals.authenticatedUser?.id,
      ));
    },
  };
}
