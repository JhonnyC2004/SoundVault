import cors from "cors";

export function createCorsMiddleware(allowedOrigin: string) {
  return cors({
    origin: allowedOrigin,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    maxAge: 600,
  });
}
