import { useSyncExternalStore } from "react";

import { getAuthService } from "../services/auth-service";

export function useAuthStore() {
  const service = getAuthService();
  return useSyncExternalStore(
    service.subscribe,
    service.getSnapshot,
    service.getSnapshot,
  );
}
