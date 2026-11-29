import { randomBytes } from "node:crypto";
import argon2 from "argon2";

import type { AuthRepository } from "../repositories/auth-repository.js";
import { HttpError } from "../errors/http-error.js";
import type { LoginInput, RegisterInput } from "../validators/auth-schemas.js";
import type { PublicUser } from "../types/public-user.js";
import { SessionTokenService } from "./session-token-service.js";

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export interface AuthResult {
  user: PublicUser;
  token: string;
}

export class AuthService {
  private readonly dummyPasswordHash = argon2.hash(randomBytes(32), ARGON2_OPTIONS);

  constructor(
    private readonly repository: AuthRepository,
    private readonly sessionTokens: SessionTokenService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const passwordHash = await argon2.hash(input.password, ARGON2_OPTIONS);
    const user = await this.repository.createUser({
      email: input.email.toLowerCase(),
      passwordHash,
      displayName: input.displayName,
    });

    return {
      user,
      token: await this.sessionTokens.issue(user.id),
    };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.repository.findCredentialsByEmail(input.email.toLowerCase());
    if (!user) {
      await argon2.verify(await this.dummyPasswordHash, input.password);
      throw new HttpError(401, "INVALID_CREDENTIALS", "Credenciales no válidas.");
    }

    const passwordMatches = await argon2.verify(user.passwordHash, input.password);
    if (!passwordMatches) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Credenciales no válidas.");
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
      token: await this.sessionTokens.issue(user.id),
    };
  }

  async authenticate(token: string): Promise<PublicUser | null> {
    const claims = await this.sessionTokens.verify(token);
    if (!claims) {
      return null;
    }
    return this.repository.findPublicById(claims.userId);
  }
}
