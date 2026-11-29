import { errors as joseErrors, jwtVerify, SignJWT } from "jose";
import { z } from "zod";

const SessionClaimsSchema = z.object({
  sub: z.string().uuid(),
  iat: z.number().int(),
  exp: z.number().int(),
}).passthrough();

export interface SessionTokenConfiguration {
  secret: string;
  issuer: string;
  audience: string;
  ttlSeconds: number;
}

export class SessionTokenService {
  private readonly secret: Uint8Array;

  constructor(private readonly configuration: SessionTokenConfiguration) {
    this.secret = new TextEncoder().encode(configuration.secret);
  }

  async issue(userId: string, issuedAt = new Date()): Promise<string> {
    const issuedAtSeconds = Math.floor(issuedAt.getTime() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(userId)
      .setIssuer(this.configuration.issuer)
      .setAudience(this.configuration.audience)
      .setIssuedAt(issuedAtSeconds)
      .setExpirationTime(issuedAtSeconds + this.configuration.ttlSeconds)
      .sign(this.secret);
  }

  async verify(token: string, currentDate?: Date): Promise<{ userId: string } | null> {
    try {
      const { payload } = await jwtVerify(token, this.secret, {
        algorithms: ["HS256"],
        issuer: this.configuration.issuer,
        audience: this.configuration.audience,
        ...(currentDate ? { currentDate } : {}),
      });
      const claims = SessionClaimsSchema.safeParse(payload);
      return claims.success ? { userId: claims.data.sub } : null;
    } catch (error: unknown) {
      if (error instanceof joseErrors.JOSEError) {
        return null;
      }
      throw error;
    }
  }
}
