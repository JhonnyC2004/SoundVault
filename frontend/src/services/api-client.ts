import { z } from "zod";

const CsrfResponseSchema = z.object({
  csrfToken: z.string().min(1),
}).strict();

const ApiErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
  }).strict(),
}).strict();

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId: string | null,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export class ApiClient {
  private csrfToken: string | undefined;
  private csrfRequest: Promise<string> | undefined;

  constructor(
    private readonly baseUrl: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  getJson<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    return this.requestJson(path, schema, { method: "GET" });
  }

  async postJson<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const csrfToken = await this.getCsrfToken();
    return this.requestJson(path, schema, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify(body),
    });
  }

  async postForm<T>(
    path: string,
    body: FormData,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const csrfToken = await this.getCsrfToken();
    return this.requestJson(path, schema, {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
      body,
    });
  }

  private async getCsrfToken(): Promise<string> {
    if (this.csrfToken) {
      return this.csrfToken;
    }
    if (!this.csrfRequest) {
      this.csrfRequest = this.requestJson(
        "/auth/csrf",
        CsrfResponseSchema,
        { method: "GET" },
      ).then(({ csrfToken }) => {
        this.csrfToken = csrfToken;
        return csrfToken;
      }).finally(() => {
        this.csrfRequest = undefined;
      });
    }
    return this.csrfRequest;
  }

  private async requestJson<T>(
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit,
  ): Promise<T> {
    const response = await this.fetcher.call(
      globalThis,
      `${this.baseUrl.replace(/\/+$/, "")}${path}`,
      {
        ...init,
        credentials: "include",
        headers: {
          Accept: "application/json",
          ...init.headers,
        },
      },
    );

    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch {
      throw new ApiRequestError(
        response.status,
        "INVALID_RESPONSE",
        "El servidor devolvió una respuesta no válida.",
        null,
      );
    }

    if (!response.ok) {
      const error = ApiErrorResponseSchema.safeParse(responseBody);
      if (error.success && error.data.error.code === "CSRF_INVALID") {
        this.csrfToken = undefined;
      }
      throw new ApiRequestError(
        response.status,
        error.success ? error.data.error.code : "REQUEST_FAILED",
        error.success ? error.data.error.message : "La solicitud no se pudo completar.",
        error.success ? error.data.error.requestId : null,
      );
    }

    const parsed = schema.safeParse(responseBody);
    if (!parsed.success) {
      throw new ApiRequestError(
        response.status,
        "INVALID_RESPONSE",
        "El servidor devolvió una respuesta no válida.",
        null,
      );
    }
    return parsed.data;
  }
}

let singleton: ApiClient | undefined;

function configuredApiBaseUrl(): string {
  const baseUrl = import.meta.env.VITE_API_BASE_URL;
  if (typeof baseUrl !== "string" || !baseUrl) {
    throw new Error("VITE_API_BASE_URL must be configured before using the API client.");
  }
  return baseUrl;
}

export function getApiClient(): ApiClient {
  singleton ??= new ApiClient(configuredApiBaseUrl());
  return singleton;
}
