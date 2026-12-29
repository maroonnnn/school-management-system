import { useRef, useState, type FormEvent } from "react";
import { useApi } from "../hooks/useApi";
import { API_BASE, ApiError, apiFetch, getToken } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { Alert, Loading, PageHeader } from "../components/ui";

import { tr } from "../i18n";
// Top-student grants. The ministry runs the national baccalaureate examination; the directorate uploads the marks of all
// its grade-12 students (Excel file or one by one). Students at or above the threshold (settings, 95% by default) appear
// among the top students with their school; the first of each school comes from the same marks. The ministry sees counts only.

interface Mark { studentId: number; name: string; studentNumber: string | null; schoolId: number; schoolName: string; section: string; track: string | null; total: number; max: number; percent: number; rank?: number }
interface SchoolRow { schoolId: number; schoolName: string; bacStudents: number; uploaded: number; aboveCount: number; top: Mark | null }
interface Results { examYear: number; minPercent: number; above: Mark[]; schools: SchoolRow[] }
interface Candidate { id: number; full_name: string; student_number: string | null; section_name: string; track: string | null }
interface DirSummary { id: number; name: string; bac_students: number; uploaded: number; above: number; best_percent: number | null }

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

function fileToBase64(f: File): Promise<string> {
  return new Promise((ok, fail) => {
    const rd = new FileReader();
    rd.onload = () => ok(String(rd.result));
    rd.onerror = () => fail(rd.error);
    rd.readAsDataURL(f);
  });
}

// ---------------------------------------------------------------- directorate: upload + one mark by hand
function UploadCard({ year, schools, onDone }: { year: number; schools: SchoolRow[]; onDone: (m: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [max, setMax] = useState("2400");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [skipped, setSkipped] = useState<{ row: number; number: string; reason: string }[]>([]);
  // one mark by hand
  const [schoolId, setSchoolId] = useState("");
  const cands = useApi<Candidate[]>(schoolId ? `/scholarships/candidates?schoolId=${schoolId}` : null);
  const [studentId, setStudentId] = useState("");
  const [total, setTotal] = useState("");

  async function upload(e: FormEvent) {
    e.preventDefault();
    const f = fileRef.current?.files?.[0];
    if (!f) { setErr(tr("اختر ملف Excel")); return; }
    setBusy(true); setErr(""); setSkipped([]);
    try {
      const r = await apiFetch<{ message: string; data: { skipped: { row: number; number: string; reason: string }[] } }>("/scholarships/upload", {
        method: "POST", body: JSON.stringify({ examYear: year, maxScore: Number(max), fileBase64: await fileToBase64(f) }),
      });
      setSkipped(r.data.skipped);
      if (fileRef.current) fileRef.current.value = "";
      onDone(r.message);
    } catch (e2) { setErr((e2 as Error).message); }
    setBusy(false);
  }
  async function saveOne(e: FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      const r = await apiFetch<{ message: string }>("/scholarships/result", {
        method: "PUT", body: JSON.stringify({ examYear: year, studentId: Number(studentId), totalScore: Number(total), maxScore: Number(max) }),
      });
      setStudentId(""); setTotal("");
      onDone(r.message);
    } catch (e2) { setErr((e2 as Error).message); }
  }

  return (
    <div className="card border-0 shadow-sm rounded-4 mb-3 no-print">
      <div className="card-body">
        <h2 className="h6 fw-bold mb-1"><i className="bi bi-upload ms-1"></i>{tr("رفع علامات فحص البكالوريا")}</h2>
        <p className="small text-secondary mb-3">{tr("نزّل القالب (فيه طلاب الصف الثاني عشر بمدارسك)، اكتب المجموع لكل طالب، ثم ارفع الملف. العلامة الموجودة تُستبدل.")}</p>
        <Alert kind="danger">{err}</Alert>
        <form className="d-flex flex-wrap gap-2 align-items-end mb-2" onSubmit={upload}>
          <button type="button" className="btn btn-outline-success" onClick={() => downloadXlsx(`/scholarships/template?examYear=${year}`, `bac-marks-${year}.xlsx`).catch((e2) => setErr((e2 as Error).message))}>
            <i className="bi bi-file-earmark-arrow-down ms-1"></i>{tr("تنزيل القالب")}</button>
          <div><label className="form-label small mb-0">{tr("ملف العلامات (.xlsx)")}</label><input ref={fileRef} type="file" accept=".xlsx" className="form-control" /></div>
          <div><label className="form-label small mb-0">{tr("العلامة العظمى")}</label><input type="number" min={1} className="form-control" style={{ width: 110 }} value={max} onChange={(e) => setMax(e.target.value)} /></div>
          <button className="btn btn-primary" disabled={busy}>{busy ? tr("جارٍ الرفع...") : tr("رفع العلامات")}</button>
        </form>
        {skipped.length > 0 && (
          <div className="alert alert-warning small py-2">
            <div className="fw-semibold mb-1">{tr("أسطر لم تُحفظ:")}</div>
            <ul className="mb-0">{skipped.slice(0, 12).map((s) => <li key={s.row}>{tr("السطر")} {s.row} ({s.number || "—"}): {s.reason}</li>)}</ul>
          </div>
        )}
        <details className="mt-2">
          <summary className="small fw-semibold">{tr("إضافة أو تصحيح علامة طالب واحد")}</summary>
          <form className="row g-2 align-items-end mt-1" onSubmit={saveOne}>
            <div className="col-md-4"><label className="form-label small mb-0">{tr("المدرسة")}</label>
              <select className="form-select form-select-sm" value={schoolId} onChange={(e) => { setSchoolId(e.target.value); setStudentId(""); }} required>
                <option value="">{tr("— اختر —")}</option>
                {schools.map((s) => <option key={s.schoolId} value={s.schoolId}>{s.schoolName}</option>)}
              </select></div>
            <div className="col-md-4"><label className="form-label small mb-0">{tr("الطالب")}</label>
              <select className="form-select form-select-sm" value={studentId} onChange={(e) => setStudentId(e.target.value)} required>
                <option value="">{tr("— اختر —")}</option>
                {(cands.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.full_name} — {c.section_name}{c.track ? ` (${c.track})` : ""}</option>)}
              </select></div>
            <div className="col-md-2"><label className="form-label small mb-0">{tr("المجموع")}</label>
              <input type="number" step="0.5" min={0} className="form-control form-control-sm" value={total} onChange={(e) => setTotal(e.target.value)} required /></div>
            <div className="col-md-2"><button className="btn btn-sm btn-primary w-100">{tr("حفظ")}</button></div>
          </form>
        </details>
      </div>
    </div>
  );
}

function ThresholdEditor({ value, onSaved }: { value: number; onSaved: (m: string) => void }) {
  const [v, setV] = useState(String(value));
  const [err, setErr] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      const r = await apiFetch<{ message: string }>("/schedule/settings/scholarship_min_percent", { method: "PUT", body: JSON.stringify({ value: Number(v) }) });
      onSaved(r.message);
    } catch (e2) { setErr((e2 as Error).message); }
  }
  return (
    <form className="d-flex gap-2 align-items-end no-print" onSubmit={save}>
      <div><label className="form-label small mb-0">{tr("الحد الأدنى للنسبة %")}</label>
        <input type="number" min={50} max={100} step="0.5" className="form-control" style={{ width: 110 }} value={v} onChange={(e) => setV(e.target.value)} /></div>
      <button className="btn btn-outline-primary">{tr("حفظ الحد")}</button>
      {err && <span className="small text-danger">{err}</span>}
    </form>
  );
}

function DirectorateView() {
  const [year, setYear] = useState(String(thisYear));
  const y = Number(year);
  const valid = Number.isInteger(y) && y >= 2000 && y <= 2100;
  const { data, loading, error, reload } = useApi<Results>(valid ? `/scholarships/results?examYear=${y}` : null);
  const [tab, setTab] = useState<"above" | "schools">("above");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const done = (m: string) => { setMsg(m); reload(); };

  async function remove(studentId: number) {
    if (!window.confirm(tr("حذف علامة هذا الطالب؟"))) return;
    try {
      const r = await apiFetch<{ message: string }>(`/scholarships/result?examYear=${y}&studentId=${studentId}`, { method: "DELETE" });
      done(r.message);
    } catch (e2) { setErr((e2 as Error).message); }
  }

  return (
    <>
      <div className="d-flex flex-wrap gap-3 align-items-end mb-3 no-print">
        <div><label className="form-label small mb-0">{tr("سنة الفحص")}</label><input type="number" className="form-control" style={{ width: 120 }} value={year} onChange={(e) => setYear(e.target.value)} /></div>
        {data && <ThresholdEditor key={data.minPercent} value={data.minPercent} onSaved={done} />}
        <button className="btn btn-outline-success" onClick={() => downloadXlsx(`/scholarships/results?examYear=${y}&format=xlsx`, `top-students-${y}.xlsx`).catch((e2) => setErr((e2 as Error).message))}>
          <i className="bi bi-file-earmark-excel ms-1"></i>Excel</button>
        <button className="btn btn-outline-secondary" onClick={() => window.print()}><i className="bi bi-printer ms-1"></i>{tr("طباعة")}</button>
      </div>
      <Alert kind="success">{msg}</Alert>
      <Alert kind="danger">{err || error}</Alert>
      {data && <UploadCard year={y} schools={data.schools} onDone={done} />}

      {loading && !data ? <Loading /> : data && (
        <>
          <ul className="nav nav-tabs mb-3 no-print">
            <li className="nav-item"><button className={`nav-link ${tab === "above" ? "active" : ""}`} onClick={() => setTab("above")}>
              {tr("الأوائل")} ({data.minPercent}% {tr("فما فوق")}) <span className="badge text-bg-success">{data.above.length}</span></button></li>
            <li className="nav-item"><button className={`nav-link ${tab === "schools" ? "active" : ""}`} onClick={() => setTab("schools")}>{tr("الأول بكل مدرسة")}</button></li>
          </ul>

          {tab === "above" ? (
            <div className="card border-0 shadow-sm rounded-4">
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead className="table-light"><tr><th>#</th><th>{tr("الطالب")}</th><th>{tr("المدرسة")}</th><th>{tr("الشعبة")}</th><th>{tr("المجموع")}</th><th>{tr("النسبة")}</th><th className="no-print"></th></tr></thead>
                  <tbody>
                    {data.above.map((m) => (
                      <tr key={m.studentId}>
                        <td className="fw-bold">{m.rank}</td>
                        <td><div className="fw-semibold">{m.name}</div><div className="small text-secondary">{m.studentNumber}</div></td>
                        <td>{m.schoolName}</td>
                        <td>{m.section}{m.track && ` (${m.track})`}</td>
                        <td>{m.total} <span className="small text-secondary">/ {m.max}</span></td>
                        <td className="fw-bold text-success">{m.percent}%</td>
                        <td className="no-print"><button className="btn btn-sm btn-outline-danger" onClick={() => remove(m.studentId)}>{tr("حذف")}</button></td>
                      </tr>
                    ))}
                    {data.above.length === 0 && <tr><td colSpan={7} className="text-center text-secondary py-4">{tr("لا يوجد طالب بهذه النسبة — ارفع العلامات أو خفّض الحد")}</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="row g-3">
              {data.schools.map((s) => (
                <div className="col-lg-6" key={s.schoolId}>
                  <div className="card border-0 shadow-sm rounded-4 h-100"><div className="card-body">
                    <div className="d-flex justify-content-between align-items-baseline mb-2">
                      <h2 className="h6 fw-bold mb-0"><i className="bi bi-award ms-1"></i>{s.schoolName}</h2>
                      <span className="small text-secondary">{tr("علامات مرفوعة")} {s.uploaded} / {s.bacStudents}</span>
                    </div>
                    {s.top ? (
                      <div className="d-flex justify-content-between align-items-end">
                        <div><div className="fs-5 fw-bold">{s.top.name}</div><div className="small text-secondary">{s.top.studentNumber} · {s.top.section}{s.top.track && ` (${s.top.track})`}</div></div>
                        <div className="text-end"><div className="fs-4 fw-bold text-success">{s.top.total}</div><div className="small text-secondary">{tr("من")} {s.top.max} · {s.top.percent}%</div></div>
                      </div>
                    ) : <p className="text-secondary mb-0">{tr("لم تُرفع العلامات بعد")}</p>}
                    <div className="small text-secondary mt-2">{tr("فوق الحد من هذه المدرسة:")} {s.aboveCount}</div>
                  </div></div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- ministry: counts only
function MinistryView() {
  const [year, setYear] = useState(String(thisYear));
  const y = Number(year);
  const { data, loading, error } = useApi<{ examYear: number; minPercent: number; directorates: DirSummary[] }>(
    Number.isInteger(y) && y >= 2000 && y <= 2100 ? `/scholarships/summary?examYear=${y}` : null);
  return (
    <>
      <div className="mb-3"><label className="form-label small mb-0">{tr("سنة الفحص")}</label><input type="number" className="form-control" style={{ width: 120 }} value={year} onChange={(e) => setYear(e.target.value)} /></div>
      <Alert kind="danger">{error}</Alert>
      {loading && !data ? <Loading /> : data && (
        <div className="card border-0 shadow-sm rounded-4">
          <div className="table-responsive">
            <table className="table align-middle mb-0">
              <thead className="table-light"><tr><th>{tr("المديرية")}</th><th>{tr("طلاب البكالوريا")}</th><th>{tr("علامات مرفوعة")}</th><th>{tr("الأوائل")} ({data.minPercent}%+)</th><th>{tr("أعلى نسبة")}</th></tr></thead>
              <tbody>
                {data.directorates.map((d) => (
                  <tr key={d.id}><td className="fw-semibold">{d.name}</td><td>{d.bac_students}</td><td>{d.uploaded}</td><td className="fw-bold text-success">{d.above}</td><td>{d.best_percent != null ? `${d.best_percent}%` : "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small text-secondary px-3 py-2 mb-0">{tr("أعداد مجمّعة فقط — أسماء الطلاب عند المديريات.")}</p>
        </div>
      )}
    </>
  );
}

function ScholarshipsPage() {
  const { user } = useAuth();
  const ministry = user?.role === "MINISTRY_ADMIN";
  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader title={tr("منح الأوائل")} subtitle={ministry ? tr("عدد الطلاب الأوائل في فحص البكالوريا لكل مديرية") : tr("علامات فحص البكالوريا العام لطلاب مدارسك، والطلاب الأوائل فوق الحد")} />
      {ministry ? <MinistryView /> : <DirectorateView />}
      <p className="small text-secondary mt-3 mb-0">{tr("الفحص العام تجريه وزارة التربية؛ المديرية ترفع علامات طلاب مدارسها. القائمة أداة مساعدة لقرار المنحة ولا تمنح شيئاً تلقائياً، وكل اطلاع عليها يُسجَّل بسجل التدقيق.")}</p>
    </div>
  );
}

export default ScholarshipsPage;
