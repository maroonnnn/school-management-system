import { useState, type FormEvent } from "react";
import { useApi } from "../hooks/useApi";
import { useAuth } from "../context/AuthContext";
import { API_BASE, ApiError, apiFetch, getToken } from "../services/api";
import { Alert, Loading, PageHeader } from "../components/ui";

// Scholarship candidates. The ministry imports the national baccalaureate results (by student number);
// the directorate sees the top students of every school that has a baccalaureate class. Decision support only.

interface TopStudent { rank: number; name: string; studentNumber: string | null; section: string; track: string | null; total: number; max: number; percent: number }
interface TopSchool { schoolId: number; schoolName: string; bacStudents: number; withResults: number; students: TopStudent[] }
interface Top { examYear: number; count: number; schools: TopSchool[] }
interface Summary { exam_year: number; results: number; max_score: string; last_import: string }

const thisYear = new Date().getFullYear();

async function downloadXlsx(path: string, fileName: string) {
  const r = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => null))?.message ?? "تعذّر تنزيل الملف");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

function MinistryImport() {
  const summary = useApi<Summary[]>("/scholarships/results/summary");
  const [year, setYear] = useState(String(thisYear));
  const [max, setMax] = useState("2400");
  const [text, setText] = useState("");
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg({ ok: "", err: "" });
    // one line per student: "student number, total" (comma, semicolon, tab or space)
    const rows = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const [studentNumber, total] = l.split(/[,;\t ]+/);
      return { studentNumber, totalScore: Number((total ?? "").replace(",", ".")) };
    });
    setBusy(true);
    try {
      const r = await apiFetch<{ message: string; data: { unknown: string[] } }>("/scholarships/results", {
        method: "POST", body: JSON.stringify({ examYear: Number(year), maxScore: Number(max), rows }),
      });
      setMsg({ ok: r.message + (r.data.unknown.length ? ` (${r.data.unknown.slice(0, 5).join("، ")}${r.data.unknown.length > 5 ? "…" : ""})` : ""), err: "" });
      setText("");
      summary.reload();
    } catch (err) {
      setMsg({ ok: "", err: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row g-3">
      <div className="col-lg-7">
        <form className="card border-0 shadow-sm rounded-4" onSubmit={submit}>
          <div className="card-body">
            <h2 className="h6 fw-bold">استيراد نتائج الفحص العام (البكالوريا)</h2>
            <p className="small text-secondary">سطر لكل طالب: رقم الطالب ثم المجموع، مفصولين بفاصلة. إعادة استيراد نفس الطالب لنفس السنة بتحدّث نتيجته.</p>
            <Alert kind="success">{msg.ok}</Alert>
            <Alert kind="danger">{msg.err}</Alert>
            <div className="row g-2 mb-2">
              <div className="col-6"><label className="form-label small mb-0">سنة الفحص</label><input type="number" className="form-control" value={year} onChange={(e) => setYear(e.target.value)} required /></div>
              <div className="col-6"><label className="form-label small mb-0">العلامة العظمى</label><input type="number" className="form-control" value={max} onChange={(e) => setMax(e.target.value)} required /></div>
            </div>
            <textarea className="form-control mb-2" rows={8} dir="ltr" placeholder={"S-1001, 2150\nS-1002, 1987.5"} value={text} onChange={(e) => setText(e.target.value)} required />
            <button className="btn btn-primary" disabled={busy}>{busy ? "جارٍ الاستيراد..." : "استيراد"}</button>
          </div>
        </form>
      </div>
      <div className="col-lg-5">
        <div className="card border-0 shadow-sm rounded-4">
          <div className="card-body">
            <h2 className="h6 fw-bold">النتائج المستوردة</h2>
            {summary.loading && !summary.data ? <Loading /> : (
              <table className="table table-sm mb-0">
                <thead><tr><th>السنة</th><th>عدد النتائج</th><th>العلامة العظمى</th></tr></thead>
                <tbody>
                  {summary.data?.map((s) => <tr key={s.exam_year}><td>{s.exam_year}</td><td>{s.results}</td><td>{Number(s.max_score)}</td></tr>)}
                  {summary.data?.length === 0 && <tr><td colSpan={3} className="text-secondary text-center">لم تُستورد نتائج بعد</td></tr>}
                </tbody>
              </table>
            )}
            <p className="small text-secondary mt-2 mb-0">الوزارة ترى أعداداً مجمّعة فقط؛ أسماء الأوائل تظهر للمديرية لمدارسها.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function DirectorateTop() {
  const [year, setYear] = useState(String(thisYear));
  const [count, setCount] = useState("");
  const [err, setErr] = useState("");
  const qs = `examYear=${year}${count ? `&count=${count}` : ""}`;
  const top = useApi<Top>(`/scholarships/top?${qs}`);

  return (
    <>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3 no-print">
        <div><label className="form-label small mb-0">سنة الفحص</label><input type="number" className="form-control" style={{ width: 120 }} value={year} onChange={(e) => setYear(e.target.value)} /></div>
        <div><label className="form-label small mb-0">عدد الأوائل بكل مدرسة</label>
          <input type="number" min={1} max={20} className="form-control" style={{ width: 150 }} placeholder={top.data ? String(top.data.count) : "الافتراضي"} value={count} onChange={(e) => setCount(e.target.value)} /></div>
        <button className="btn btn-outline-success" onClick={() => downloadXlsx(`/scholarships/top?${qs}&format=xlsx`, `الأوائل ${year}.xlsx`).catch((e) => setErr((e as Error).message))}>
          <i className="bi bi-file-earmark-excel ms-1"></i>Excel
        </button>
        <button className="btn btn-outline-secondary" onClick={() => window.print()}><i className="bi bi-printer ms-1"></i>طباعة</button>
      </div>
      <Alert kind="danger">{err || top.error}</Alert>
      {top.loading && !top.data ? <Loading /> : (
        <div className="row g-3">
          {top.data?.schools.map((s) => (
            <div className="col-lg-6" key={s.schoolId}>
              <div className="card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-baseline mb-2">
                    <h2 className="h6 fw-bold mb-0"><i className="bi bi-award ms-1"></i>{s.schoolName}</h2>
                    <span className="small text-secondary">{s.bacStudents} طالب بكالوريا · {s.withResults} نتيجة</span>
                  </div>
                  {s.students.length === 0 ? (
                    <p className="text-secondary mb-0">لا توجد نتائج مستوردة لهذه المدرسة لسنة {top.data?.examYear}.</p>
                  ) : (
                    <table className="table table-sm align-middle mb-0">
                      <thead className="table-light"><tr><th>#</th><th>الطالب</th><th>الشعبة</th><th>المجموع</th><th>النسبة</th></tr></thead>
                      <tbody>
                        {s.students.map((t) => (
                          <tr key={`${t.rank}-${t.studentNumber}`}>
                            <td className="fw-bold">{t.rank}</td>
                            <td>{t.name}<div className="small text-secondary">{t.studentNumber}</div></td>
                            <td>{t.section}{t.track ? ` (${t.track})` : ""}</td>
                            <td>{t.total}<span className="small text-secondary"> / {t.max}</span></td>
                            <td>{t.percent}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          ))}
          {top.data?.schools.length === 0 && <p className="text-secondary">لا توجد مدارس فيها صف بكالوريا ضمن مديريتك.</p>}
        </div>
      )}
      <p className="small text-secondary mt-3">الترتيب بمجموع الفحص العام الذي تصدره وزارة التربية، ويشمل المتعادلين بآخر مرتبة. القائمة أداة مساعدة لقرار المنحة ولا تمنح شيئاً تلقائياً، وكل اطلاع عليها يُسجَّل بسجل التدقيق.</p>
    </>
  );
}

export default function ScholarshipsPage() {
  const { user } = useAuth();
  const isMinistry = user?.role === "MINISTRY_ADMIN";
  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader title="منح الأوائل" subtitle={isMinistry ? "استيراد نتائج الفحص العام للبكالوريا" : "الطلاب الأوائل بصف البكالوريا في كل مدرسة — مرشّحو المنحة المالية"} />
      {isMinistry ? <MinistryImport /> : <DirectorateTop />}
    </div>
  );
}
