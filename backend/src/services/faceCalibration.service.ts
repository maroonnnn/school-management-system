import pool from "../config/database.js";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import { calibrate } from "../algorithms/otsuThreshold.js";
import { BROWSER_FACE_MODEL, decryptVector, matchThreshold, similarity } from "./face.service.js";
import { readableSchoolIds } from "./scope.service.js";

/** Cap on impostor pairs per school so a large school cannot make the report slow. */
const MAX_PAIRS_PER_SCHOOL = 3000;

export const FACE_MODELS = ["sface-2021dec", BROWSER_FACE_MODEL] as const;

/**
 * Collects labelled similarity scores for one model inside the user's scope, then runs Otsu.
 * Genuine (same person):
 *   enrolment  — the two vectors of one enrolment (different frames of the same capture)
 *   accepted   — accepted face check-ins (only scores at or above the current threshold)
 *   confirmed  — rejected kiosk attempts the principal confirmed: the genuine scores below the threshold
 * Impostor (different people):
 *   pairs      — enrolled staff of the same school compared with each other (the real comparison set)
 *   denied     — rejected attempts the principal denied
 */
export async function faceCalibration(user: AuthenticatedUser, model: string) {
  const ids = await readableSchoolIds(user);
  const schoolFilter = ids === null ? "TRUE" : "s.id = ANY($2::bigint[])";
  const params: unknown[] = ids === null ? [model] : [model, ids];

  const emb = await pool.query(
    `SELECT DISTINCT ON (ea.school_id, fe.employee_id) ea.school_id, fe.employee_id, fe.ciphertext, fe.iv, fe.auth_tag,
            fe.alt_ciphertext, fe.alt_iv, fe.alt_auth_tag
       FROM face_embeddings fe
       JOIN employee_assignments ea ON ea.employee_id = fe.employee_id AND ea.is_active
       JOIN schools s ON s.id = ea.school_id
      WHERE fe.model = $1 AND ${schoolFilter}`,
    params
  );

  const enrolment: number[] = [];
  const pairs: number[] = [];
  const bySchool = new Map<number, Float32Array[]>();
  const seenAlt = new Set<string>();
  for (const r of emb.rows) {
    const v = decryptVector(r.ciphertext, r.iv, r.auth_tag);
    const list = bySchool.get(Number(r.school_id)) ?? [];
    list.push(v);
    bySchool.set(Number(r.school_id), list);
    if (r.alt_ciphertext && !seenAlt.has(String(r.employee_id))) {
      seenAlt.add(String(r.employee_id)); // a teacher in two schools counts once
      enrolment.push(similarity(model, v, decryptVector(r.alt_ciphertext, r.alt_iv, r.alt_auth_tag)));
    }
  }
  for (const list of bySchool.values()) {
    let n = 0;
    for (let i = 0; i < list.length && n < MAX_PAIRS_PER_SCHOOL; i++)
      for (let j = i + 1; j < list.length && n < MAX_PAIRS_PER_SCHOOL; j++, n++) pairs.push(similarity(model, list[i]!, list[j]!));
  }

  const att = await pool.query(
    `SELECT fa.status, fa.score::float AS score
       FROM face_rejected_attempts fa JOIN schools s ON s.id = fa.school_id
      WHERE fa.model = $1 AND fa.status IN ('CONFIRMED', 'DENIED') AND ${schoolFilter}`,
    params
  );
  const confirmed = att.rows.filter((r) => r.status === "CONFIRMED").map((r) => Number(r.score));
  const denied = att.rows.filter((r) => r.status === "DENIED").map((r) => Number(r.score));

  const acc = await pool.query(
    `SELECT ae.match_score::float AS score
       FROM attendance_events ae
       JOIN employee_assignments ea ON ea.id = ae.employee_assignment_id
       JOIN schools s ON s.id = ea.school_id
       LEFT JOIN face_embeddings fe ON fe.employee_id = ea.employee_id
      WHERE (fe.model = $1 OR (fe.employee_id IS NULL AND $1 = '${FACE_MODELS[0]}'))  -- enrolment removed (or demo data) → default model
        AND ae.verification_method = 'FACE' AND ae.verification_status = 'ACCEPTED' AND ae.match_score IS NOT NULL
        AND ae.event_time > now() - interval '180 days' AND ${schoolFilter}`,
    params
  );
  const accepted = acc.rows.map((r) => Number(r.score));

  const min = await pool.query("SELECT value FROM settings WHERE key = 'face_calibration_min_samples'");
  const minSamples = Number(min.rows[0]?.value ?? 30);
  const current = await matchThreshold();

  // Accepted check-ins only show scores ABOVE the current threshold; the confirmed rejected attempts are the genuine
  // scores BELOW it. Together (with the enrolment pairs) they approximate the full genuine distribution — as long as
  // rejected people name themselves and the principal reviews them.
  const genuine = [...enrolment, ...confirmed, ...accepted];
  const impostor = [...pairs, ...denied];
  const result = calibrate(genuine, impostor, current, minSamples);
  const useAccepted = true;
  if (accepted.length && !confirmed.length && !enrolment.length) {
    result.reasons.push("تنبيه: عينات «نفس الشخص» كلها حضور مقبول فوق العتبة الحالية، فالنتيجة تميل للأعلى. تصبح أدق حين تُراجَع المحاولات المرفوضة وتُضاف تسجيلات وجه جديدة.");
  }
  return {
    model,
    currentThreshold: current,
    sources: {
      genuine: { enrolment: enrolment.length, confirmed: confirmed.length, accepted: accepted.length, acceptedUsed: useAccepted },
      impostor: { pairs: pairs.length, denied: denied.length },
    },
    ...result,
  };
}
