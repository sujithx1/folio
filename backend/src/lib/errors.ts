import { HTTPException } from "hono/http-exception";

export const badRequest = (message = "Bad request") => new HTTPException(400, { message });
export const unauthorized = (message = "Sign in required") => new HTTPException(401, { message });
export const forbidden = (message = "You don't have access to this") => new HTTPException(403, { message });
export const notFound = (message = "Not found") => new HTTPException(404, { message });
export const conflict = (message = "Conflict") => new HTTPException(409, { message });
