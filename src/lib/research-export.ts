import { randomUUID } from "node:crypto";

export type ResearchAssessment = {
  user_id: string;
  kind: string;
  result: unknown;
};

type Score = { score: number; total: number };
function readScore(value: unknown): Score | null {
  if (!value || typeof value !== "object") return null;
  const { score, total } = value as Partial<Score>;
  if (!Number.isInteger(score) || !Number.isInteger(total) || total! <= 0 || score! < 0 || score! > total!) return null;
  return { score: score!, total: total! };
}

export const researchColumns = ["participant_id", "pair_status", "pre_score", "pre_total", "post_score", "post_total", "score_change_pp"] as const;

/** Export-scoped random identifiers pair observations without exposing account IDs or persistent linkage. */
export function researchCsv(rows: ResearchAssessment[]): string {
  const pairs = new Map<string, { pre?: Score; post?: Score }>();
  for (const row of rows) {
    if (row.kind !== "pre" && row.kind !== "post") continue;
    const score = readScore(row.result);
    if (!score) continue;
    const pair = pairs.get(row.user_id) ?? {};
    pair[row.kind] = score;
    pairs.set(row.user_id, pair);
  }
  const values = Array.from(pairs.values(), ({ pre, post }) => ({
    participant: randomUUID(),
    status: pre && post ? "paired" : pre ? "pre_only" : "post_only",
    pre: pre?.score ?? "", preTotal: pre?.total ?? "",
    post: post?.score ?? "", postTotal: post?.total ?? "",
    delta: pre && post ? Number(((post.score / post.total - pre.score / pre.total) * 100).toFixed(2)) : ""
  }));
  // Avoid revealing account or completion ordering; no original IDs/dates even in CSV ordering.
  values.sort((a, b) => a.participant.localeCompare(b.participant));
  return "\uFEFF" + [researchColumns.join(","), ...values.map(v => [v.participant, v.status, v.pre, v.preTotal, v.post, v.postTotal, v.delta].join(","))].join("\r\n");
}
