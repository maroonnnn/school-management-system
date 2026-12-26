import { useState, type ChangeEvent, type FormEvent } from "react";
import { useApi } from "../hooks/useApi";
import { useAuth } from "../context/AuthContext";
import { API_BASE, ApiError, apiFetch, getToken } from "../services/api";
import { Alert, Field, Loading, PageHeader } from "../components/ui";

import { tr } from "../i18n";
// Question papers (quiz / exam) sent by a teacher straight to the principal. Confidential: the principal only.

interface Paper {
  id: number; kind: "QUIZ" | "EXAM"; term: number; exam_date: string | null; title: string; notes: string | null; file_name: string;
  file_size: number; revision: number; status: "SUBMITTED" | "RECEIVED" | "RETURNED"; principal_notes: string | null;
  created_at: string; decided_at: string | null; teacher_name: string; subject_name: string; class_name: string; section_name: string;
}
interface Meta { section_id: number; subject_id: number; class_name: string; section_name: string; subject_name: string }
interface Picked { fileName: string; mimeType: string; dataBase64: string }

const KIND = { QUIZ: tr("مذاكرة"), EXAM: tr("فحص") };
const STATUS = {
  SUBMITTED: { label: tr("بانتظار المدير"), cls: "text-bg-info" },
  RECEIVED: { label: tr("استلمه المدير"), cls: "text-bg-success" },
  RETURNED: { label: tr("أُعيد للتعديل"), cls: "text-bg-warning" },
};
const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

async function pick(e: ChangeEvent<HTMLInputElement>): Promise<Picked | null> {
  const f = e.target.files?.[0];
  if (!f) return null;
  const mime = f.type || MIME_BY_EXT[f.name.split(".").pop()?.toLowerCase() ?? ""] || "";
  if (!Object.values(MIME_BY_EXT).includes(mime)) throw new Error(tr("الملف يجب أن يكون PDF أو Word"));
  if (f.size > 5 * 1024 * 1024) throw new Error(tr("حجم الملف يجب أن يكون أقل من 5 ميغابايت"));
  const dataBase64 = await new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => bad(new Error(tr("تعذّرت قراءة الملف")));
    r.readAsDataURL(f);
  });
  return { fileName: f.name, mimeType: mime, dataBase64 };
}

async function download(p: Paper) {
  const r = await fetch(`${API_BASE}/exam-papers/${p.id}/file`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => null))?.message ?? tr("تعذّر تنزيل الملف"));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = p.file_name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const empty = { kind: "EXAM", target: "", term: "1", examDate: "", title: "", notes: "" };

function TeacherView() {
  const list = useApi<Paper[]>("/exam-papers");
  const meta = useApi<Meta[]>("/exam-papers/meta");
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState<Picked | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [resubmitId, setResubmitId] = useState<number | null>(null);
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    try { setFile(await pick(e)); setMsg({ ok: "", err: "" }); } catch (err) { setFile(null); setMsg({ ok: "", err: (err as Error).message }); }
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!file) return setMsg({ ok: "", err: tr("اختر ملف النموذج") });
    const [sectionId, subjectId] = form.target.split("|").map(Number);
    setBusy(true);
    try {
      const r = await apiFetch<{ message: string }>("/exam-papers", {
        method: "POST",
        body: JSON.stringify({ kind: form.kind, sectionId, subjectId, term: Number(form.term), examDate: form.examDate || null, title: form.title, notes: form.notes, file }),
      });
      setMsg({ ok: r.message, err: "" });
      setForm(empty); setFile(null); setShowForm(false); list.reload();
    } catch (err) { setMsg({ ok: "", err: (err as Error).message }); } finally { setBusy(false); }
  }
  async function resubmit(p: Paper, e: ChangeEvent<HTMLInputElement>) {
    try {
      const f = await pick(e);
      if (!f) return;
      const r = await apiFetch<{ message: string }>(`/exam-papers/${p.id}/resubmit`, { method: "POST", body: JSON.stringify({ file: f }) });
      setMsg({ ok: r.message, err: "" }); setResubmitId(null); list.reload();
    } catch (err) { setMsg({ ok: "", err: (err as Error).message }); }
  }

  return (
    <>
      <PageHeader title={tr("نماذج الأسئلة")} subtitle={tr("أرسل نموذج أسئلة المذاكرة أو الفحص مباشرة إلى مدير المدرسة — لا يراه غيره")}
        actions={<button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}><i className="bi bi-upload ms-1"></i>{tr("إرسال نموذج جديد")}</button>} />
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err || list.error}</Alert>
      {showForm && (
        <form className="card border-0 shadow-sm rounded-4 mb-4" onSubmit={send}>
          <div className="card-body row g-3">
            <Field label={tr("النوع *")} col="col-md-3">
              <select className="form-select" value={form.kind} onChange={set("kind")}><option value="EXAM">{tr("فحص")}</option><option value="QUIZ">{tr("مذاكرة")}</option></select>
            </Field>
            <Field label={tr("المادة والشعبة *")} col="col-md-5">
              <select className="form-select" value={form.target} onChange={set("target")} required>
                <option value="">{tr("اختر...")}</option>
                {meta.data?.map((m) => <option key={`${m.section_id}|${m.subject_id}`} value={`${m.section_id}|${m.subject_id}`}>{m.subject_name} — {m.class_name} {tr("شعبة")} {m.section_name}</option>)}
              </select>
            </Field>
            <Field label={tr("الفصل *")} col="col-md-2">
              <select className="form-select" value={form.term} onChange={set("term")}><option value="1">{tr("الأول")}</option><option value="2">{tr("الثاني")}</option></select>
            </Field>
            <Field label={tr("تاريخ الإجراء")} col="col-md-2"><input type="date" className="form-control" value={form.examDate} onChange={set("examDate")} /></Field>
            <Field label={tr("العنوان *")} col="col-md-12"><input className="form-control" value={form.title} onChange={set("title")} required maxLength={200} placeholder={tr("مثال: مذاكرة الوحدة الثانية — الجبر")} /></Field>
            <Field label={tr("ملاحظات للمدير")} col="col-12"><textarea className="form-control" rows={2} value={form.notes} onChange={set("notes")} /></Field>
            <div className="col-12">
              <label className="form-label fw-semibold small mb-1">{tr("ملف النموذج (PDF أو Word، حتى 5 ميغابايت) *")}</label>
              <input type="file" className="form-control" accept=".pdf,.doc,.docx" onChange={choose} />
              <div className="small text-secondary mt-1"><i className="bi bi-shield-lock ms-1"></i>{tr("يُحفظ الملف مشفّراً، ويراه المدير فقط، وكل تنزيل له يُسجَّل.")}</div>
            </div>
            <div className="col-12 d-flex gap-2"><button className="btn btn-primary" disabled={busy}>{busy ? tr("جارٍ الإرسال...") : tr("إرسال إلى المدير")}</button><button type="button" className="btn btn-outline-secondary" onClick={() => setShowForm(false)}>{tr("إلغاء")}</button></div>
          </div>
        </form>
      )}
      <div className="card border-0 shadow-sm rounded-4">
        {list.loading && !list.data ? <Loading /> : (
          <div className="table-responsive">
            <table className="table align-middle mb-0">
              <thead className="table-light"><tr><th>{tr("النموذج")}</th><th>{tr("المادة والشعبة")}</th><th>{tr("التاريخ")}</th><th>{tr("الحالة")}</th><th></th></tr></thead>
              <tbody>
                {list.data?.map((p) => (
                  <tr key={p.id}>
                    <td><span className="badge text-bg-light border ms-1">{KIND[p.kind]}</span>{p.title}<div className="small text-secondary">{p.file_name}{p.revision > 1 ? tr(" · النسخة {{v0}}", { v0: p.revision }) : ""}</div></td>
                    <td>{p.subject_name}<div className="small text-secondary">{p.class_name} {tr("شعبة")} {p.section_name} {tr("· الفصل")} {p.term}</div></td>
                    <td className="small">{p.exam_date ?? "—"}<div className="text-secondary">{tr("أُرسل")} {p.created_at}</div></td>
                    <td><span className={`badge ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>{p.principal_notes && <div className="small text-danger mt-1">{p.principal_notes}</div>}</td>
                    <td className="text-nowrap">
                      {p.status === "RETURNED" && (resubmitId === p.id
                        ? <input type="file" className="form-control form-control-sm" accept=".pdf,.doc,.docx" onChange={(e) => resubmit(p, e)} />
                        : <button className="btn btn-sm btn-warning" onClick={() => setResubmitId(p.id)}>{tr("إرسال نسخة معدّلة")}</button>)}
                    </td>
                  </tr>
                ))}
                {list.data?.length === 0 && <tr><td colSpan={5} className="text-center text-secondary py-4">{tr("لم ترسل أي نموذج بعد")}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

function PrincipalView() {
  const [filter, setFilter] = useState("");
  const list = useApi<Paper[]>("/exam-papers");
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const [returning, setReturning] = useState<number | null>(null);
  const [note, setNote] = useState("");

  async function decide(p: Paper, action: "RECEIVE" | "RETURN") {
    try {
      const r = await apiFetch<{ message: string }>(`/exam-papers/${p.id}/decide`, { method: "POST", body: JSON.stringify({ action, notes: note }) });
      setMsg({ ok: r.message, err: "" }); setReturning(null); setNote(""); list.reload();
    } catch (err) { setMsg({ ok: "", err: (err as Error).message }); }
  }
  const rows = (list.data ?? []).filter((p) => !filter || p.status === filter);
  const pending = (list.data ?? []).filter((p) => p.status === "SUBMITTED").length;

  return (
    <>
      <PageHeader title={tr("نماذج الأسئلة")} subtitle={tr("نماذج المذاكرات والفحوص التي أرسلها المعلمون إليك مباشرة — سرّية")} />
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err || list.error}</Alert>
      <div className="d-flex gap-2 mb-3 flex-wrap">
        {[["", tr("الكل ({{v0}})", { v0: list.data?.length ?? 0 })], ["SUBMITTED", tr("بانتظارك ({{v0}})", { v0: pending })], ["RECEIVED", tr("المستلمة")], ["RETURNED", tr("المعادة")]].map(([v, l]) => (
          <button key={v} className={`btn btn-sm ${filter === v ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setFilter(v)}>{l}</button>
        ))}
      </div>
      <div className="card border-0 shadow-sm rounded-4">
        {list.loading && !list.data ? <Loading /> : (
          <div className="table-responsive">
            <table className="table align-middle mb-0">
              <thead className="table-light"><tr><th>{tr("النموذج")}</th><th>{tr("المعلم")}</th><th>{tr("المادة والشعبة")}</th><th>{tr("الحالة")}</th><th></th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td><span className="badge text-bg-light border ms-1">{KIND[p.kind]}</span>{p.title}
                      <div className="small text-secondary">{p.exam_date ? tr("بتاريخ {{v0}} · ", { v0: p.exam_date }) : ""}{tr("أُرسل")} {p.created_at}{p.revision > 1 ? tr(" · النسخة {{v0}}", { v0: p.revision }) : ""}</div>
                      {p.notes && <div className="small">{p.notes}</div>}</td>
                    <td>{p.teacher_name}</td>
                    <td>{p.subject_name}<div className="small text-secondary">{p.class_name} {tr("شعبة")} {p.section_name} {tr("· الفصل")} {p.term}</div></td>
                    <td><span className={`badge ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>{p.principal_notes && <div className="small text-secondary mt-1">{p.principal_notes}</div>}</td>
                    <td className="text-nowrap">
                      <button className="btn btn-sm btn-outline-primary ms-1" onClick={() => download(p).catch((e) => setMsg({ ok: "", err: (e as Error).message }))}><i className="bi bi-download ms-1"></i>{tr("تنزيل")}</button>
                      {p.status === "SUBMITTED" && (returning === p.id ? (
                        <span className="d-inline-flex gap-1">
                          <input className="form-control form-control-sm" style={{ width: 200 }} placeholder={tr("سبب الإعادة (إلزامي)")} value={note} onChange={(e) => setNote(e.target.value)} />
                          <button className="btn btn-sm btn-warning" disabled={!note.trim()} onClick={() => decide(p, "RETURN")}>{tr("إعادة")}</button>
                          <button className="btn btn-sm btn-outline-secondary" onClick={() => setReturning(null)}>{tr("إلغاء")}</button>
                        </span>
                      ) : (
                        <>
                          <button className="btn btn-sm btn-success ms-1" onClick={() => decide(p, "RECEIVE")}>{tr("تم الاستلام")}</button>
                          <button className="btn btn-sm btn-outline-warning" onClick={() => { setReturning(p.id); setNote(""); }}>{tr("إعادة للتعديل")}</button>
                        </>
                      ))}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={5} className="text-center text-secondary py-4">{tr("لا توجد نماذج")}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

export default function ExamPapersPage() {
  const { user } = useAuth();
  return <div className="container-fluid p-3 p-lg-4">{user?.role === "TEACHER" ? <TeacherView /> : <PrincipalView />}</div>;
}
