import { AuthMeResponseSchema, type AuthUser } from "../schemas/auth";
import { ApiRequestError, getApiClient } from "./api-client";

export type AuthStatus = "checking" | "authenticated" | "anonymous" | "unavailable";

export interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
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

  markUnauthenticated(): void {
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
