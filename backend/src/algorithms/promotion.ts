// End-of-year result and promotion of a student (pure functions, no database).
// Year score of a subject = weighted mean of the two term results. The rules come from settings.promotion_rules.
// Grade 12 is decided by the official baccalaureate exam (with a supplementary session), not by the school results.

export type Outcome = "PROMOTED" | "REPEAT" | "TRANSFERRED" | "GRADUATED" | "PENDING";

export interface PromotionRules {
  passMark: number;            // a subject passes when its year score ≥ passMark
  minAverage: number;          // the year average needed to pass
  maxFailedSubjects: number;   // failed subjects still allowed with a passing average
  termWeights: [number, number];
  maxRepeatsPerStage: number;  // after this many repeats in the stage, a failing student is transferred instead of repeating
  autoPromoteGrades: number[]; // grades promoted whatever the results
  sectionCapacity: number;     // default capacity of a new section
}

export const DEFAULT_RULES: PromotionRules = {
  passMark: 50, minAverage: 50, maxFailedSubjects: 2, termWeights: [0.5, 0.5],
  maxRepeatsPerStage: 1, autoPromoteGrades: [], sectionCapacity: 25,
};

/** Reads the JSON of settings.promotion_rules (snake_case) with defaults for missing keys. */
export function parseRules(raw: Record<string, unknown> | null | undefined): PromotionRules {
  const r = raw ?? {};
  const num = (k: string, d: number) => (typeof r[k] === "number" && Number.isFinite(r[k]) ? (r[k] as number) : d);
  const w = Array.isArray(r.term_weights) && r.term_weights.length === 2 ? (r.term_weights as number[]).map(Number) : [0.5, 0.5];
  const sum = (w[0] ?? 0) + (w[1] ?? 0) || 1;
  return {
    passMark: num("pass_mark", DEFAULT_RULES.passMark),
    minAverage: num("min_average", DEFAULT_RULES.minAverage),
    maxFailedSubjects: num("max_failed_subjects", DEFAULT_RULES.maxFailedSubjects),
    termWeights: [(w[0] ?? 0) / sum, (w[1] ?? 0) / sum],
    maxRepeatsPerStage: num("max_repeats_per_stage", DEFAULT_RULES.maxRepeatsPerStage),
    autoPromoteGrades: Array.isArray(r.auto_promote_grades) ? (r.auto_promote_grades as unknown[]).map(Number) : [],
    sectionCapacity: Math.max(1, num("section_capacity", DEFAULT_RULES.sectionCapacity)),
  };
}

/** Last grade of each stage (حلقة): 1 → 6, 2 → 9, 3 → 12. */
export const STAGE_LAST: Record<number, number> = { 1: 6, 2: 9, 3: 12 };

export interface SubjectScores { subject: string; term1: number | null; term2: number | null }

export interface StudentInput {
  gradeLevel: number;
  stage: number;
  subjects: SubjectScores[];
  repeatsInStage: number;               // repeat enrollments of this student in the current stage (the current one included)
  bacc?: { result: "PASSED" | "SUPPLEMENTARY" | "FAILED" | null; supplementary: "PASSED" | "FAILED" | null };
  override?: { outcome: "PROMOTED" | "REPEAT" | "TRANSFERRED" | "PENDING"; reason: string } | null;
}

export interface SubjectResult { subject: string; term1: number | null; term2: number | null; year: number | null; passed: boolean | null }

export interface Decision {
  suggested: Outcome;
  outcome: Outcome;
  targetGrade: number | null;
  leavesSchool: boolean;
  yearAverage: number | null;
  failedSubjects: number;
  missingSubjects: number;
  details: SubjectResult[];
  reason: string;
  isException: boolean;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

function target(outcome: Outcome, grade: number, stage: number): { targetGrade: number | null; leavesSchool: boolean } {
  if (outcome === "PROMOTED" || outcome === "TRANSFERRED") {
    const next = grade + 1;
    return { targetGrade: next, leavesSchool: next > (STAGE_LAST[stage] ?? 12) };
  }
  if (outcome === "REPEAT") return { targetGrade: grade, leavesSchool: false };
  return { targetGrade: null, leavesSchool: outcome === "GRADUATED" };
}

export function decideStudent(input: StudentInput, rules: PromotionRules): Decision {
  const [w1, w2] = rules.termWeights;
  const details: SubjectResult[] = input.subjects.map((s) => {
    const year = s.term1 != null && s.term2 != null ? round2(s.term1 * w1 + s.term2 * w2) : null;
    return { subject: s.subject, term1: s.term1, term2: s.term2, year, passed: year == null ? null : year >= rules.passMark };
  });
  const scored = details.filter((d) => d.year != null);
  const missing = details.length - scored.length;
  const failed = scored.filter((d) => d.passed === false).length;
  const average = scored.length ? round2(scored.reduce((a, d) => a + (d.year as number), 0) / scored.length) : null;
  const failedNames = scored.filter((d) => d.passed === false).map((d) => d.subject);

  let suggested: Outcome;
  let reason: string;
  if (input.gradeLevel === 12) {
    const b = input.bacc ?? { result: null, supplementary: null };
    if (!b.result) { suggested = "PENDING"; reason = "لم تُدخل نتيجة الشهادة الثانوية بعد"; }
    else if (b.result === "PASSED") { suggested = "GRADUATED"; reason = "ناجح في الشهادة الثانوية"; }
    else if (b.result === "FAILED") { suggested = "REPEAT"; reason = "راسب في الشهادة الثانوية"; }
    else if (!b.supplementary) { suggested = "PENDING"; reason = "بانتظار نتيجة الدورة التكميلية"; }
    else if (b.supplementary === "PASSED") { suggested = "GRADUATED"; reason = "ناجح في الدورة التكميلية"; }
    else { suggested = "REPEAT"; reason = "راسب في الدورة التكميلية"; }
  } else if (details.length === 0) {
    suggested = "PENDING"; reason = "لا توجد محصّلات لهذا الطالب";
  } else if (missing > 0) {
    suggested = "PENDING"; reason = `لم تصدر نتيجة ${missing} ${missing === 1 ? "مادة" : "مواد"} بعد`;
  } else if (rules.autoPromoteGrades.includes(input.gradeLevel)) {
    suggested = "PROMOTED"; reason = `ترفيع تلقائي للصف ${input.gradeLevel} حسب التعليمات`;
  } else if (failed <= rules.maxFailedSubjects && (average ?? 0) >= rules.minAverage) {
    suggested = "PROMOTED";
    reason = failed ? `ناجح بمعدل ${average} مع رسوب في ${failedNames.join("، ")}` : `ناجح بمعدل ${average}`;
  } else {
    const why = (average ?? 0) < rules.minAverage
      ? `المعدل ${average} أقل من ${rules.minAverage}`
      : `راسب في ${failed} مواد (${failedNames.join("، ")}) والحد ${rules.maxFailedSubjects}`;
    if (input.repeatsInStage >= rules.maxRepeatsPerStage) {
      suggested = "TRANSFERRED"; reason = `${why}؛ استنفد مرات الإعادة في الحلقة فيُنقل إلى الصف التالي`;
    } else {
      suggested = "REPEAT"; reason = `${why}؛ يعيد الصف`;
    }
  }

  let outcome = suggested;
  let isException = false;
  if (input.override) {
    isException = true;
    outcome = input.override.outcome;
    if (input.gradeLevel === 12 && (outcome === "PROMOTED" || outcome === "TRANSFERRED")) outcome = "GRADUATED";
    reason = `استثناء من المدير: ${input.override.reason.trim()} (المقترح: ${reason})`;
  }
  return { suggested, outcome, ...target(outcome, input.gradeLevel, input.stage), yearAverage: average, failedSubjects: failed, missingSubjects: missing, details, reason, isException };
}

// ---------------------------------------------------------------- distribution on the sections of the next year
export interface PlacedStudent { id: number; name: string; average: number | null; track: string | null }
export interface TargetSection { id: number; track: string | null; capacity: number; taken: number }

/**
 * Spreads students over the sections of one grade with the same track: best averages first, dealt in a "snake" order
 * (1,2,3,3,2,1…) so every section gets a similar mix of levels. A section never exceeds its capacity.
 * Returns student id → section id, and the students that did not fit.
 */
export function distribute(students: PlacedStudent[], sections: TargetSection[]): { placement: Map<number, number>; unplaced: number[] } {
  const placement = new Map<number, number>();
  const unplaced: number[] = [];
  const tracks = new Set(students.map((s) => s.track ?? ""));
  for (const t of tracks) {
    const group = students
      .filter((s) => (s.track ?? "") === t)
      .sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name, "ar"));
    const secs = sections.filter((s) => (s.track ?? "") === t).map((s) => ({ ...s }));
    let i = 0;
    let dir = 1;
    for (const st of group) {
      const free = secs.filter((s) => s.taken < s.capacity);
      if (!free.length) { unplaced.push(st.id); continue; }
      // walk the snake until a section with room is found
      let guard = 0;
      while (secs[i]!.taken >= secs[i]!.capacity && guard++ < secs.length * 2) {
        i += dir;
        if (i >= secs.length) { i = secs.length - 1; dir = -1; } else if (i < 0) { i = 0; dir = 1; }
      }
      const sec = secs[i]!;
      sec.taken++;
      placement.set(st.id, sec.id);
      i += dir;
      if (i >= secs.length) { i = secs.length - 1; dir = -1; } else if (i < 0) { i = 0; dir = 1; }
    }
  }
  return { placement, unplaced };
}
