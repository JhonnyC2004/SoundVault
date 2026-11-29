import cors from "cors";

export function createCorsMiddleware(allowedOrigin: string) {
  return cors({
    origin: allowedOrigin,
    credentials: true,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    maxAge: 600,
  });
}
