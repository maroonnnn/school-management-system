/**
 * On-device face detection, 68-point landmark head-turn liveness, and 128-D ResNet-34 face embedding.
 * Runs 100% inside the browser (WebGL/CPU) from static model files in /models — no photos ever leave the device.
 */
type FaceApiModule = typeof import("@vladmandic/face-api");

let apiPromise: Promise<FaceApiModule> | null = null;
let modelsLoaded = false;

export const BROWSER_FACE_MODEL = "face-api-resnet34";

export async function ensureFaceModels(): Promise<FaceApiModule> {
  if (!apiPromise) {
    apiPromise = import("@vladmandic/face-api");
  }
  const faceapi = await apiPromise;
  if (!modelsLoaded) {
    const modelUrl = "/models";
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelUrl),
      faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
    ]);
    modelsLoaded = true;
  }
  return faceapi;
}

export interface FrameDetection {
  count: number;
  confidence: number;
  yaw: number;
  descriptor?: Float32Array;
}

function avgPoint(pts: Array<{ x: number; y: number }>) {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

/**
 * Computes head yaw on the un-mirrored video frame:
 *   yaw = (nose_x - eyes_mid_x) / eye_distance
 * Turning to the person's LEFT shifts nose right in the raw frame -> yaw > 0.
 * Turning to the person's RIGHT shifts nose left in the raw frame -> yaw < 0.
 */
function computeYaw(landmarks: { getLeftEye(): Array<{ x: number; y: number }>; getRightEye(): Array<{ x: number; y: number }>; getNose(): Array<{ x: number; y: number }> }): number {
  const leftEye = avgPoint(landmarks.getLeftEye());
  const rightEye = avgPoint(landmarks.getRightEye());
  const nosePts = landmarks.getNose();
  // Landmark index 3 of the nose subset corresponds to nose tip (point 30 in 68-point scheme)
  const noseTip = nosePts[3] ?? nosePts[Math.floor(nosePts.length / 2)];
  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeDist = Math.max(1, Math.abs(rightEye.x - leftEye.x));
  return (noseTip.x - eyeMidX) / eyeDist;
}

export async function detectFaceFrame(
  video: HTMLVideoElement,
  withDescriptor: boolean
): Promise<FrameDetection> {
  const faceapi = await ensureFaceModels();
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.48 });

  if (withDescriptor) {
    const all = await faceapi
      .detectAllFaces(video, options)
      .withFaceLandmarks(true)
      .withFaceDescriptors();
    if (all.length === 0) return { count: 0, confidence: 0, yaw: 0 };
    if (all.length > 1) return { count: all.length, confidence: all[0].detection.score, yaw: 0 };
    const d = all[0];
    return {
      count: 1,
      confidence: d.detection.score,
      yaw: computeYaw(d.landmarks),
      descriptor: d.descriptor,
    };
  }

  const all = await faceapi.detectAllFaces(video, options).withFaceLandmarks(true);
  if (all.length === 0) return { count: 0, confidence: 0, yaw: 0 };
  if (all.length > 1) return { count: all.length, confidence: all[0].detection.score, yaw: 0 };
  const d = all[0];
  return {
    count: 1,
    confidence: d.detection.score,
    yaw: computeYaw(d.landmarks),
  };
}

/** Averages multiple 128-D descriptors for a cleaner, more stable enrollment/probe vector. */
export function averageDescriptors(descriptors: Float32Array[]): number[] {
  const len = descriptors[0].length;
  const out = new Array<number>(len).fill(0);
  for (const d of descriptors) {
    for (let i = 0; i < len; i++) out[i] += d[i];
  }
  const n = descriptors.length;
  for (let i = 0; i < len; i++) out[i] = Number((out[i] / n).toFixed(6));
  return out;
}
