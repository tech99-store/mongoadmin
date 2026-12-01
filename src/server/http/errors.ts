export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "error",
  ) {
    super(message);
  }
}

export const unauthorized = () => new HttpError(401, "Please sign in", "unauthorized");
export const forbidden = (msg = "You don't have permission for this action") => new HttpError(403, msg, "forbidden");
export const notFound = (msg = "Not found") => new HttpError(404, msg, "not_found");
export const badRequest = (msg: string) => new HttpError(400, msg, "bad_request");
