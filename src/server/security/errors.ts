export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    statusCode = 400,
    code = "BAD_REQUEST",
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorResponsePayload(err: unknown): {
  status: number;
  body: { error: string; code: string; details?: unknown };
} {
  if (err instanceof AppError) {
    return {
      status: err.statusCode,
      body: {
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      },
    };
  }
  console.error("[API Error]", err);
  return {
    status: 500,
    body: {
      error: "An unexpected server error occurred. Please try again.",
      code: "INTERNAL_ERROR",
    },
  };
}
