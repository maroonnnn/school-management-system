import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../services/api";
import { averageDescriptors, BROWSER_FACE_MODEL, detectFaceFrame, ensureFaceModels } from "../services/faceEngine";
import type { ChallengeInfo } from "../services/offlineQueue";

/**
 * Camera capture with a server-issued active liveness challenge (FR-ATT-03, FR-ATT-22).
 * Online: extracts the 128-D ResNet-34 face embedding & verifies head turns directly in the browser —
 * no photos ever leave the device (NFR-07).
 * Offline (kiosk pool): captures compact frames encrypted locally until sync.
 */
export interface Capture {
  frames: string[];
  challengeToken: string;
  source: "server" | "pool";
  embedding?: number[];
  model?: string;
  quality?: Record<string, number>;
  liveness?: { passed: boolean; steps: string[]; baselineYaw: number; peakDeltas: number[] };
}

const FRONT_SAMPLES = 3;
const FRONTAL_MAX_YAW = 0.22;
const TURN_MIN_DELTA = 0.14;
const FRONT_TIMEOUT_MS = 9000;
const TURN_TIMEOUT_MS = 8500;
const POLL_MS = 140;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Default: ask the server (online). The kiosk passes its own provider that falls back to the offline pool. */
async function serverChallenge(): Promise<ChallengeInfo> {
  const { data } = await apiFetch<{ data: { challenge: ChallengeInfo["challenge"]; layout: number[]; token: string } }>("/face/challenge");
  return { ...data, source: "server" };
}

export default function FaceCapture({ onCapture, busy, actionLabel, getChallenge = serverChallenge, note }: {
  onCapture: (c: Capture) => Promise<void> | void;
  busy?: boolean;
  actionLabel: string;
  getChallenge?: () => Promise<ChallengeInfo>;
  note?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // No camera API at all (e.g. page opened over plain http on another host) — known at first render
  const [error, setError] = useState(() => navigator.mediaDevices ? "" : "المتصفح لا يدعم الكاميرا (يجب فتح النظام عبر localhost أو https)");
  const [camReady, setCamReady] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [modelError, setModelError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [progress, setProgress] = useState(0);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Start loading face models immediately in parallel with camera startup
    ensureFaceModels()
      .then(() => { if (!cancelled) setModelReady(true); })
      .catch(() => { if (!cancelled) setModelError("تعذّر تحميل نموذج التعرّف على الوجه — أعد تحديث الصفحة"); });

    navigator.mediaDevices?.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
        setCamReady(true);
      })
      .catch((e: DOMException) => {
        const byName: Record<string, string> = {
          NotAllowedError: "تم رفض إذن الكاميرا — اسمح بها من رمز القفل/الكاميرا بجانب عنوان الصفحة، أو من إعدادات الخصوصية",
          NotFoundError: "لا توجد كاميرا متصلة بالجهاز",
          NotReadableError: "الكاميرا مستخدمة من برنامج آخر (Zoom، Teams، تطبيق الكاميرا...) — أغلقه وأعد المحاولة",
          OverconstrainedError: "الكاميرا لا تدعم الدقة المطلوبة",
          SecurityError: "المتصفح يمنع الكاميرا لهذه الصفحة — افتح النظام عبر https أو http://localhost",
        };
        setError(`تعذّر تشغيل الكاميرا: ${byName[e?.name] ?? e?.message ?? "خطأ غير معروف"} (${e?.name ?? "?"})`);
      });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function grab(): string {
    const v = videoRef.current!;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 480 / (v.videoWidth || 480));
    canvas.width = Math.round((v.videoWidth || 480) * scale);
    canvas.height = Math.round((v.videoHeight || 360) * scale);
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.72);
  }

  async function captureOfflinePool(ch: ChallengeInfo) {
    const frames: string[] = [];
    setPrompt("انظر مباشرة إلى الكاميرا...");
    await sleep(600);
    for (let i = 0; i < 3; i++) { frames.push(grab()); await sleep(220); }
    for (let step = 0; step < ch.challenge.length; step++) {
      const dir = ch.challenge[step];
      setPrompt(`${ch.challenge.length > 1 ? `(${step + 1} من ${ch.challenge.length}) ` : ""}${dir === "LEFT" ? "⬅ لُفّ رأسك ببطء إلى يسارك" : "لُفّ رأسك ببطء إلى يمينك ➡"}`);
      await sleep(500);
      for (let i = 0; i < 4; i++) { frames.push(grab()); await sleep(350); }
    }
    setPrompt("جارٍ الحفظ المشفّر...");
    await onCapture({ frames, challengeToken: ch.token, source: ch.source });
  }

  async function start() {
    const video = videoRef.current;
    if (!video) return;
    setError("");
    setProgress(0);
    setCapturing(true);
    try {
      const ch = await getChallenge();

      if (!modelReady) {
        setPrompt("جارٍ تجهيز نموذج التعرّف على الوجه...");
        try {
          await ensureFaceModels();
          setModelReady(true);
        } catch (e) {
          // Models not cached on this device while offline: keep the encrypted frames (needs the Python service on sync)
          if (ch.source === "pool") { await captureOfflinePool(ch); return; }
          throw e;
        }
      }

      const totalStages = 1 + ch.challenge.length;

      // Phase 1: Capture 3 clean frontal face descriptors
      setPrompt("انظر مباشرة إلى الكاميرا داخل الإطار...");
      const descriptors: Float32Array[] = [];
      const frontalYaws: number[] = [];
      const confidences: number[] = [];
      const frontDeadline = Date.now() + FRONT_TIMEOUT_MS;

      while (descriptors.length < FRONT_SAMPLES) {
        if (Date.now() > frontDeadline) {
          throw new Error("لم يتم رصد وجه واضح أمام الكاميرا — تأكّد من الإضاءة وانظر مباشرة إلى الكاميرا ثم أعد المحاولة");
        }
        const det = await detectFaceFrame(video, true);
        if (det.count > 1) {
          setPrompt("يوجد أكثر من وجه — يجب وقوف شخص واحد فقط أمام الكاميرا");
          await sleep(POLL_MS);
          continue;
        }
        if (det.count === 1 && det.descriptor) {
          if (Math.abs(det.yaw) <= FRONTAL_MAX_YAW) {
            descriptors.push(det.descriptor);
            frontalYaws.push(det.yaw);
            confidences.push(det.confidence);
            setProgress(Math.round((descriptors.length / FRONT_SAMPLES) * (100 / totalStages)));
            setPrompt(`تم رصد الوجه (${descriptors.length}/${FRONT_SAMPLES}) — ابقَ ثابتاً...`);
          } else {
            setPrompt("انظر مباشرةً للأمام نحو الكاميرا...");
          }
        } else {
          setPrompt("ضع وجهك داخل الإطار بإضاءة جيدة...");
        }
        await sleep(POLL_MS);
      }

      const baselineYaw = frontalYaws.reduce((a, b) => a + b, 0) / frontalYaws.length;
      const avgConf = confidences.reduce((a, b) => a + b, 0) / confidences.length;

      // Phase 2: Server-signed head-turn liveness challenge
      const peakDeltas: number[] = [];
      for (let step = 0; step < ch.challenge.length; step++) {
        const dir = ch.challenge[step];
        const label = dir === "LEFT" ? "⬅ لُفّ رأسك ببطء إلى يسارك" : "لُفّ رأسك ببطء إلى يمينك ➡";
        setPrompt(`(${step + 1} من ${ch.challenge.length}) ${label}`);
        const stepDeadline = Date.now() + TURN_TIMEOUT_MS;
        let passedStep = false;
        let bestDelta = 0;

        while (!passedStep) {
          if (Date.now() > stepDeadline) {
            throw new Error(`لم يتم التحقق من لفّ الرأس (${dir === "LEFT" ? "يساراً" : "يميناً"}) — حرّك رأسك بوضوح وأعد المحاولة`);
          }
          const det = await detectFaceFrame(video, false);
          if (det.count === 1) {
            const delta = det.yaw - baselineYaw;
            // LEFT -> positive delta; RIGHT -> negative delta (matches liveness.py convention)
            const aligned = dir === "LEFT" ? delta : -delta;
            if (aligned > bestDelta) bestDelta = aligned;
            if (aligned >= TURN_MIN_DELTA) {
              passedStep = true;
              peakDeltas.push(Number(bestDelta.toFixed(3)));
              setProgress(Math.round(((step + 2) / totalStages) * 100));
              setPrompt("✓ ممتاز!");
              await sleep(320);
              break;
            }
          }
          await sleep(POLL_MS);
        }
      }

      setPrompt("جارٍ التشفير والمطابقة...");
      const embedding = averageDescriptors(descriptors);
      await onCapture({
        frames: [],
        challengeToken: ch.token,
        source: ch.source,
        embedding,
        model: BROWSER_FACE_MODEL,
        quality: { confidence: Number(avgConf.toFixed(3)), samples: FRONT_SAMPLES },
        liveness: {
          passed: true,
          steps: ch.challenge,
          baselineYaw: Number(baselineYaw.toFixed(3)),
          peakDeltas,
        },
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPrompt("");
      setProgress(0);
      setCapturing(false);
    }
  }

  const ready = camReady && modelReady;

  return (
    <div>
      <div className="face-stage">
        <video ref={videoRef} muted playsInline className="face-video" />
        <div className="face-oval" aria-hidden="true"></div>
        {prompt && <div className="face-prompt">{prompt}</div>}
        {!camReady && !error && <div className="face-prompt">جارٍ تشغيل الكاميرا...</div>}
        {camReady && !modelReady && !modelError && !error && (
          <div className="face-prompt">جارٍ تحميل نموذج التعرّف على الوجه...</div>
        )}
        {capturing && progress > 0 && (
          <div className="face-progress-bar" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>
      {(error || modelError) && <div className="alert alert-danger py-2 mt-2">{error || modelError}</div>}
      <button className="btn btn-primary btn-lg w-100 mt-3 face-action" disabled={!ready || capturing || busy} onClick={start}>
        {capturing || busy ? <><span className="spinner-border spinner-border-sm ms-2"></span>انتظر...</> : actionLabel}
      </button>
      <p className="small text-secondary text-center mt-2 mb-0">
        <i className="bi bi-shield-lock ms-1"></i>{note ?? "تُعالَج الكاميرا داخل جهازك فقط ولا تُحفظ أي صورة — يُرسل ويُحفظ متجه رقمي مشفّر (AES-256) فقط."}
      </p>
    </div>
  );
}
