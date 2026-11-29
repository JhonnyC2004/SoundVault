import type { PublicUser } from "./public-user.js";

declare module "express-serve-static-core" {
  interface Locals {
    requestId: string;
    authenticatedUser?: PublicUser;
  }
}
