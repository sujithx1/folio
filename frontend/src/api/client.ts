import createClient from "openapi-fetch";
import type { paths } from "./schema";

/** Empty in production: the API is served from the same address as the app (see deploy/Caddyfile). */
export const API_URL: string = import.meta.env.VITE_API_URL ?? "";

export const api = createClient<paths>({ baseUrl: API_URL, credentials: "include" });

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Unwraps an openapi-fetch result, throwing ApiError on failure. */
export async function unwrap<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await promise;
  if (error !== undefined || !response.ok) {
    const message = (error as { error?: string } | undefined)?.error ?? `Request failed (${response.status})`;
    throw new ApiError(response.status, message);
  }
  return data as T;
}
