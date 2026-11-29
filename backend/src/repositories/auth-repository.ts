import { Prisma } from "@prisma/client";

import { prisma } from "../db/prisma.js";
import { HttpError } from "../errors/http-error.js";
import type { PublicUser, UserCredentials } from "../types/public-user.js";

export interface AuthRepository {
  findCredentialsByEmail(email: string): Promise<UserCredentials | null>;
  findPublicById(id: string): Promise<PublicUser | null>;
  createUser(input: {
    email: string;
    passwordHash: string;
    displayName: string;
  }): Promise<PublicUser>;
}

const publicUserSelect = {
  id: true,
  email: true,
  displayName: true,
} satisfies Prisma.UserSelect;

export class PrismaAuthRepository implements AuthRepository {
  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    return prisma.user.findUnique({
      where: { email },
      select: {
        ...publicUserSelect,
        passwordHash: true,
      },
    });
  }

  async findPublicById(id: string): Promise<PublicUser | null> {
    return prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  async createUser(input: {
    email: string;
    passwordHash: string;
    displayName: string;
  }): Promise<PublicUser> {
    try {
      return await prisma.user.create({
        data: input,
        select: publicUserSelect,
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === "P2002"
      ) {
        throw new HttpError(409, "EMAIL_ALREADY_REGISTERED", "No se pudo crear la cuenta.");
      }
      throw error;
    }
  }
}
