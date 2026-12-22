import { classUser, integer, object, uuid } from "@/lib/server/classes";
import { json, sameOrigin, staffError, HttpError } from "@/lib/server/staff-auth";
import { tournamentRpc } from "@/lib/server/tournaments";
import { refreshStorageQuotes } from "@/lib/server/storage";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { storageOrder } from "@/lib/storage";

export async function GET(request: Request) {
  try {
    const student = await classUser();
    const params = new URL(request.url).searchParams;
    const room = uuid(params.get("room"));
    const page = integer(Number(params.get("page") ?? 1), 1, 100000);
    const state = () => tournamentRpc("class_practice_state", {
      p_class: room, p_student: student.id, p_offset: (page - 1) * 10
    });
    const data = await state();
    // Only members may trigger a refresh. Read back the authoritative quote after an update.
    if (data.quotes.some((q: { quoted_at: string | null }) => !q.quoted_at || Date.now() - Date.parse(q.quoted_at) >= 300000)
      && await refreshStorageQuotes()) return json(await state());
    return json(data);
  } catch (error) { return staffError(error); }
}

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const student = await classUser();
    await enforceRequestLimit(request, "class-practice", 60);
    const body = object(await request.json());
    const room = uuid(body.room);
    const close = body.action === "close";
    if (!close && body.action !== "buy" && body.action !== "sell") throw new HttpError(400, "Проверьте введённые данные.");
    let order;
    try { order = close ? null : storageOrder(body); }
    catch { throw new HttpError(400, "Проверьте монету и количество."); }
    return json(await tournamentRpc("class_practice_order", {
      p_student: student.id, p_class: room, p_action: body.action,
      p_trade: close ? uuid(body.trade) : null, p_symbol: order?.symbol ?? null,
      p_quantity: order?.quantity ?? null, p_request: order?.request_id ?? null
    }));
  } catch (error) { return staffError(error); }
}
