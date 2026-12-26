import crypto from "node:crypto";
import pool from "../config/database.js";
import { HttpError } from "../utils/http.js";

/**
 * Face vectors (FR-ATT-02, NFR-06): stored only as AES-256-GCM ciphertext; the key lives in env (FACE_KEY),
 * never in the DB. Vectors are never written to the audit log or returned to the browser.
 */
function key(): Buffer {
  const hex = process.env.FACE_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new HttpError(500, "مفتاح تشفير الوجوه غير مضبوط (FACE_KEY)");
  return Buffer.from(hex, "hex");
}

export function encryptVector(v: number[]) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const plain = Buffer.from(new Float32Array(v).buffer);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { ciphertext, iv, authTag: cipher.getAuthTag() };
}

export function decryptVector(ciphertext: Buffer, iv: Buffer, authTag: Buffer): Float32Array {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return new Float32Array(plain.buffer, plain.byteOffset, plain.byteLength / 4);
}

/** Cosine similarity of two L2-normalised vectors. */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}

/** Euclidean distance between two face embedding vectors. */
export function euclidean(a: ArrayLike<number>, b: ArrayLike<number>) {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    s += d * d;
  }
  return Math.sqrt(s);
}

export const BROWSER_FACE_MODEL = "face-api-resnet34";

/**
 * Similarity on a common 0–1 scale for both models (higher = more alike), so one threshold and one calibration
 * logic apply. Browser ResNet-34 uses Euclidean distance (same person < 0.52, different > 0.62) mapped to 1 − d;
 * SFace (Python) vectors are L2-normalised, so cosine similarity.
 */
export function similarity(model: string | null | undefined, a: ArrayLike<number>, b: ArrayLike<number>) {
  return model === BROWSER_FACE_MODEL ? Math.max(0, Math.min(1, 1 - euclidean(a, b))) : Math.max(0, Math.min(1, cosine(a, b)));
}

function readVector(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length !== 128) return null;
  const v = raw.map(Number);
  return v.every(Number.isFinite) ? v : null;
}

/**
 * Validates a 128-D face descriptor and active liveness summary computed on-device
 * (no raw photos ever leave the browser — NFR-07).
 */
export function validateClientEmbedding(body: Record<string, unknown>, challenge: string[]): FaceResult {
  const raw = body.embedding;
  if (!Array.isArray(raw) || raw.length !== 128) {
    throw new HttpError(400, "المتجه الرقمي للوجه غير صالح (يجب أن يكون 128 قيمة)");
  }
  const embedding: number[] = [];
  let normSq = 0;
  for (const val of raw) {
    const n = Number(val);
    if (!Number.isFinite(n)) throw new HttpError(400, "المتجه الرقمي للوجه يحتوي على قيم غير صالحة");
    embedding.push(n);
    normSq += n * n;
  }
  const norm = Math.sqrt(normSq);
  if (norm < 0.2 || norm > 4.5) {
    return { ok: false, reason: "BAD_VECTOR", message: "تعذّر استخراج بصمة وجه واضحة — حسّن الإضاءة وأعد المحاولة" };
  }

  const liveness = (body.liveness && typeof body.liveness === "object" ? body.liveness : null) as
    | { passed?: boolean; steps?: unknown }
    | null;
  const stepsOk =
    Array.isArray(liveness?.steps) &&
    liveness.steps.length === challenge.length &&
    liveness.steps.every((s, idx) => s === challenge[idx]);
  if (!liveness?.passed || !stepsOk) {
    return {
      ok: false,
      reason: "LIVENESS_FAILED",
      message: "لم يتم التحقق من الحيوية — اتّبع اتجاهات لفّ الرأس على الشاشة",
    };
  }

  const quality =
    body.quality && typeof body.quality === "object"
      ? (body.quality as Record<string, number>)
      : { confidence: 0.9 };
  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : BROWSER_FACE_MODEL;

  // a second vector from a different frame of the same capture (used only to calibrate the threshold)
  const embeddingAlt = readVector(body.embeddingAlt) ?? undefined;
  return { ok: true, embedding, embeddingAlt, quality, liveness: liveness as Record<string, unknown>, model };
}

export interface FaceResult {
  ok: boolean;
  reason?: string;
  message?: string;
  embedding?: number[];
  /** Vector of another frame of the same capture: a genuine pair for threshold calibration. */
  embeddingAlt?: number[];
  quality?: Record<string, number>;
  liveness?: Record<string, unknown>;
  model?: string;
}

/** Liveness challenge = ordered head-turn directions; the capture layout follows from it (server-defined, not client-chosen). */
export const FRAMES_FRONT = 3;
export const FRAMES_PER_TURN = 4;
export type Direction = "LEFT" | "RIGHT";
export const layoutFor = (steps: string[]) => [FRAMES_FRONT, ...steps.map(() => FRAMES_PER_TURN)];

/** Random two-step challenge: a random first direction, then the opposite one (a one-way recorded clip cannot pass). */
export function randomChallenge(): Direction[] {
  const first: Direction = crypto.randomInt(2) === 0 ? "LEFT" : "RIGHT";
  return [first, first === "LEFT" ? "RIGHT" : "LEFT"];
}

export function isChallenge(v: unknown): v is Direction[] {
  return Array.isArray(v) && v.length >= 1 && v.length <= 3 && v.every((d) => d === "LEFT" || d === "RIGHT");
}

/** Sends camera frames to the local Python service (it keeps nothing). */
export async function processFrames(frames: unknown, steps: string[]): Promise<FaceResult> {
  const layout = layoutFor(steps);
  const expected = layout.reduce((a, b) => a + b, 0);
  if (!Array.isArray(frames) || frames.length !== expected || frames.some((f) => typeof f !== "string" || f.length > 600_000)) {
    throw new HttpError(400, `يجب إرسال ${expected} لقطة بالترتيب المطلوب`);
  }
  const url = process.env.FACE_SERVICE_URL ?? "http://127.0.0.1:8001";
  let res: Response;
  try {
    res = await fetch(`${url}/process`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ frames, challenge: steps, layout }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new HttpError(503, "خدمة التعرّف على الوجه غير متاحة حالياً — استخدم الإدخال اليدوي");
  }
  if (!res.ok) throw new HttpError(502, "خطأ في خدمة التعرّف على الوجه");
  const out = (await res.json()) as FaceResult & { embedding_alt?: unknown };
  out.embeddingAlt = readVector(out.embedding_alt) ?? undefined;
  delete out.embedding_alt;
  return out;
}

/** AES-256-GCM for the temporarily stored offline frames (same key as the face vectors). */
export function encryptBlob(plain: Buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  return { data: Buffer.concat([cipher.update(plain), cipher.final()]), iv, tag: cipher.getAuthTag() };
}
export function decryptBlob(data: Buffer, iv: Buffer, tag: Buffer): Buffer {
  const d = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}

export async function matchThreshold(): Promise<number> {
  const r = await pool.query("SELECT value FROM settings WHERE key = 'face_match_threshold'");
  return Number(r.rows[0]?.value ?? 0.42);
}

/**
 * FR-ATT-04/05: compare a probe only with staff enrolled in the SAME school; accept the best match
 * if it reaches the single configurable threshold.
 */
export async function findBestMatch(schoolId: number, probe: number[], probeModel?: string) {
  const r = await pool.query(
    `SELECT fe.employee_id, fe.ciphertext, fe.iv, fe.auth_tag, fe.model, ea.id AS assignment_id, ea.position_type,
            e.full_name, e.employee_number
       FROM face_embeddings fe
       JOIN employee_assignments ea ON ea.employee_id = fe.employee_id AND ea.is_active AND ea.school_id = $1
       JOIN employees e ON e.id = fe.employee_id`,
    [schoolId]
  );
  let best: { score: number; row: (typeof r.rows)[number] } | null = null;
  for (const row of r.rows) {
    if (probeModel && row.model && row.model !== probeModel) continue;
    const v = decryptVector(row.ciphertext, row.iv, row.auth_tag);
    if (v.length !== probe.length) continue;
    const score = similarity(probeModel ?? row.model, probe, v);
    if (!best || score > best.score) best = { score, row };
  }
  return { best, candidates: r.rowCount ?? 0, threshold: await matchThreshold() };
}
