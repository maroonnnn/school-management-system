import { useState } from "react";
import { useApi } from "../hooks/useApi";
import { ApiError, apiFetch } from "../services/api";
import { Alert, Loading } from "./ui";

import { tr } from "../i18n";
interface Rates { threshold: number; far: number; frr: number }
interface Calibration {
  model: string;
  currentThreshold: number;
  enough: boolean;
  minSamples: number;
  genuineCount: number;
  impostorCount: number;
  otsu: { threshold: number; separability: number } | null;
  atOtsu: Rates | null;
  atCurrent: Rates;
  eer: Rates | null;
  histogram: { from: number; to: number; genuine: number; impostor: number }[];
  reasons: string[];
  sources: {
    genuine: { enrolment: number; confirmed: number; accepted: number; acceptedUsed: boolean };
    impostor: { pairs: number; denied: number };
  };
}

const MODELS: [string, string][] = [["sface-2021dec", tr("خدمة Python (SFace)")], ["face-api-resnet34", tr("المتصفح (face-api)")]];
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Histogram of genuine vs impostor scores with the current and the Otsu thresholds (plain SVG, RTL-safe). */
function Histogram({ c }: { c: Calibration }) {
  const W = 640, H = 200, pad = 28;
  // each group as a share of its own size (the groups can differ 100×) — same idea as the balanced Otsu
  const gShare = (b: Calibration["histogram"][number]) => (c.genuineCount ? b.genuine / c.genuineCount : 0);
  const iShare = (b: Calibration["histogram"][number]) => (c.impostorCount ? b.impostor / c.impostorCount : 0);
  const max = Math.max(0.01, ...c.histogram.map((b) => Math.max(gShare(b), iShare(b))));
  const bw = (W - pad * 2) / c.histogram.length;
  const x = (score: number) => pad + score * (W - pad * 2);
  const y = (n: number) => H - pad - (n / max) * (H - pad * 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-100" style={{ direction: "ltr", maxHeight: 240 }} role="img"
      aria-label={tr("توزيع درجات التشابه: نفس الشخص مقابل أشخاص مختلفين")}>
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke="#999" />
      {c.histogram.map((b, i) => (
        <g key={i}>
          <rect x={pad + i * bw + 1} y={y(iShare(b))} width={bw / 2 - 1} height={H - pad - y(iShare(b))} fill="var(--brand-gold-500, #b9a26a)">
            <title>{tr("{{v0}}–{{v1}}: أشخاص مختلفون {{v2}} ({{v3}})", { v0: b.from, v1: b.to, v2: b.impostor, v3: pct(iShare(b)) })}</title>
          </rect>
          <rect x={pad + i * bw + bw / 2} y={y(gShare(b))} width={bw / 2 - 1} height={H - pad - y(gShare(b))} fill="var(--brand-green-600, #1f6b52)">
            <title>{tr("{{v0}}–{{v1}}: نفس الشخص {{v2}} ({{v3}})", { v0: b.from, v1: b.to, v2: b.genuine, v3: pct(gShare(b)) })}</title>
          </rect>
        </g>
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <text key={t} x={x(t)} y={H - 8} fontSize="11" textAnchor="middle" fill="#666">{t}</text>)}
      <line x1={x(c.currentThreshold)} y1={pad / 2} x2={x(c.currentThreshold)} y2={H - pad} stroke="#c0392b" strokeDasharray="4 3" />
      <text x={x(c.currentThreshold) + 4} y={pad / 2 + 10} fontSize="11" fill="#c0392b">{tr("الحالية")} {c.currentThreshold}</text>
      {c.otsu && (
        <>
          <line x1={x(c.otsu.threshold)} y1={pad / 2} x2={x(c.otsu.threshold)} y2={H - pad} stroke="#0b3b2e" strokeWidth="2" />
          <text x={x(c.otsu.threshold) + 4} y={pad / 2 + 24} fontSize="11" fontWeight="bold" fill="#0b3b2e">{tr("أوتسو")} {c.otsu.threshold}</text>
        </>
      )}
    </svg>
  );
}

/**
 * Otsu calibration of the face-match threshold: the system proposes, a person applies.
 * Shown to the directorate / ministry inside the settings page.
 */
export default function FaceCalibrationPanel({ canEdit, onApplied }: { canEdit: boolean; onApplied: () => void }) {
  const [model, setModel] = useState(MODELS[0]![0]);
  const { data: c, loading, error, reload } = useApi<Calibration>(`/face/calibration?model=${model}`);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function apply(t: number) {
    try {
      const r = await apiFetch<{ message: string }>("/schedule/settings/face_match_threshold", { method: "PUT", body: JSON.stringify({ value: t }) });
      setMsg({ ok: true, text: r.message });
      reload();
      onApplied();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : tr("حدث خطأ") });
    }
  }

  return (
    <div className="card border-0 shadow-sm rounded-4 mb-3">
      <div className="card-body">
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-2">
          <h2 className="h6 fw-bold mb-0">{tr("معايرة حد تطابق الوجه بطريقة أوتسو")}</h2>
          <select className="form-select form-select-sm w-auto" value={model} onChange={(e) => setModel(e.target.value)} aria-label={tr("نموذج التعرّف")}>
            {MODELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <p className="small text-secondary">{tr("يجمع النظام درجات التشابه لنفس الشخص (متجها التسجيل، والمحاولات التي أكّدها المدير) ولأشخاص مختلفين (موظفو المدرسة الواحدة فيما بينهم، والمحاولات المرفوضة)، ثم يختار العتبة التي تعظّم التباين بين المجموعتين. لا تتغيّر العتبة إلا باعتمادك.")}</p>
        {msg && <Alert kind={msg.ok ? "success" : "danger"}>{msg.text}</Alert>}
        {loading && <Loading />}
        {error && <Alert kind="danger">{error}</Alert>}
        {c && (
          <>
            <div className="row g-2 small mb-2">
              <div className="col-md-6">
                <span className="badge" style={{ background: "var(--brand-green-600, #1f6b52)" }}>{tr("نفس الشخص:")} {c.genuineCount}</span>{" "}
                <span className="text-secondary">{tr("تسجيل")} {c.sources.genuine.enrolment} {tr("· مؤكَّدة")} {c.sources.genuine.confirmed} {tr("· حضور مقبول")} {c.sources.genuine.accepted}</span>
              </div>
              <div className="col-md-6">
                <span className="badge text-dark" style={{ background: "var(--brand-gold-500, #b9a26a)" }}>{tr("أشخاص مختلفون:")} {c.impostorCount}</span>{" "}
                <span className="text-secondary">{tr("أزواج الموظفين")} {c.sources.impostor.pairs} {tr("· مرفوضة")} {c.sources.impostor.denied}</span>
              </div>
            </div>
            <Histogram c={c} />
            <div className="small text-secondary text-center mb-2">{tr("ارتفاع العمود = نسبة المجموعة في هذا المجال (كل مجموعة من حجمها) · الذهبي: أشخاص مختلفون · الأخضر: نفس الشخص")}</div>
            <div className="table-responsive">
              <table className="table table-sm align-middle small mb-2" style={{ maxWidth: 560 }}>
                <thead><tr><th>{tr("العتبة")}</th><th>{tr("القيمة")}</th><th>{tr("قبول خاطئ (FAR)")}</th><th>{tr("رفض خاطئ (FRR)")}</th><th></th></tr></thead>
                <tbody>
                  <tr><td>{tr("الحالية")}</td><td>{c.atCurrent.threshold}</td><td>{pct(c.atCurrent.far)}</td><td>{pct(c.atCurrent.frr)}</td><td></td></tr>
                  {c.atOtsu && (
                    <tr className="table-success">
                      <td className="fw-bold">{tr("أوتسو")}</td><td>{c.atOtsu.threshold}</td><td>{pct(c.atOtsu.far)}</td><td>{pct(c.atOtsu.frr)}</td>
                      <td>{canEdit && c.atOtsu.threshold !== c.currentThreshold && (
                        <button className="btn btn-sm btn-primary" onClick={() => void apply(c.atOtsu!.threshold)}>{tr("اعتماد")}</button>
                      )}</td>
                    </tr>
                  )}
                  {c.eer && <tr><td>{tr("تساوي الخطأين (EER)")}</td><td>{c.eer.threshold}</td><td>{pct(c.eer.far)}</td><td>{pct(c.eer.frr)}</td><td></td></tr>}
                </tbody>
              </table>
            </div>
            {c.reasons.map((r, i) => <div key={i} className={`small ${c.enough ? "" : "text-warning-emphasis"}`}>{r}</div>)}
            <div className="small text-secondary mt-1">{tr("العتبة واحدة للنظام كله؛ عايرها على النموذج الذي تستعمله مدارسك فعلاً.")}</div>
          </>
        )}
      </div>
    </div>
  );
}
