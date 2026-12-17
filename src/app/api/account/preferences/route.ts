import { accountPreferences } from "@/lib/server/preferences";
import { preferencesInput } from "@/lib/preferences";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
export async function GET() {
  try { return json({ preferences: await accountPreferences() }); } catch (error) { return staffError(error); }
}
export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    await accountPreferences();
    await enforceRequestLimit(request, "account-preferences", 20);
    let values;
    try { values = preferencesInput(await request.json()); } catch { throw new HttpError(400, "Проверьте настройки аккаунта."); }
    return json({ preferences: await accountPreferences(values) });
  } catch (error) { return staffError(error); }
}
