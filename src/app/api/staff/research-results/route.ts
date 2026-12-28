import { researchCsv, type ResearchAssessment } from "@/lib/research-export";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    await requireStaff(true);
    sameOrigin(request);
    const form = await request.formData();
    const cohort = form.get("cohort");
    if (form.get("authorized") !== "yes" || typeof cohort !== "string" || cohort.length > 20000) throw new HttpError(400, "Укажите согласованную выборку.");
    const ids = [...new Set(cohort.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    if (!ids.length || ids.length > 500 || ids.some(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))) throw new HttpError(400, "Укажите до 500 ID аккаунтов в формате UUID.");
    // Query only fields needed to pair completed independent assessments, not tutorial scores.
    const db = getSupabaseAdmin();
    const rows: ResearchAssessment[] = [];
    const cutoff = new Date().toISOString();
    // Unique (user_id, kind), at most 2 records/participant; 100 per query avoids result and URL limits.
    for (let offset = 0; offset < ids.length; offset += 100) {
      const page = await db.from("learning_assessments").select("user_id,kind,result").in("user_id", ids.slice(offset, offset + 100)).lte("completed_at", cutoff);
      if (page.error) throw page.error;
      rows.push(...page.data);
    }
    return new Response(researchCsv(rows), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="marketlab-research-results.csv"', "Cache-Control": "private, no-store"
    } });
  } catch (error) { return staffError(error); }
}
