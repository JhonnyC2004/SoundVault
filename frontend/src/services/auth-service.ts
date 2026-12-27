import { AuthMeResponseSchema, type AuthUser } from "../schemas/auth";
import { ApiRequestError, clearCachedCsrfToken, getApiClient } from "./api-client";

export type AuthStatus = "checking" | "authenticated" | "anonymous" | "unavailable";

export interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials extends LoginCredentials {
  displayName: string;
}

const initialState: AuthState = {
  status: "checking",
  user: null,
};

export class AuthService {
  private readonly listeners = new Set<() => void>();
  private state: AuthState = initialState;
  private initialization: Promise<void> | null = null;

  constructor(
    private readonly loadUser: () => Promise<AuthUser> = async () => {
      const response = await getApiClient().getJson(
        "/auth/me",
        AuthMeResponseSchema,
      );
      return response.user;
    },
  ) {}

  getSnapshot = (): AuthState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  initialize(): Promise<void> {
    if (!this.initialization) {
      this.initialization = this.loadSession();
    }
    return this.initialization;
  }

  async isAuthenticated(): Promise<boolean> {
    await this.initialize();
    return this.state.status === "authenticated";
  }

  async refresh(): Promise<void> {
    this.initialization = null;
    this.update(initialState);
    await this.initialize();
  }

  async login(credentials: LoginCredentials): Promise<AuthUser> {
    const response = await getApiClient().postJson(
      "/auth/login",
      credentials,
      AuthMeResponseSchema,
    );
    this.initialization = Promise.resolve();
    this.update({ status: "authenticated", user: response.user });
    return response.user;
  }

  async register(credentials: RegisterCredentials): Promise<AuthUser> {
    const response = await getApiClient().postJson(
      "/auth/register",
      credentials,
      AuthMeResponseSchema,
    );
    this.initialization = Promise.resolve();
    this.update({ status: "authenticated", user: response.user });
    return response.user;
  }

  async logout(): Promise<void> {
    try {
      await getApiClient().postJson(
        "/auth/logout",
        {},
        AuthMeResponseSchema.partial(),
      );
    } catch (error: unknown) {
      // /auth/logout returns 204 No Content (INVALID_RESPONSE from postJson) or 401 when already expired.
      if (
        error instanceof ApiRequestError
        && (error.status === 204 || error.status === 401 || error.code === "INVALID_RESPONSE")
      ) {
        // Expected when server returns 204 with empty body or session already expired.
      } else {
        throw error;
      }
    }
    this.markUnauthenticated();
  }

  markUnauthenticated(): void {
    clearCachedCsrfToken();
    this.initialization = Promise.resolve();
    this.update({ status: "anonymous", user: null });
  }

  private async loadSession(): Promise<void> {
    this.update(initialState);
    try {
      this.update({
        status: "authenticated",
        user: await this.loadUser(),
      });
    } catch (error: unknown) {
      this.update({
        status: error instanceof ApiRequestError && error.status === 401
          ? "anonymous"
          : "unavailable",
        user: null,
      });
    }
  }

  private update(state: AuthState): void {
    this.state = state;
    for (const listener of this.listeners) {
      listener();
    }
  }
}

let singleton: AuthService | undefined;

export function getAuthService(): AuthService {
  singleton ??= new AuthService();
  return singleton;
}
