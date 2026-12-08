import { filesPath, filesRequest } from "../../../../src/files/api";
import { filesDeps } from "../../../../src/files/runtime";
import { errorResponse } from "../../../../src/membership/api";
import { identify } from "../../../../src/membership/current";

/**
 * Files (docs/files.md), for Slice OS's own pages: /api/files lists a person's files, and the
 * addresses under it take uploads in pieces, send a file's bytes, and rename, share, delete and
 * restore it. Every request is from a signed-in, active member, and every change must come
 * from Slice OS's own page. While Files is switched off, every address answers that it is.
 */
export async function GET(request: Request) {
  try {
    const identity = await identify(request);
    return await filesRequest(request, filesPath(request), identity, filesDeps());
  } catch (error) {
    return errorResponse(error);
  }
}
export const POST = GET;
export const PUT = GET;
export const PATCH = GET;
export const DELETE = GET;
