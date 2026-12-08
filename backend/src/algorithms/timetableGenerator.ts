/**
 * School timetable generator (a constraint-satisfaction problem).
 * Pure function: no database, no clock. The caller loads the data and applies the result after the principal approves.
 *
 * Hard rules: a teacher teaches one section at a time, a section has one lesson per period, a teacher never works on an
 * unavailable day or in a period he is already busy (here or at another school), every requested lesson is placed or reported.
 * Soft rules: heavy subjects early, a subject spread over the week, fewer free periods between a teacher's lessons.
 *
 * Method: place the hardest lessons first (most constrained teacher), best-scoring slot each time; a lesson with no free slot
 * evicts a movable lesson and tries to re-seat it (bounded depth); then a seeded local search swaps lessons to lower the soft cost.
 */

export interface GenTask {
  assignmentId: number;
  sectionId: number;
  subject: string;
  teacherKey: number;
  /** how many lessons still have to be placed */
  units: number;
}

export interface FixedLesson {
  sectionId: number;
  day: number;
  period: number;
  teacherKey: number;
  subject: string;
  assignmentId: number;
}

export interface GenInput {
  days: number[];
  periods: number[];
  tasks: GenTask[];
  /** lessons that stay where they are (still occupy their section and teacher) */
  fixed: FixedLesson[];
  /** teacher busy somewhere else (another school, or a section outside this run) */
  teacherBusy: { teacherKey: number; day: number; period: number }[];
  /** teacher cannot work on this day */
  unavailable: { teacherKey: number; day: number }[];
  /** subject names (substring match) that should come in the first periods */
  heavySubjects?: string[];
  seed?: number;
  iterations?: number;
}

export interface Placement { assignmentId: number; sectionId: number; day: number; period: number }
export interface Unplaced { assignmentId: number; sectionId: number; subject: string; missing: number; reason: string }
export interface GenResult {
  placements: Placement[];
  unplaced: Unplaced[];
  stats: { requested: number; placed: number; teacherGaps: number; heavyLate: number; repeatedInDay: number; cost: number };
}

interface Lesson {
  id: number;
  assignmentId: number;
  sectionId: number;
  teacherKey: number;
  subject: string;
  heavy: boolean;
  fixed: boolean;
  day: number;
  period: number;
}

const EXTERNAL = -1;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateTimetable(input: GenInput): GenResult {
  const random = rng(input.seed ?? 20261213);
  const days = input.days;
  const periods = [...input.periods].sort((a, b) => a - b);
  const pIdx = new Map(periods.map((p, i) => [p, i]));
  const heavyNames = input.heavySubjects ?? ["رياضيات", "الرياضيات", "عربي", "العربية", "اللغة العربية"];
  const isHeavy = (s: string) => heavyNames.some((h) => s.includes(h));

  const secGrid = new Map<string, Lesson>();
  const teacherGrid = new Map<string, Lesson | typeof EXTERNAL>();
  const unavail = new Set(input.unavailable.map((u) => `${u.teacherKey}|${u.day}`));
  const sk = (s: number, d: number, p: number) => `${s}|${d}|${p}`;
  const tk = (t: number, d: number, p: number) => `${t}|${d}|${p}`;

  let nextId = 1;
  const all: Lesson[] = [];
  const fixedLessons: Lesson[] = [];
  for (const f of input.fixed) {
    const l: Lesson = { id: nextId++, assignmentId: f.assignmentId, sectionId: f.sectionId, teacherKey: f.teacherKey, subject: f.subject, heavy: isHeavy(f.subject), fixed: true, day: f.day, period: f.period };
    fixedLessons.push(l);
    secGrid.set(sk(l.sectionId, l.day, l.period), l);
    teacherGrid.set(tk(l.teacherKey, l.day, l.period), l);
  }
  for (const b of input.teacherBusy) teacherGrid.set(tk(b.teacherKey, b.day, b.period), EXTERNAL);

  const lessons: Lesson[] = [];
  for (const t of input.tasks) {
    for (let i = 0; i < t.units; i++) {
      lessons.push({ id: nextId++, assignmentId: t.assignmentId, sectionId: t.sectionId, teacherKey: t.teacherKey, subject: t.subject, heavy: isHeavy(t.subject), fixed: false, day: 0, period: 0 });
    }
  }
  all.push(...lessons);

  const placed = new Set<Lesson>();
  const free = (l: Lesson, d: number, p: number) =>
    !secGrid.has(sk(l.sectionId, d, p)) && !teacherGrid.has(tk(l.teacherKey, d, p)) && !unavail.has(`${l.teacherKey}|${d}`);
  const put = (l: Lesson, d: number, p: number) => {
    l.day = d; l.period = p;
    secGrid.set(sk(l.sectionId, d, p), l);
    teacherGrid.set(tk(l.teacherKey, d, p), l);
    placed.add(l);
  };
  const take = (l: Lesson) => {
    secGrid.delete(sk(l.sectionId, l.day, l.period));
    teacherGrid.delete(tk(l.teacherKey, l.day, l.period));
    placed.delete(l);
  };

  // ---- cost pieces
  const GAP = 8, SPREAD = 30, HEAVY = 4, LIGHT = 0.6;
  const gapsOf = (idxs: number[]) => (idxs.length < 2 ? 0 : Math.max(...idxs) - Math.min(...idxs) + 1 - idxs.length);
  const teacherDayIdx = (t: number, d: number, extra?: number) => {
    const out: number[] = [];
    for (const p of periods) if (teacherGrid.has(tk(t, d, p))) out.push(pIdx.get(p)!);
    if (extra !== undefined) out.push(extra);
    return out;
  };
  const sameInDay = (l: Lesson, d: number) => {
    let n = 0;
    for (const p of periods) {
      const o = secGrid.get(sk(l.sectionId, d, p));
      if (o && (o.assignmentId === l.assignmentId || o.subject === l.subject)) n++;
    }
    return n;
  };
  const dayLoad = (s: number, d: number) => {
    let n = 0;
    for (const p of periods) if (secGrid.has(sk(s, d, p))) n++;
    return n;
  };
  const slotScore = (l: Lesson, d: number, p: number) => {
    const i = pIdx.get(p)!;
    let c = 0;
    c += l.heavy ? i * HEAVY : (periods.length - 1 - i) * LIGHT;
    c += sameInDay(l, d) * SPREAD;
    const before = gapsOf(teacherDayIdx(l.teacherKey, d));
    const after = gapsOf(teacherDayIdx(l.teacherKey, d, i));
    c += (after - before) * GAP;
    c += dayLoad(l.sectionId, d) * 1.5;
    return c + random() * 0.01;
  };

  const candidates = (l: Lesson) => {
    const out: { d: number; p: number; s: number }[] = [];
    for (const d of days) for (const p of periods) if (free(l, d, p)) out.push({ d, p, s: slotScore(l, d, p) });
    return out.sort((a, b) => a.s - b.s);
  };
  const placeBest = (l: Lesson) => {
    const c = candidates(l);
    if (!c.length) return false;
    put(l, c[0]!.d, c[0]!.p);
    return true;
  };

  // evict one movable lesson to make room, then re-seat it (bounded depth)
  const repair = (l: Lesson, depth: number): boolean => {
    const slots: { d: number; p: number }[] = [];
    for (const d of days) {
      if (unavail.has(`${l.teacherKey}|${d}`)) continue;
      for (const p of periods) slots.push({ d, p });
    }
    slots.sort(() => random() - 0.5);
    for (const { d, p } of slots) {
      const s = secGrid.get(sk(l.sectionId, d, p));
      const t = teacherGrid.get(tk(l.teacherKey, d, p));
      if (t === EXTERNAL) continue;
      if ((s && s.fixed) || (t && t.fixed)) continue;
      const blockers = [...new Set([s, t].filter((x): x is Lesson => !!x))];
      if (blockers.length !== 1) continue;
      const b = blockers[0]!;
      const od = b.day, op = b.period;
      take(b);
      put(l, d, p);
      if (placeBest(b) || (depth > 0 && repair(b, depth - 1))) return true;
      take(l);
      put(b, od, op);
    }
    return false;
  };

  // ---- order: most constrained teacher first
  const load = new Map<number, number>();
  for (const l of lessons) load.set(l.teacherKey, (load.get(l.teacherKey) ?? 0) + 1);
  const capacity = (t: number) => {
    let n = 0;
    for (const d of days) {
      if (unavail.has(`${t}|${d}`)) continue;
      for (const p of periods) if (!teacherGrid.has(tk(t, d, p))) n++;
    }
    return Math.max(n, 1);
  };
  const tightness = new Map<number, number>();
  for (const t of load.keys()) tightness.set(t, (load.get(t) ?? 0) / capacity(t));
  const order = [...lessons].sort((a, b) => (tightness.get(b.teacherKey)! - tightness.get(a.teacherKey)!) || (a.assignmentId - b.assignmentId) || (a.id - b.id));

  const failed: Lesson[] = [];
  for (const l of order) if (!placeBest(l) && !repair(l, 2)) failed.push(l);
  // a repaired lesson may have freed room for earlier failures
  for (const l of [...failed]) if (placeBest(l) || repair(l, 2)) failed.splice(failed.indexOf(l), 1);

  // ---- soft cost + local search (swap/move within a section)
  const totalCost = () => {
    let c = 0;
    const tDay = new Map<string, number[]>();
    const asnDay = new Map<string, number>();
    for (const l of [...placed, ...fixedLessons]) {
      const i = pIdx.get(l.period)!;
      c += l.heavy ? i * HEAVY : (periods.length - 1 - i) * LIGHT;
      const k = `${l.teacherKey}|${l.day}`;
      if (!tDay.has(k)) tDay.set(k, []);
      tDay.get(k)!.push(i);
      const a = `${l.sectionId}|${l.subject}|${l.day}`;
      asnDay.set(a, (asnDay.get(a) ?? 0) + 1);
    }
    for (const idxs of tDay.values()) c += gapsOf(idxs) * GAP;
    for (const n of asnDay.values()) if (n > 1) c += (n - 1) * SPREAD;
    return c;
  };
  let cost = totalCost();
  const movable = [...placed];
  const iterations = input.iterations ?? 2500;
  for (let it = 0; it < iterations && movable.length > 1; it++) {
    const a = movable[Math.floor(random() * movable.length)]!;
    const d = days[Math.floor(random() * days.length)]!;
    const p = periods[Math.floor(random() * periods.length)]!;
    if (a.day === d && a.period === p) continue;
    const b = secGrid.get(sk(a.sectionId, d, p));
    const ad = a.day, ap = a.period;
    if (!b) {
      if (!free(a, d, p)) continue;
      take(a); put(a, d, p);
      const nc = totalCost();
      if (nc < cost) cost = nc; else { take(a); put(a, ad, ap); }
    } else {
      if (b.fixed || b === a) continue;
      take(a); take(b);
      let kept = false;
      if (free(a, d, p) && free(b, ad, ap)) {
        put(a, d, p); put(b, ad, ap);
        const nc = totalCost();
        if (nc < cost) { cost = nc; kept = true; } else { take(a); take(b); }
      }
      if (!kept) { put(a, ad, ap); put(b, d, p); }
    }
  }

  // ---- report
  const placements: Placement[] = [...placed].map((l) => ({ assignmentId: l.assignmentId, sectionId: l.sectionId, day: l.day, period: l.period }));
  const missing = new Map<string, { l: Lesson; n: number }>();
  for (const l of failed) {
    const k = `${l.assignmentId}`;
    const cur = missing.get(k);
    if (cur) cur.n++; else missing.set(k, { l, n: 1 });
  }
  const unplaced: Unplaced[] = [...missing.values()].map(({ l, n }) => {
    const cap = capacity(l.teacherKey);
    const taken = lessons.filter((x) => x.teacherKey === l.teacherKey && placed.has(x)).length;
    let secFree = 0;
    for (const d of days) for (const p of periods) if (!secGrid.has(sk(l.sectionId, d, p))) secFree++;
    const reason =
      secFree === 0 ? "الشعبة ممتلئة: مجموع حصصها المسندة يزيد على حصص الأسبوع"
      : taken >= cap ? `لا تكفي أوقات المعلم المتاحة (${cap} حصة) لكل حصصه`
      : "لا يوجد وقت مشترك فارغ بين المعلم والشعبة";
    return { assignmentId: l.assignmentId, sectionId: l.sectionId, subject: l.subject, missing: n, reason };
  });

  let gaps = 0, heavyLate = 0, repeated = 0;
  const tDay = new Map<string, number[]>();
  const asnDay = new Map<string, number>();
  for (const l of [...placed, ...fixedLessons]) {
    const i = pIdx.get(l.period)!;
    if (l.heavy && i >= 2) heavyLate++;
    const k = `${l.teacherKey}|${l.day}`;
    if (!tDay.has(k)) tDay.set(k, []);
    tDay.get(k)!.push(i);
    const a = `${l.sectionId}|${l.subject}|${l.day}`;
    asnDay.set(a, (asnDay.get(a) ?? 0) + 1);
  }
  for (const idxs of tDay.values()) gaps += gapsOf(idxs);
  for (const n of asnDay.values()) if (n > 1) repeated += n - 1;

  return {
    placements,
    unplaced,
    stats: { requested: all.length, placed: placed.size, teacherGaps: gaps, heavyLate, repeatedInDay: repeated, cost: Math.round(totalCost() * 10) / 10 },
  };
}
