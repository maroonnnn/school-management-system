import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useApi } from "../hooks/useApi";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import { Alert, Field, Loading, PageHeader } from "../components/ui";

import { tr } from "../i18n";
// Requests that a directorate sends to the ministry (budget, staff, buildings...). The ministry reviews and decides.

interface Row {
  id: number; request_number: string; directorate_name: string; request_type: string; title: string; description: string; severity: number;
  status: string; created_by_name: string; submitted_date: string | null; updated_at: string; waiting_days: number;
}
interface Detail extends Row {
  history: { old_status: string | null; new_status: string; notes: string | null; by_name: string; at: string }[];
  comments: { id: number; body: string; author: string; role: string; at: string }[];
}

const TYPE: Record<string, string> = { BUDGET: tr("ميزانية"), TEACHERS: tr("نقص كادر"), BUILDINGS: tr("أبنية وصيانة"), TEXTBOOKS: tr("كتب"), EQUIPMENT: tr("تجهيزات"), POLICY: tr("استفسار أو قرار"), OTHER: tr("أخرى") };
const STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: tr("مسودة"), cls: "text-bg-light border" }, SUBMITTED: { label: tr("تم التقديم"), cls: "text-bg-info" }, UNDER_REVIEW: { label: tr("قيد المراجعة"), cls: "text-bg-primary" },
  RETURNED: { label: tr("مُعاد للتوضيح"), cls: "text-bg-warning" }, APPROVED: { label: tr("مقبول"), cls: "text-bg-success" }, REJECTED: { label: tr("مرفوض"), cls: "text-bg-danger" },
  IN_PROGRESS: { label: tr("قيد التنفيذ"), cls: "text-bg-primary" }, COMPLETED: { label: tr("تم التنفيذ"), cls: "text-bg-success" }, CLOSED: { label: tr("مغلق"), cls: "text-bg-secondary" },
};
interface Action { action: string; label: string; from: string[]; side: "DIR" | "MIN"; note?: string; cls: string }
const ACTIONS: Action[] = [
  { action: "submit", label: tr("تقديم للوزارة"), from: ["DRAFT"], side: "DIR", cls: "btn-primary" },
  { action: "reply", label: tr("إرسال التوضيح"), from: ["RETURNED"], side: "DIR", note: tr("ردّ المديرية على طلب التوضيح:"), cls: "btn-primary" },
  { action: "confirm", label: tr("تأكيد التنفيذ وإغلاق الطلب"), from: ["COMPLETED"], side: "DIR", cls: "btn-success" },
  { action: "review", label: tr("بدء المراجعة"), from: ["SUBMITTED"], side: "MIN", cls: "btn-outline-primary" },
  { action: "approve", label: tr("قبول"), from: ["SUBMITTED", "UNDER_REVIEW"], side: "MIN", cls: "btn-success" },
  { action: "return", label: tr("إعادة للتوضيح"), from: ["SUBMITTED", "UNDER_REVIEW"], side: "MIN", note: tr("ما المطلوب توضيحه من المديرية؟"), cls: "btn-outline-warning" },
  { action: "reject", label: tr("رفض"), from: ["SUBMITTED", "UNDER_REVIEW"], side: "MIN", note: tr("سبب الرفض (إلزامي):"), cls: "btn-outline-danger" },
  { action: "start", label: tr("بدء التنفيذ"), from: ["APPROVED"], side: "MIN", cls: "btn-outline-primary" },
  { action: "complete", label: tr("تم التنفيذ"), from: ["APPROVED", "IN_PROGRESS"], side: "MIN", cls: "btn-success" },
];

const empty = { requestType: "BUDGET", title: "", description: "", severity: "3" };

export default function MinistryRequestsPage() {
  const { user } = useAuth();
  const isMinistry = user?.role === "MINISTRY_ADMIN";
  const [params, setParams] = useSearchParams();
  const openId = params.get("open") ? Number(params.get("open")) : null;
  const [status, setStatus] = useState("");
  const list = useApi<Row[]>(`/ministry-requests${status ? `?status=${status}` : ""}`);
  const detail = useApi<Detail>(openId ? `/ministry-requests/${openId}` : null);
  const [form, setForm] = useState(empty);
  const [showForm, setShowForm] = useState(false);
  const [comment, setComment] = useState("");
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function create(e: FormEvent) {
    e.preventDefault();
    setMsg({ ok: "", err: "" });
    try {
      const r = await apiFetch<{ message: string; data: { id: number } }>("/ministry-requests", { method: "POST", body: JSON.stringify({ ...form, severity: Number(form.severity) }) });
      setMsg({ ok: tr("{{v0}} — راجعها ثم اضغط «تقديم للوزارة»", { v0: r.message }), err: "" });
      setShowForm(false); setForm(empty); list.reload();
      setParams({ open: String(r.data.id) });
    } catch (err) { setMsg({ ok: "", err: (err as Error).message }); }
  }
  async function act(a: Action) {
    let note: string | null = "";
    if (a.note) { note = window.prompt(a.note); if (note === null) return; }
    setMsg({ ok: "", err: "" });
    try {
      const r = await apiFetch<{ message: string }>(`/ministry-requests/${openId}/actions/${a.action}`, { method: "POST", body: JSON.stringify({ note }) });
      setMsg({ ok: r.message, err: "" }); list.reload(); detail.reload();
    } catch (err) { setMsg({ ok: "", err: (err as Error).message }); }
  }
  async function addComment(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/ministry-requests/${openId}/comments`, { method: "POST", body: JSON.stringify({ body: comment }) });
      setComment(""); detail.reload();
    } catch (err) { setMsg({ ok: "", err: (err as Error).message }); }
  }
  async function remove() {
    if (!window.confirm(tr("حذف المسودة؟"))) return;
    try {
      await apiFetch(`/ministry-requests/${openId}`, { method: "DELETE" });
      setParams({}); list.reload();
    } catch (err) { setMsg({ ok: "", err: (err as Error).message }); }
  }

  const d = detail.data;
  const myActions = d ? ACTIONS.filter((a) => a.side === (isMinistry ? "MIN" : "DIR") && a.from.includes(d.status)) : [];

  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader
        title={isMinistry ? tr("طلبات المديريات") : tr("طلبات المديرية للوزارة")}
        subtitle={isMinistry ? tr("طلبات ترفعها المديريات (ميزانية، كادر، أبنية…) — راجعها وقرّر") : tr("ارفع طلباً للوزارة وتابع حالته")}
        actions={!isMinistry && <button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}><i className="bi bi-plus-lg ms-1"></i>{tr("طلب جديد")}</button>}
      />
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err || list.error}</Alert>

      {showForm && (
        <form className="card border-0 shadow-sm rounded-4 mb-4" onSubmit={create}>
          <div className="card-body row g-3">
            <Field label={tr("النوع *")} col="col-md-4"><select className="form-select" value={form.requestType} onChange={set("requestType")}>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label={tr("الأهمية (1 منخفضة – 5 حرجة)")} col="col-md-3"><select className="form-select" value={form.severity} onChange={set("severity")}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
            <Field label={tr("العنوان *")} col="col-md-12"><input className="form-control" value={form.title} onChange={set("title")} required maxLength={200} /></Field>
            <Field label={tr("الوصف *")} col="col-12"><textarea className="form-control" rows={3} value={form.description} onChange={set("description")} required /></Field>
            <div className="col-12 d-flex gap-2"><button className="btn btn-primary">{tr("حفظ كمسودة")}</button><button type="button" className="btn btn-outline-secondary" onClick={() => setShowForm(false)}>{tr("إلغاء")}</button></div>
          </div>
        </form>
      )}

      <div className="d-flex gap-2 mb-3 flex-wrap">
        {["", "SUBMITTED", "UNDER_REVIEW", "RETURNED", "APPROVED", "IN_PROGRESS", "COMPLETED", "REJECTED"].map((s) => (
          <button key={s} className={`btn btn-sm ${status === s ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setStatus(s)}>{s ? STATUS[s]!.label : tr("الكل")}</button>
        ))}
      </div>

      <div className="row g-3">
        <div className={openId ? "col-lg-6" : "col-12"}>
          <div className="card border-0 shadow-sm rounded-4">
            {list.loading && !list.data ? <Loading /> : (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead className="table-light"><tr><th>{tr("الطلب")}</th>{isMinistry && <th>{tr("المديرية")}</th>}<th>{tr("النوع")}</th><th>{tr("الأهمية")}</th><th>{tr("الحالة")}</th><th>{tr("انتظار")}</th></tr></thead>
                  <tbody>
                    {list.data?.map((r) => (
                      <tr key={r.id} role="button" className={r.id === openId ? "table-primary" : ""} onClick={() => setParams({ open: String(r.id) })}>
                        <td className="fw-semibold">{r.title}<div className="small text-secondary">{r.request_number}</div></td>
                        {isMinistry && <td>{r.directorate_name}</td>}
                        <td>{TYPE[r.request_type]}</td><td>{r.severity}/5</td>
                        <td><span className={`badge ${STATUS[r.status]!.cls}`}>{STATUS[r.status]!.label}</span></td>
                        <td className="small">{r.waiting_days} {tr("يوم")}</td>
                      </tr>
                    ))}
                    {list.data?.length === 0 && <tr><td colSpan={6} className="text-center text-secondary py-4">{tr("لا توجد طلبات")}</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        {openId && (
          <div className="col-lg-6">
            <div className="card border-0 shadow-sm rounded-4">
              <div className="card-body">
                {!d ? <Loading /> : (
                  <>
                    <div className="d-flex justify-content-between align-items-start">
                      <div>
                        <h2 className="h5 fw-bold mb-1">{d.title}</h2>
                        <div className="small text-secondary">{d.request_number} · {d.directorate_name} · {TYPE[d.request_type]} {tr("· أهمية")} {d.severity}/5</div>
                      </div>
                      <button className="btn-close" aria-label={tr("إغلاق")} onClick={() => setParams({})}></button>
                    </div>
                    <div className="my-2"><span className={`badge ${STATUS[d.status]!.cls}`}>{STATUS[d.status]!.label}</span></div>
                    <p style={{ whiteSpace: "pre-wrap" }}>{d.description}</p>
                    <div className="d-flex flex-wrap gap-2 mb-3">
                      {myActions.map((a) => <button key={a.action} className={`btn btn-sm ${a.cls}`} onClick={() => act(a)}>{a.label}</button>)}
                      {!isMinistry && d.status === "DRAFT" && <button className="btn btn-sm btn-outline-danger" onClick={remove}>{tr("حذف المسودة")}</button>}
                    </div>
                    <h3 className="h6 fw-bold">{tr("سجل الطلب")}</h3>
                    <ul className="small list-unstyled">
                      {d.history.map((h, i) => <li key={i} className="mb-1"><span className="text-secondary">{h.at}</span> — {STATUS[h.new_status]?.label ?? h.new_status} <span className="text-secondary">({h.by_name})</span>{h.notes && <div>{h.notes}</div>}</li>)}
                    </ul>
                    {d.status !== "DRAFT" && (
                      <>
                        <h3 className="h6 fw-bold">{tr("التعليقات")}</h3>
                        {d.comments.map((c) => <div key={c.id} className="small mb-2"><b>{c.author}</b> <span className="text-secondary">{c.at}</span><div>{c.body}</div></div>)}
                        <form className="d-flex gap-2" onSubmit={addComment}>
                          <input className="form-control form-control-sm" placeholder={tr("أضف تعليقاً...")} value={comment} onChange={(e) => setComment(e.target.value)} required />
                          <button className="btn btn-sm btn-primary text-nowrap">{tr("إرسال")}</button>
                        </form>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
