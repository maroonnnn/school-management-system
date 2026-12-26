import { useState, type FormEvent } from "react";
import { useApi } from "../hooks/useApi";
import { API_BASE, ApiError, apiFetch, getToken } from "../services/api";
import { Alert, Loading, PageHeader } from "../components/ui";

import { tr } from "../i18n";
// Scholarship candidates. The national baccalaureate examination is run by the ministry and its results are public; the
// directorate records, for each of its schools that has a baccalaureate class, the first student and the total.

interface Top { studentId: number; name: string; studentNumber: string | null; section: string; track: string | null; total: number; max: number; percent: number }
interface SchoolTop { schoolId: number; schoolName: string; bacStudents: number; top: Top | null }
interface Candidate { id: number; full_name: string; student_number: string | null; section_name: string; track: string | null }

const thisYear = new Date().getFullYear();

async function downloadXlsx(path: string, fileName: string) {
  const r = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => null))?.message ?? tr("تعذّر تنزيل الملف"));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

function SchoolCard({ s, year, onSaved }: { s: SchoolTop; year: number; onSaved: (m: string) => void }) {
  const [editing, setEditing] = useState(false);
  const candidates = useApi<Candidate[]>(editing ? `/scholarships/candidates?schoolId=${s.schoolId}` : null);
  const [studentId, setStudentId] = useState("");
  const [total, setTotal] = useState("");
  const [max, setMax] = useState("2400");
  const [err, setErr] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      const r = await apiFetch<{ message: string }>("/scholarships/top", {
        method: "PUT", body: JSON.stringify({ examYear: year, schoolId: s.schoolId, studentId: Number(studentId), totalScore: Number(total), maxScore: Number(max) }),
      });
      setEditing(false);
      onSaved(r.message);
    } catch (e2) { setErr((e2 as Error).message); }
  }
  async function clear() {
    try {
      const r = await apiFetch<{ message: string }>(`/scholarships/top?examYear=${year}&schoolId=${s.schoolId}`, { method: "DELETE" });
      onSaved(r.message);
    } catch (e2) { setErr((e2 as Error).message); }
  }

  return (
    <div className="col-lg-6">
      <div className="card border-0 shadow-sm rounded-4 h-100">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-baseline mb-2">
            <h2 className="h6 fw-bold mb-0"><i className="bi bi-award ms-1"></i>{s.schoolName}</h2>
            <span className="small text-secondary">{s.bacStudents} {tr("طالب بكالوريا")}</span>
          </div>
          {s.top ? (
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <div className="fs-5 fw-bold">{s.top.name}</div>
                <div className="small text-secondary">{s.top.studentNumber} · {s.top.section}{s.top.track ? ` (${s.top.track})` : ""}</div>
              </div>
              <div className="text-center"><div className="fs-4 fw-bold text-success">{s.top.total}</div><div className="small text-secondary">{tr("من")} {s.top.max} · {s.top.percent}%</div></div>
            </div>
          ) : (
            <p className="text-secondary mb-0">{tr("لم يُسجَّل الطالب الأول لهذه المدرسة بعد.")}</p>
          )}
          <Alert kind="danger">{err}</Alert>
          {editing ? (
            <form className="row g-2 mt-2 no-print" onSubmit={save}>
              <div className="col-12">
                <select className="form-select form-select-sm" value={studentId} onChange={(e) => setStudentId(e.target.value)} required aria-label={tr("الطالب")}>
                  <option value="">{tr("اختر الطالب الأول...")}</option>
                  {candidates.data?.map((c) => <option key={c.id} value={c.id}>{c.full_name} — {c.section_name}{c.track ? ` (${c.track})` : ""}</option>)}
                </select>
              </div>
              <div className="col-6"><input type="number" step="0.5" min={0} className="form-control form-control-sm" placeholder={tr("المجموع")} value={total} onChange={(e) => setTotal(e.target.value)} required aria-label={tr("المجموع")} /></div>
              <div className="col-6"><input type="number" min={1} className="form-control form-control-sm" placeholder={tr("العلامة العظمى")} value={max} onChange={(e) => setMax(e.target.value)} required aria-label={tr("العلامة العظمى")} /></div>
              <div className="col-12 d-flex gap-2"><button className="btn btn-sm btn-primary">{tr("حفظ")}</button><button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setEditing(false)}>{tr("إلغاء")}</button></div>
            </form>
          ) : (
            <div className="mt-3 d-flex gap-2 no-print">
              <button className="btn btn-sm btn-outline-primary" onClick={() => { setStudentId(s.top ? String(s.top.studentId) : ""); setTotal(s.top ? String(s.top.total) : ""); setEditing(true); }}>
                {s.top ? tr("تغيير") : tr("تسجيل الطالب الأول")}
              </button>
              {s.top && <button className="btn btn-sm btn-outline-danger" onClick={clear}>{tr("حذف")}</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ScholarshipsPage() {
  const [year, setYear] = useState(String(thisYear));
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const top = useApi<{ examYear: number; schools: SchoolTop[] }>(`/scholarships/top?examYear=${year}`);

  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader title={tr("منح الأوائل")} subtitle={tr("الطالب الأول بكل مدرسة فيها بكالوريا — مرشّحو المنحة المالية")} />
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err || top.error}</Alert>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3 no-print">
        <div><label className="form-label small mb-0">{tr("سنة الفحص")}</label><input type="number" className="form-control" style={{ width: 120 }} value={year} onChange={(e) => setYear(e.target.value)} /></div>
        <button className="btn btn-outline-success" onClick={() => downloadXlsx(`/scholarships/top?examYear=${year}&format=xlsx`, tr("الأوائل {{v0}}.xlsx", { v0: year })).catch((e) => setMsg({ ok: "", err: (e as Error).message }))}>
          <i className="bi bi-file-earmark-excel ms-1"></i>Excel
        </button>
        <button className="btn btn-outline-secondary" onClick={() => window.print()}><i className="bi bi-printer ms-1"></i>{tr("طباعة")}</button>
      </div>
      {top.loading && !top.data ? <Loading /> : (
        <div className="row g-3">
          {top.data?.schools.map((s) => <SchoolCard key={`${s.schoolId}-${year}`} s={s} year={Number(year)} onSaved={(m) => { setMsg({ ok: m, err: "" }); top.reload(); }} />)}
          {top.data?.schools.length === 0 && <p className="text-secondary">{tr("لا توجد مدارس فيها صف بكالوريا ضمن مديريتك.")}</p>}
        </div>
      )}
      <p className="small text-secondary mt-3">{tr("نتائج الفحص العام تصدر عن وزارة التربية؛ تسجّل المديرية هنا الطالب الأول لكل مدرسة ومجموعه. القائمة أداة مساعدة لقرار المنحة ولا تمنح شيئاً تلقائياً، وكل اطلاع عليها يُسجَّل بسجل التدقيق.")}</p>
    </div>
  );
}
