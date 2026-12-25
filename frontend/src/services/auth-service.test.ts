import { describe, expect, it, vi } from "vitest";

import type { AuthUser } from "../schemas/auth";
import { ApiRequestError } from "./api-client";
import { AuthService } from "./auth-service";

const user: AuthUser = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "listener@example.test",
  displayName: "Listener",
};

describe("AuthService", () => {
  it("coalesces session checks and treats a 401 as an anonymous session", async () => {
    const loadUser = vi.fn(() => Promise.reject(
      new ApiRequestError(401, "UNAUTHENTICATED", "Sesión no válida.", null),
    ));
    const auth = new AuthService(loadUser);

    await Promise.all([
      auth.initialize(),
      auth.initialize(),
      auth.isAuthenticated(),
    ]);

    expect(loadUser).toHaveBeenCalledTimes(1);
    expect(auth.getSnapshot()).toEqual({ status: "anonymous", user: null });
    expect(await auth.isAuthenticated()).toBe(false);
    expect(loadUser).toHaveBeenCalledTimes(1);
  });

  it("shows unavailable on network errors and recovers after an explicit refresh", async () => {
    const loadUser = vi.fn<() => Promise<AuthUser>>()
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce(user);
    const auth = new AuthService(loadUser);

    await auth.initialize();
    expect(auth.getSnapshot()).toEqual({ status: "unavailable", user: null });

    await auth.refresh();
    expect(auth.getSnapshot()).toEqual({ status: "authenticated", user });
    expect(loadUser).toHaveBeenCalledTimes(2);
  });

  it("does not recheck after a protected request invalidates the session", async () => {
    const loadUser = vi.fn(async () => user);
    const auth = new AuthService(loadUser);

    await auth.initialize();
    auth.markUnauthenticated();

    expect(await auth.isAuthenticated()).toBe(false);
    expect(loadUser).toHaveBeenCalledTimes(1);
  });
});
