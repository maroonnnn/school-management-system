import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_RULES, decideStudent, distribute, parseRules, type StudentInput } from "./promotion.js";

const subj = (scores: [number | null, number | null][]) => scores.map(([term1, term2], i) => ({ subject: `م${i + 1}`, term1, term2 }));
const base = (over: Partial<StudentInput> = {}): StudentInput => ({
  gradeLevel: 8, stage: 2, repeatsInStage: 0, subjects: subj([[70, 80], [60, 60], [90, 70]]), ...over,
});

test("passing student is promoted to the next grade with the weighted year average", () => {
  const d = decideStudent(base(), DEFAULT_RULES);
  assert.equal(d.outcome, "PROMOTED");
  assert.equal(d.targetGrade, 9);
  assert.equal(d.leavesSchool, false);
  assert.equal(d.yearAverage, 71.67);
  assert.equal(d.failedSubjects, 0);
});

test("a missing term result keeps the student pending", () => {
  const d = decideStudent(base({ subjects: subj([[70, null], [60, 60]]) }), DEFAULT_RULES);
  assert.equal(d.outcome, "PENDING");
  assert.equal(d.missingSubjects, 1);
  assert.equal(d.targetGrade, null);
});

test("too many failed subjects → repeat the same grade", () => {
  const d = decideStudent(base({ subjects: subj([[40, 40], [30, 45], [45, 40], [90, 95]]) }), DEFAULT_RULES);
  assert.equal(d.failedSubjects, 3);
  assert.equal(d.outcome, "REPEAT");
  assert.equal(d.targetGrade, 8);
  assert.match(d.reason, /راسب في 3 مواد/);
});

test("failed subjects within the limit and a passing average → promoted", () => {
  const d = decideStudent(base({ subjects: subj([[40, 44], [90, 90], [80, 80]]) }), DEFAULT_RULES);
  assert.equal(d.failedSubjects, 1);
  assert.equal(d.outcome, "PROMOTED");
});

test("a failing student who already repeated in the stage is transferred", () => {
  const d = decideStudent(base({ repeatsInStage: 1, subjects: subj([[30, 30], [35, 40], [20, 30]]) }), DEFAULT_RULES);
  assert.equal(d.outcome, "TRANSFERRED");
  assert.equal(d.targetGrade, 9);
});

test("the last grade of a stage leaves the school", () => {
  const d = decideStudent(base({ gradeLevel: 9 }), DEFAULT_RULES);
  assert.equal(d.outcome, "PROMOTED");
  assert.equal(d.targetGrade, 10);
  assert.equal(d.leavesSchool, true);
});

test("grade 12 follows the baccalaureate and its supplementary session", () => {
  const g = (bacc: StudentInput["bacc"]) => decideStudent(base({ gradeLevel: 12, stage: 3, bacc }), DEFAULT_RULES);
  assert.equal(g({ result: null, supplementary: null }).outcome, "PENDING");
  assert.equal(g({ result: "PASSED", supplementary: null }).outcome, "GRADUATED");
  assert.equal(g({ result: "SUPPLEMENTARY", supplementary: null }).outcome, "PENDING");
  assert.equal(g({ result: "SUPPLEMENTARY", supplementary: "PASSED" }).outcome, "GRADUATED");
  const failed = g({ result: "SUPPLEMENTARY", supplementary: "FAILED" });
  assert.equal(failed.outcome, "REPEAT");
  assert.equal(failed.targetGrade, 12);
});

test("an exception of the principal overrides the suggestion and keeps it in the reason", () => {
  const d = decideStudent(base({ subjects: subj([[30, 30], [35, 40], [20, 30]]), override: { outcome: "PROMOTED", reason: "غياب بعذر طبي" } }), DEFAULT_RULES);
  assert.equal(d.suggested, "REPEAT");
  assert.equal(d.outcome, "PROMOTED");
  assert.equal(d.isException, true);
  assert.match(d.reason, /غياب بعذر طبي/);
});

test("rules are read from the settings JSON with defaults", () => {
  const r = parseRules({ pass_mark: 40, term_weights: [1, 3] });
  assert.equal(r.passMark, 40);
  assert.deepEqual(r.termWeights, [0.25, 0.75]);
  assert.equal(r.sectionCapacity, 25);
});

test("distribution respects capacity, tracks, and balances the levels", () => {
  const students = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: `ط${i}`, average: 100 - i * 5, track: i < 8 ? "A" : "B" }));
  const sections = [
    { id: 1, track: "A", capacity: 4, taken: 0 }, { id: 2, track: "A", capacity: 4, taken: 0 },
    { id: 3, track: "B", capacity: 1, taken: 0 },
  ];
  const { placement, unplaced } = distribute(students, sections);
  const count = (s: number) => [...placement.values()].filter((x) => x === s).length;
  assert.equal(count(1), 4);
  assert.equal(count(2), 4);
  assert.equal(count(3), 1);
  assert.deepEqual(unplaced, [10]);
  assert.notEqual(placement.get(1), placement.get(2)); // the two best are not in the same section
});
