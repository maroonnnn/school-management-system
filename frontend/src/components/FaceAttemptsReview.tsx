import { useState } from "react";
import { useApi } from "../hooks/useApi";
import { ApiError, apiFetch } from "../services/api";
import { Alert, Loading } from "./ui";

import { tr } from "../i18n";
interface Attempt {
  id: number;
  status: "PENDING" | "CONFIRMED" | "DENIED";
  score: number;
  created_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  full_name: string;
  employee_number: string;
  attempts_30d: number;
}

const STATUS: Record<Attempt["status"], [string, string]> = {
  PENDING: [tr("بانتظار قرارك"), "text-bg-warning"],
  CONFIRMED: [tr("أُكّدت وسُجّلت"), "text-bg-success"],
  DENIED: [tr("رُفضت"), "text-bg-secondary"],
};

/**
 * Kiosk attempts that the face match did not accept: the person named themselves on the device.
 * Confirm = "it was really them" (the movement is recorded at the attempt's time); deny = nothing is recorded.
 * Each decision also labels the score for calibrating the threshold (Otsu). No image is kept.
 */
export default function FaceAttemptsReview() {
  const { data, loading, error, reload } = useApi<{ threshold: number; attempts: Attempt[] }>("/face/attempts");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  async function review(id: number, decision: "CONFIRM" | "DENY") {
    try {
      const r = await apiFetch<{ message: string }>(`/face/attempts/${id}/review`, {
        method: "POST", body: JSON.stringify({ decision, note: notes[id] ?? "" }),
      });
      setMsg({ ok: true, text: r.message });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : tr("حدث خطأ") });
    }
  }

  if (loading) return <Loading />;
  if (error) return <Alert kind="danger">{error}</Alert>;
  const list = data?.attempts ?? [];
  return (
    <div>
      <p className="text-secondary small">{tr("محاولات لم يقبلها التعرّف الآلي (الحد الحالي")} {data?.threshold}{tr(") واختار صاحبها اسمه على جهاز الحضور. لا تُحفظ أي صورة: قرّر بناءً على معرفتك بوجود الموظف. التأكيد يسجّل حركته بوقت المحاولة، وكل قرار يُستعمل لمعايرة عتبة التطابق.")}</p>
      {msg && <Alert kind={msg.ok ? "success" : "danger"}>{msg.text}</Alert>}
      {!list.length ? (
        <div className="text-secondary">{tr("لا توجد محاولات.")}</div>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm align-middle">
            <thead>
              <tr><th>{tr("الموظف")}</th><th>{tr("الوقت")}</th><th>{tr("درجة التشابه")}</th><th>{tr("محاولات 30 يوماً")}</th><th>{tr("الحالة")}</th><th></th></tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td>{a.full_name}<div className="small text-secondary">{a.employee_number}</div></td>
                  <td>{a.created_at}</td>
                  <td>{Math.round(a.score * 100)}%</td>
                  <td>
                    {a.attempts_30d}
                    {a.attempts_30d >= 3 && <span className="badge text-bg-warning me-1" title={tr("تتكرر محاولاته — قد يحتاج إعادة تسجيل الوجه")}>{tr("متكرر")}</span>}
                  </td>
                  <td><span className={`badge ${STATUS[a.status][1]}`}>{STATUS[a.status][0]}</span>{a.review_note && <div className="small text-secondary">{a.review_note}</div>}</td>
                  <td>
                    {a.status === "PENDING" && (
                      <div className="d-flex flex-wrap gap-1">
                        <input className="form-control form-control-sm" style={{ maxWidth: 160 }} placeholder={tr("ملاحظة (اختياري)")} aria-label={tr("ملاحظة")}
                          value={notes[a.id] ?? ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
                        <button className="btn btn-sm btn-success" onClick={() => void review(a.id, "CONFIRM")}>{tr("هو نفسه")}</button>
                        <button className="btn btn-sm btn-outline-danger" onClick={() => void review(a.id, "DENY")}>{tr("ليس هو")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
