/**
 * Face-match threshold calibration (pure functions, unit tested).
 *
 * Otsu's method (1979): build a histogram of all similarity scores (genuine + impostor) and pick the cut that
 * maximises the between-class variance  σ²_B(t) = w0(t) · w1(t) · (μ0(t) − μ1(t))².
 * It needs no labels — the labels are used only to report FAR / FRR at the chosen cut, so a person can judge it.
 */

export interface OtsuResult {
  threshold: number;
  /** σ²_B at the threshold divided by the total variance (0–1): how well two groups separate. */
  separability: number;
}

export interface ErrorRates {
  threshold: number;
  /** False accept rate: impostor scores ≥ threshold. */
  far: number;
  /** False reject rate: genuine scores < threshold. */
  frr: number;
}

export interface HistogramBin {
  from: number;
  to: number;
  genuine: number;
  impostor: number;
}

export interface Calibration {
  enough: boolean;
  minSamples: number;
  genuineCount: number;
  impostorCount: number;
  otsu: OtsuResult | null;
  atOtsu: ErrorRates | null;
  atCurrent: ErrorRates;
  /** The threshold where FAR = FRR (equal error rate), for comparison. */
  eer: ErrorRates | null;
  histogram: HistogramBin[];
  reasons: string[];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Otsu's threshold over scores in [0, 1]. Optional per-score weights build a weighted histogram (used for the
 * class-balanced variant). Returns null when there are fewer than 2 distinct values.
 */
export function otsu(scores: number[], bins = 100, weights?: number[]): OtsuResult | null {
  const pairs = scores.map((s, i) => [s, weights?.[i] ?? 1] as const).filter(([s, w]) => Number.isFinite(s) && w > 0);
  const xs = pairs.map(([s]) => clamp01(s));
  if (xs.length < 2 || Math.min(...xs) === Math.max(...xs)) return null;
  const hist = new Array<number>(bins).fill(0);
  pairs.forEach(([s, w]) => { hist[Math.min(bins - 1, Math.floor(clamp01(s) * bins))]! += w; });
  const n = hist.reduce((a, b) => a + b, 0);
  const centre = (i: number) => (i + 0.5) / bins;
  let total = 0;
  for (let i = 0; i < bins; i++) total += hist[i]! * centre(i);
  const mean = total / n;
  let variance = 0;
  for (let i = 0; i < bins; i++) variance += hist[i]! * (centre(i) - mean) ** 2;
  variance /= n;

  let w0 = 0, sum0 = 0, best = -1, bestIdx: number[] = [];
  for (let t = 0; t < bins - 1; t++) {
    w0 += hist[t]!;
    sum0 += hist[t]! * centre(t);
    const w1 = n - w0;
    if (w0 <= 1e-12 || w1 <= 1e-12) continue;
    const m0 = sum0 / w0, m1 = (total - sum0) / w1;
    const sb = (w0 / n) * (w1 / n) * (m0 - m1) ** 2;
    if (sb > best + 1e-12) { best = sb; bestIdx = [t]; }
    else if (Math.abs(sb - best) <= 1e-12) bestIdx.push(t);
  }
  if (best < 0) return null;
  // a flat optimum (empty bins between the groups) → take the middle of the gap
  const t = (bestIdx[0]! + bestIdx[bestIdx.length - 1]!) / 2;
  return { threshold: round((t + 1) / bins), separability: round(variance > 0 ? best / variance : 0) };
}

export function errorRates(genuine: number[], impostor: number[], threshold: number): ErrorRates {
  const far = impostor.length ? impostor.filter((s) => s >= threshold).length / impostor.length : 0;
  const frr = genuine.length ? genuine.filter((s) => s < threshold).length / genuine.length : 0;
  return { threshold: round(threshold), far: round(far, 4), frr: round(frr, 4) };
}

/** Threshold (on a 0.005 grid) where |FAR − FRR| is smallest. */
export function equalErrorRate(genuine: number[], impostor: number[]): ErrorRates | null {
  if (!genuine.length || !impostor.length) return null;
  let best: ErrorRates | null = null;
  for (let i = 0; i <= 200; i++) {
    const r = errorRates(genuine, impostor, i / 200);
    if (!best || Math.abs(r.far - r.frr) < Math.abs(best.far - best.frr)) best = r;
  }
  return best;
}

export function histogram(genuine: number[], impostor: number[], bins = 20): HistogramBin[] {
  const out: HistogramBin[] = Array.from({ length: bins }, (_, i) => ({ from: round(i / bins), to: round((i + 1) / bins), genuine: 0, impostor: 0 }));
  const idx = (s: number) => Math.min(bins - 1, Math.floor(clamp01(s) * bins));
  for (const s of genuine) out[idx(s)]!.genuine++;
  for (const s of impostor) out[idx(s)]!.impostor++;
  return out;
}

/** Full calibration report: Otsu on the pooled scores, error rates at Otsu / current / EER, histogram, reasons. */
export function calibrate(genuine: number[], impostor: number[], currentThreshold: number, minSamples = 30): Calibration {
  const g = genuine.filter(Number.isFinite).map(clamp01);
  const im = impostor.filter(Number.isFinite).map(clamp01);
  const enough = g.length >= minSamples && im.length >= minSamples;
  // Class-balanced Otsu: each group carries half of the histogram mass. Plain Otsu on, say, 13,000 genuine vs 40
  // impostor scores splits the large genuine mode in two instead of separating the groups.
  const o = enough ? otsu([...g, ...im], 100, [...g.map(() => 0.5 / g.length), ...im.map(() => 0.5 / im.length)]) : null;
  const reasons: string[] = [];
  if (!enough) {
    reasons.push(`بيانات غير كافية: ${g.length} عينة «نفس الشخص» و${im.length} عينة «شخص مختلف»، والحد الأدنى ${minSamples} من كل نوع. تبقى العتبة الحالية ${currentThreshold}.`);
  } else if (o) {
    const at = errorRates(g, im, o.threshold);
    reasons.push(`عتبة أوتسو ${o.threshold}: تفصل الدرجات إلى مجموعتين بأكبر تباين بينهما، بوزن متساوٍ لكل مجموعة مهما اختلف عددها (قابلية الفصل ${Math.round(o.separability * 100)}%).`);
    reasons.push(`عندها: قبول خاطئ ${(at.far * 100).toFixed(1)}% ورفض خاطئ ${(at.frr * 100).toFixed(1)}%.`);
    if (o.separability < 0.5) reasons.push("قابلية الفصل ضعيفة: الدرجات متداخلة، فراجع جودة التسجيل والإضاءة قبل الاعتماد.");
  }
  return {
    enough,
    minSamples,
    genuineCount: g.length,
    impostorCount: im.length,
    otsu: o,
    atOtsu: o ? errorRates(g, im, o.threshold) : null,
    atCurrent: errorRates(g, im, currentThreshold),
    eer: enough ? equalErrorRate(g, im) : null,
    histogram: histogram(g, im),
    reasons,
  };
}
