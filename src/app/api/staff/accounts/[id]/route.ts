import { json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { manageStaff, staffValues } from "@/lib/server/staff-management";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request);
    await requireStaff(true);
    return json(await manageStaff((await context.params).id, await staffValues(await request.json())));
  } catch (error) { return staffError(error); }
}
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try { sameOrigin(request); await requireStaff(true); return json(await manageStaff((await context.params).id, {}, true)); }
  catch (error) { return staffError(error); }
}
