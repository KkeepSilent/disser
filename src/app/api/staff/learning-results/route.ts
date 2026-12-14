import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireStaff, staffError } from "@/lib/server/staff-auth";

export async function GET() {
  try {
    await requireStaff(true);
    const query = () => getSupabaseAdmin().from("learning_assessments").select("user_id,kind,result,metrics,completed_at,app_users!inner(username)").not("completed_at", "is", null).order("completed_at").order("id");
    const first = await query().range(0, 499);
    if (first.error) throw first.error;
    const data = first.data;
    for (let offset = 500; data.length === offset; offset += 500) {
      const page = await query().range(offset, offset + 499);
      if (page.error) throw page.error;
      data.push(...page.data);
    }
    const cell = (value: unknown) => { let text = String(value ?? ""); if (typeof value !== "number" && /^[=+@\-\t\r]/.test(text)) text = `'${text}`; return `"${text.replace(/"/g, '""')}"`; };
    const rows = [["user_id", "username", "assessment", "score", "total", "trade_count", "average_notional_usd", "stop_usage_percent", "completed_at"], ...data.map(row => [row.user_id, (row.app_users as unknown as { username: string }).username, row.kind, row.result?.score, row.result?.total, row.metrics?.trade_count, row.metrics?.average_notional, row.metrics?.stop_usage_percent, row.completed_at])];
    return new Response("\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="trademind-learning-results.csv"', "Cache-Control": "private, no-store" } });
  } catch (error) { return staffError(error); }
}
