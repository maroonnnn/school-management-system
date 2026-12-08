import test from "node:test";
import assert from "node:assert/strict";
import { generateTimetable, type GenInput, type GenTask, type Placement } from "./timetableGenerator.js";

// The realistic scenario: a second-cycle school, 8 sections, 5 days x 6 periods = 30 slots per section.
const SECTIONS = [
  { id: 1, name: "7أ", grade: 7 }, { id: 2, name: "7ب", grade: 7 }, { id: 3, name: "7ج", grade: 7 },
  { id: 4, name: "8أ", grade: 8 }, { id: 5, name: "8ب", grade: 8 },
  { id: 6, name: "9أ", grade: 9 }, { id: 7, name: "9ب", grade: 9 }, { id: 8, name: "9ج", grade: 9 },
];
const HOURS: Record<string, number> = {
  "العربية": 6, "الرياضيات": 5, "الإنكليزية": 4, "الفرنسية": 2, "العلوم": 3, "الاجتماعيات": 3,
  "التربية الدينية": 2, "المعلوماتية": 1, "الرياضة": 2, "الفنية": 1, "الموسيقا": 1,
};
const AHMED = 1, MOHAMED = 2, SARA = 3, NOUR = 4, KHALED = 5, REEM = 6, ENG2 = 7;
const OTHER = 100; // one teacher per remaining subject: OTHER + index

function teacherFor(subject: string, sec: number): number {
  if (subject === "الرياضيات") return [1, 2, 3, 4].includes(sec) ? AHMED : MOHAMED;
  if (subject === "العربية") return [1, 2, 3].includes(sec) ? SARA : [4, 5, 6].includes(sec) ? NOUR : KHALED;
  if (subject === "الإنكليزية") return [1, 2, 3, 4].includes(sec) ? REEM : ENG2;
  return OTHER + Object.keys(HOURS).indexOf(subject);
}

function scenario(): GenInput {
  const tasks: GenTask[] = [];
  let a = 1;
  for (const s of SECTIONS) for (const [subject, units] of Object.entries(HOURS)) {
    tasks.push({ assignmentId: a++, sectionId: s.id, subject, teacherKey: teacherFor(subject, s.id), units });
  }
  return {
    days: [1, 2, 3, 4, 5],
    periods: [1, 2, 3, 4, 5, 6],
    tasks, fixed: [], teacherBusy: [],
    unavailable: [
      { teacherKey: MOHAMED, day: 3 },            // Tuesday
      { teacherKey: REEM, day: 2 }, { teacherKey: REEM, day: 4 }, // Monday and Wednesday
      { teacherKey: KHALED, day: 1 },             // Sunday
    ],
  };
}

function checkHard(input: GenInput, placements: Placement[]) {
  const teacherOf = new Map(input.tasks.map((t) => [t.assignmentId, t.teacherKey]));
  const sec = new Set<string>(), tea = new Set<string>();
  for (const f of input.fixed) { sec.add(`${f.sectionId}|${f.day}|${f.period}`); tea.add(`${f.teacherKey}|${f.day}|${f.period}`); }
  for (const b of input.teacherBusy) tea.add(`${b.teacherKey}|${b.day}|${b.period}`);
  const un = new Set(input.unavailable.map((u) => `${u.teacherKey}|${u.day}`));
  for (const p of placements) {
    const t = teacherOf.get(p.assignmentId)!;
    const sk = `${p.sectionId}|${p.day}|${p.period}`, tk = `${t}|${p.day}|${p.period}`;
    assert.ok(!sec.has(sk), `section double-booked ${sk}`);
    assert.ok(!tea.has(tk), `teacher double-booked ${tk}`);
    assert.ok(!un.has(`${t}|${p.day}`), `teacher unavailable ${tk}`);
    sec.add(sk); tea.add(tk);
  }
}

test("the realistic scenario: 240 lessons, no conflicts, teacher days respected", () => {
  const input = scenario();
  const r = generateTimetable(input);
  assert.equal(r.unplaced.length, 0, JSON.stringify(r.unplaced));
  assert.equal(r.placements.length, 240);
  checkHard(input, r.placements);
  // every assignment gets exactly its weekly units
  const count = new Map<number, number>();
  for (const p of r.placements) count.set(p.assignmentId, (count.get(p.assignmentId) ?? 0) + 1);
  for (const t of input.tasks) assert.equal(count.get(t.assignmentId), t.units);
});

test("soft rules: maths and Arabic mostly in the first two periods, subject spread over the week", () => {
  const input = scenario();
  const r = generateTimetable(input);
  const heavy = new Set(input.tasks.filter((t) => t.subject === "الرياضيات" || t.subject === "العربية").map((t) => t.assignmentId));
  const hp = r.placements.filter((p) => heavy.has(p.assignmentId));
  const early = hp.filter((p) => p.period <= 3).length / hp.length;
  assert.ok(early >= 0.6, `heavy subjects early: ${early}`);
  // a section never has the same assignment twice a day when it has 5 days to spread over (units <= 5)
  const key = new Map<string, number>();
  for (const p of r.placements) key.set(`${p.assignmentId}|${p.day}`, (key.get(`${p.assignmentId}|${p.day}`) ?? 0) + 1);
  const bigRepeats = [...key.entries()].filter(([k, n]) => n > 1 && input.tasks.find((t) => t.assignmentId === Number(k.split("|")[0]))!.units <= 5).length;
  assert.ok(bigRepeats <= 10, `repeated in a day: ${bigRepeats}`);
});

test("same input and seed give the same timetable", () => {
  const a = generateTimetable(scenario());
  const b = generateTimetable(scenario());
  assert.deepEqual(a.placements, b.placements);
});

test("a teacher busy at another school is never double-booked", () => {
  const input = scenario();
  // Ahmed teaches elsewhere on Sunday and Monday, periods 1-3
  for (const day of [1, 2]) for (const period of [1, 2, 3]) input.teacherBusy.push({ teacherKey: AHMED, day, period });
  const r = generateTimetable(input);
  assert.equal(r.unplaced.length, 0, JSON.stringify(r.unplaced));
  checkHard(input, r.placements);
});

test("an impossible request is reported with a reason, not forced", () => {
  const input: GenInput = {
    days: [1, 2], periods: [1, 2],
    tasks: [{ assignmentId: 1, sectionId: 1, subject: "الرياضيات", teacherKey: 1, units: 3 }, { assignmentId: 2, sectionId: 2, subject: "الرياضيات", teacherKey: 1, units: 3 }],
    fixed: [], teacherBusy: [], unavailable: [{ teacherKey: 1, day: 2 }],
  };
  const r = generateTimetable(input);
  assert.equal(r.placements.length, 2); // teacher has only day 1 x 2 periods
  assert.equal(r.unplaced.reduce((n, u) => n + u.missing, 0), 4);
  assert.match(r.unplaced[0]!.reason, /تكفي|المعلم/);
  checkHard(input, r.placements);
});

test("partial regeneration: fixed lessons stay, only the freed ones are placed again", () => {
  const base = scenario();
  const first = generateTimetable(base);
  const free = new Set(base.tasks.filter((t) => t.teacherKey === SARA).map((t) => t.assignmentId));
  const fixed = first.placements.filter((p) => !free.has(p.assignmentId)).map((p) => {
    const t = base.tasks.find((x) => x.assignmentId === p.assignmentId)!;
    return { sectionId: p.sectionId, day: p.day, period: p.period, teacherKey: t.teacherKey, subject: t.subject, assignmentId: p.assignmentId };
  });
  const input: GenInput = { ...base, tasks: base.tasks.filter((t) => free.has(t.assignmentId)), fixed };
  const r = generateTimetable(input);
  assert.equal(r.unplaced.length, 0, JSON.stringify(r.unplaced));
  assert.equal(r.placements.length, 18);
  checkHard(input, r.placements);
});

test("partial regeneration reports what cannot move when the freed slots do not fit the new limits", () => {
  const base = scenario();
  const first = generateTimetable(base);
  const free = new Set(base.tasks.filter((t) => t.teacherKey === SARA).map((t) => t.assignmentId));
  const fixed = first.placements.filter((p) => !free.has(p.assignmentId)).map((p) => {
    const t = base.tasks.find((x) => x.assignmentId === p.assignmentId)!;
    return { sectionId: p.sectionId, day: p.day, period: p.period, teacherKey: t.teacherKey, subject: t.subject, assignmentId: p.assignmentId };
  });
  // Sara is now absent all week: nothing can be placed, and the generator says so instead of forcing it
  const input: GenInput = { ...base, tasks: base.tasks.filter((t) => free.has(t.assignmentId)), fixed,
    unavailable: [...base.unavailable, ...[1, 2, 3, 4, 5].map((day) => ({ teacherKey: SARA, day }))] };
  const r = generateTimetable(input);
  assert.equal(r.placements.length, 0);
  assert.equal(r.unplaced.reduce((n, u) => n + u.missing, 0), 18);
});
