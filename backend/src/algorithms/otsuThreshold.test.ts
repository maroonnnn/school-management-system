import { test } from "node:test";
import assert from "node:assert/strict";
import { calibrate, equalErrorRate, errorRates, histogram, otsu } from "./otsuThreshold.js";

/** Deterministic pseudo-normal samples (sum of 6 LCG uniforms). */
function samples(n: number, mean: number, sd: number, seed: number) {
  let s = seed;
  const u = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, () => {
    let z = 0;
    for (let i = 0; i < 6; i++) z += u();
    return Math.min(1, Math.max(0, mean + sd * (z - 3) / Math.sqrt(0.5)));
  });
}

test("two clean groups → Otsu falls in the gap between them", () => {
  const r = otsu([0.1, 0.12, 0.15, 0.18, 0.2, 0.7, 0.72, 0.75, 0.8, 0.82])!;
  assert.ok(r.threshold > 0.2 && r.threshold <= 0.7, `threshold ${r.threshold}`);
  assert.ok(r.separability > 0.9);
});

test("bimodal impostor/genuine distributions → threshold between the means, low FAR and FRR", () => {
  const impostor = samples(400, 0.15, 0.07, 7);
  const genuine = samples(200, 0.65, 0.08, 11);
  const r = otsu([...impostor, ...genuine])!;
  assert.ok(r.threshold > 0.3 && r.threshold < 0.5, `threshold ${r.threshold}`);
  const e = errorRates(genuine, impostor, r.threshold);
  assert.ok(e.far < 0.02 && e.frr < 0.02, JSON.stringify(e));
});

test("unequal group sizes still give a cut between the groups", () => {
  const r = otsu([...samples(1000, 0.1, 0.05, 3), ...samples(40, 0.7, 0.05, 5)])!;
  assert.ok(r.threshold > 0.2 && r.threshold < 0.65, `threshold ${r.threshold}`);
});

test("fewer than two distinct values → null", () => {
  assert.equal(otsu([]), null);
  assert.equal(otsu([0.5]), null);
  assert.equal(otsu([0.4, 0.4, 0.4]), null);
});

test("overlapping groups → low separability", () => {
  const r = otsu([...samples(300, 0.45, 0.15, 1), ...samples(300, 0.5, 0.15, 2)])!;
  assert.ok(r.separability < 0.7, `separability ${r.separability}`);
});

test("FAR counts impostors at or above, FRR counts genuine below the threshold", () => {
  const e = errorRates([0.3, 0.5, 0.6, 0.9], [0.1, 0.2, 0.45, 0.5], 0.45);
  assert.equal(e.far, 0.5);
  assert.equal(e.frr, 0.25);
});

test("equal error rate is where FAR and FRR meet", () => {
  const e = equalErrorRate([0.6, 0.7, 0.8, 0.35], [0.1, 0.2, 0.3, 0.65])!;
  assert.ok(Math.abs(e.far - e.frr) <= 0.25);
});

test("histogram puts every score in exactly one bin, 1.0 in the last", () => {
  const h = histogram([0, 0.5, 1], [0.05, 0.99], 10);
  assert.equal(h.reduce((s, b) => s + b.genuine, 0), 3);
  assert.equal(h.reduce((s, b) => s + b.impostor, 0), 2);
  assert.equal(h[9].genuine, 1);
});

test("not enough samples → no Otsu threshold and a reason that keeps the current one", () => {
  const c = calibrate([0.7, 0.8], [0.1], 0.42, 30);
  assert.equal(c.enough, false);
  assert.equal(c.otsu, null);
  assert.match(c.reasons[0], /0\.42/);
  assert.equal(c.atCurrent.frr, 0);
});

test("enough samples → Otsu, error rates at Otsu and at the current threshold, written reasons", () => {
  const c = calibrate(samples(60, 0.62, 0.08, 21), samples(120, 0.18, 0.07, 22), 0.42, 30);
  assert.equal(c.enough, true);
  assert.ok(c.otsu && c.atOtsu && c.eer);
  assert.ok(c.reasons.some((r) => r.includes("أوتسو")));
});

test("very unbalanced groups: plain Otsu splits the big group, the balanced calibration separates them", () => {
  const genuine = samples(5000, 0.63, 0.09, 31), impostor = samples(40, 0.17, 0.08, 32);
  const plain = otsu([...genuine, ...impostor])!;
  const c = calibrate(genuine, impostor, 0.42, 30);
  assert.ok(errorRates(genuine, impostor, plain.threshold).frr > 0.2, `plain ${plain.threshold}`);
  assert.ok(c.otsu!.threshold > 0.25 && c.otsu!.threshold < 0.45, `balanced ${c.otsu!.threshold}`);
  assert.ok(c.atOtsu!.frr < 0.05 && c.atOtsu!.far < 0.1, JSON.stringify(c.atOtsu));
});

test("equal weights give the same cut as no weights; zero weights drop scores", () => {
  const xs = [0.1, 0.15, 0.2, 0.6, 0.65, 0.7];
  assert.deepEqual(otsu(xs, 100, xs.map(() => 3)), otsu(xs));
  assert.equal(otsu([0.1, 0.5], 100, [0, 1]), null);
});
