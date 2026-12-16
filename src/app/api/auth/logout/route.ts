import { deleteUserSession, errorResponse } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { clearGoogleRegistration } from "@/lib/server/google-registration";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await deleteUserSession();
    await clearGoogleRegistration();
    return json({ ok: true });
  } catch (error) { return error instanceof HttpError ? staffError(error) : errorResponse(error); }
}
