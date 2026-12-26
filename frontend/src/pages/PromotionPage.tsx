import { useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useApi } from "../hooks/useApi";
import { API_BASE, ApiError, apiFetch, getToken } from "../services/api";
import { Alert, Loading, PageHeader } from "../components/ui";

import { tr } from "../i18n";
// End-of-year results and promotion (migration 020). School: review → submit to the directorate → plan the next year → run.
// Directorate: rates of every school, approve or return. Ministry: aggregated numbers per directorate only.

type Outcome = "PROMOTED" | "REPEAT" | "TRANSFERRED" | "GRADUATED" | "PENDING";
interface SubjectResult { subject: string; term1: number | null; term2: number | null; year: number | null; passed: boolean | null }
interface Student {
  id: number | null; enrollmentId: number; studentNumber: string; name: string; gradeLevel: number; sectionName: string; track: string | null;
  yearAverage: number | null; failedSubjects: number; missingSubjects: number; details: SubjectResult[]; suggested: Outcome; outcome: Outcome;
  targetGrade: number | null; leavesSchool: boolean; reason: string; isException: boolean; newSectionName: string | null;
  override?: { outcome: string; reason: string } | null; bacc?: { result: string | null; supplementary: string | null };
}
interface Counts { total: number; PROMOTED: number; REPEAT: number; TRANSFERRED: number; GRADUATED: number; PENDING: number; leaving: number; exceptions: number }
interface Batch { id: number; status: string; submittedBy: string; submittedAt: string; reviewedBy: string | null; reviewedAt: string | null; reviewNote: string | null; executedBy: string | null; executedAt: string | null; toYearName: string | null }
interface SchoolData {
  school: { id: number; name: string; stage: number };
  year: { name: string; endDate: string; ended: boolean };
  batch: Batch | null; students: Student[]; counts: Counts; pendingSheets: { term1: number; term2: number };
  rules: { passMark: number; minAverage: number; maxFailedSubjects: number; maxRepeatsPerStage: number; sectionCapacity: number };
}
interface PlanRow { grade: number; track: string | null; sections: number; capacity: number; expected?: number }
interface NextSection { id: number; grade: number; className: string; name: string; capacity: number | null; track: string | null; students: { enrollmentId: number; name: string; number: string; isRepeat: boolean }[] }

export const OUTCOME: Record<Outcome, { label: string; cls: string }> = {
  PROMOTED: { label: tr("ناجح"), cls: "text-bg-success" },
  GRADUATED: { label: tr("أنهى الثانوية"), cls: "text-bg-primary" },
  TRANSFERRED: { label: tr("منقول"), cls: "text-bg-info" },
  REPEAT: { label: tr("راسب — يعيد"), cls: "text-bg-danger" },
  PENDING: { label: tr("لم تصدر"), cls: "text-bg-secondary" },
};
const BATCH_STATUS: Record<string, { label: string; cls: string }> = {
  SUBMITTED: { label: tr("بانتظار اعتماد المديرية"), cls: "text-bg-warning" },
  RETURNED: { label: tr("أعادتها المديرية"), cls: "text-bg-danger" },
  APPROVED: { label: tr("معتمدة — جاهزة للترفيع"), cls: "text-bg-success" },
  EXECUTED: { label: tr("تم الترفيع"), cls: "text-bg-primary" },
};
const TRACK: Record<string, string> = { GENERAL_SCIENTIFIC: tr("علمي"), GENERAL_LITERARY: tr("أدبي"), COMMERCIAL: tr("تجاري"), INDUSTRIAL: tr("صناعي") };
const BACC: Record<string, string> = { PASSED: tr("ناجح"), SUPPLEMENTARY: tr("دورة تكميلية"), FAILED: tr("راسب") };

async function downloadXlsx(path: string, fileName: string) {
  const r = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => null))?.message ?? tr("تعذّر تنزيل الملف"));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Kpi({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return (
    <div className="col-6 col-md-3 col-xl">
      <div className="card border-0 shadow-sm rounded-4 h-100"><div className="card-body py-2 text-center">
        <div className={`fs-4 fw-bold ${tone ?? ""}`}>{value}</div><div className="small text-secondary">{label}</div>
      </div></div>
    </div>
  );
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

// ---------------------------------------------------------------- one student row (exception / baccalaureate)
function StudentRow({ s, editable, onSaved }: { s: Student; editable: boolean; onSaved: (m: string, ok: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [outcome, setOutcome] = useState(s.override?.outcome ?? "");
  const [reason, setReason] = useState(s.override?.reason ?? "");
  const [bacc, setBacc] = useState(s.bacc?.result ?? "");
  const [supp, setSupp] = useState(s.bacc?.supplementary ?? "");
  const g12 = s.gradeLevel === 12;

  async function save(body: Record<string, unknown>) {
    try {
      const r = await apiFetch<{ message: string }>(`/promotion/inputs/${s.enrollmentId}`, { method: "PUT", body: JSON.stringify(body) });
      setEdit(false);
      onSaved(r.message, true);
    } catch (e) { onSaved((e as Error).message, false); }
  }
  const target = s.outcome === "GRADUATED" ? "—" : s.leavesSchool ? tr("الصف {{v0}} (مدرسة الحلقة التالية)", { v0: s.targetGrade }) : s.targetGrade ? tr("الصف {{v0}}{{v1}}", { v0: s.targetGrade, v1: s.newSectionName ? ` / ${s.newSectionName}` : "" }) : "—";

  return (
    <>
      <tr>
        <td style={{ minWidth: 170 }}><button className="btn btn-link btn-sm p-0 text-decoration-none text-start" onClick={() => setOpen(!open)} aria-expanded={open}>
          <i className={`bi ${open ? "bi-chevron-down" : "bi-chevron-left"} ms-1`}></i>{s.name}</button>
          <div className="small text-secondary">{s.studentNumber}</div></td>
        <td className="text-nowrap">{s.gradeLevel} / {s.sectionName}{s.track ? <span className="small text-secondary"> ({TRACK[s.track] ?? s.track})</span> : null}</td>
        <td>{g12 ? <span className="small">{s.bacc?.result ? BACC[s.bacc.result] : "—"}{s.bacc?.supplementary ? ` ← ${BACC[s.bacc.supplementary]}` : ""}</span> : (s.yearAverage ?? "—")}</td>
        <td>{g12 ? "—" : s.failedSubjects || ""}</td>
        <td className="text-nowrap"><span className={`badge ${OUTCOME[s.outcome].cls}`}>{OUTCOME[s.outcome].label}</span>
          {s.isException && <span className="badge text-bg-warning ms-1">{tr("استثناء")}</span>}</td>
        <td className="small text-nowrap">{target}</td>
        <td className="small" style={{ minWidth: 220 }}>{s.reason}</td>
        <td className="no-print">{editable && <button className="btn btn-sm btn-outline-primary" onClick={() => setEdit(!edit)}>{g12 ? tr("النتيجة") : tr("استثناء")}</button>}</td>
      </tr>
      {edit && (
        <tr className="table-light no-print"><td colSpan={8}>
          {g12 ? (
            <div className="d-flex flex-wrap gap-2 align-items-end">
              <div><label className="form-label small mb-0">{tr("نتيجة الشهادة الثانوية")}</label>
                <select className="form-select form-select-sm" value={bacc} onChange={(e) => setBacc(e.target.value)}>
                  <option value="">—</option>{Object.entries(BACC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              {bacc === "SUPPLEMENTARY" && <div><label className="form-label small mb-0">{tr("نتيجة الدورة التكميلية")}</label>
                <select className="form-select form-select-sm" value={supp} onChange={(e) => setSupp(e.target.value)}>
                  <option value="">{tr("لم تصدر بعد")}</option><option value="PASSED">{tr("ناجح")}</option><option value="FAILED">{tr("راسب")}</option></select></div>}
              <button className="btn btn-sm btn-primary" disabled={!bacc} onClick={() => save({ bacc: { result: bacc, supplementary: bacc === "SUPPLEMENTARY" ? supp || null : null } })}>{tr("حفظ")}</button>
            </div>
          ) : (
            <div className="d-flex flex-wrap gap-2 align-items-end">
              <div><label className="form-label small mb-0">{tr("النتيجة المعتمدة")}</label>
                <select className="form-select form-select-sm" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                  <option value="">{tr("حسب الشروط (المقترح:")} {OUTCOME[s.suggested].label})</option>
                  <option value="PROMOTED">{tr("ناجح ويرفَّع")}</option><option value="TRANSFERRED">{tr("منقول إلى الصف التالي")}</option>
                  <option value="REPEAT">{tr("يعيد الصف")}</option><option value="PENDING">{tr("معلّق (مثلاً غياب بعذر)")}</option></select></div>
              {outcome && <div className="flex-grow-1"><label className="form-label small mb-0">{tr("سبب الاستثناء (إلزامي)")}</label>
                <input className="form-control form-control-sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("مثلاً: غياب بعذر طبي عن الامتحان")} /></div>}
              <button className="btn btn-sm btn-primary" disabled={!!outcome && reason.trim().length < 3}
                onClick={() => save({ override: outcome ? { outcome, reason } : null })}>{tr("حفظ")}</button>
            </div>
          )}
        </td></tr>
      )}
      {open && (
        <tr className="table-light"><td colSpan={8}>
          {s.details.length ? (
            <table className="table table-sm mb-0 small w-auto">
              <thead><tr><th>{tr("المادة")}</th><th>{tr("الفصل الأول")}</th><th>{tr("الفصل الثاني")}</th><th>{tr("المحصّلة السنوية")}</th></tr></thead>
              <tbody>{s.details.map((d) => (
                <tr key={d.subject} className={d.passed === false ? "table-danger" : ""}>
                  <td>{d.subject}</td><td>{d.term1 ?? <span className="text-secondary">{tr("لم تُرفع")}</span>}</td>
                  <td>{d.term2 ?? <span className="text-secondary">{tr("لم تُرفع")}</span>}</td><td className="fw-bold">{d.year ?? "—"}</td></tr>))}</tbody>
            </table>
          ) : <span className="small text-secondary">{s.gradeLevel === 12 ? tr("نتيجة صف البكالوريا من الشهادة الثانوية الرسمية.") : tr("لا توجد محصّلات.")}</span>}
        </td></tr>
      )}
    </>
  );
}

// ---------------------------------------------------------------- next year: plan, run, sections
function NextYear({ canEdit, schoolId, onDone }: { canEdit: boolean; schoolId?: number; onDone: (m: string, ok: boolean) => void }) {
  const q = schoolId ? `?schoolId=${schoolId}` : "";
  const nx = useApi<{ status: string | null; plan: PlanRow[] | null; toYear?: string; sections: NextSection[] }>(`/promotion/next-year${q}`);
  const [plan, setPlan] = useState<PlanRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = plan ?? nx.data?.plan ?? [];
  if (!nx.data || (nx.data.status !== "APPROVED" && nx.data.status !== "EXECUTED")) return null;

  async function run() {
    if (!confirm(tr("سيتم إنشاء شعب السنة القادمة وتسجيل الطلاب فيها. متابعة؟"))) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ message: string }>("/promotion/execute", { method: "POST", body: JSON.stringify({ plan: rows }) });
      onDone(r.message, true);
      nx.reload();
    } catch (e) { onDone((e as Error).message, false); } finally { setBusy(false); }
  }
  async function move(enrollmentId: number, sectionId: number) {
    try {
      const r = await apiFetch<{ message: string }>(`/promotion/next-year/enrollments/${enrollmentId}`, { method: "PUT", body: JSON.stringify({ sectionId }) });
      onDone(r.message, true);
      nx.reload();
    } catch (e) { onDone((e as Error).message, false); }
  }
  const set = (i: number, k: "sections" | "capacity", v: number) => setPlan(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  if (nx.data.status === "APPROVED") {
    return (
      <div className="card border-0 shadow-sm rounded-4 mt-4"><div className="card-body">
        <h2 className="h6 fw-bold"><i className="bi bi-calendar-plus ms-1"></i>{tr("تجهيز شعب السنة القادمة وتنفيذ الترفيع")}</h2>
        <p className="small text-secondary">{tr("عدد الشعب المقترح محسوب من الطلاب المتوقعين بكل صف (الناجحون من الصف الأدنى + المعيدون) بطاقة")} {rows[0]?.capacity ?? 25} {tr("طالباً للشعبة. يتوزّع الطلاب تلقائياً بشكل متوازن (حسب المعدل) ويمكن نقلهم يدوياً بعد التنفيذ.")}</p>
        <table className="table table-sm align-middle w-auto">
          <thead><tr><th>{tr("الصف")}</th><th>{tr("الفرع")}</th><th>{tr("الطلاب المتوقعون")}</th><th>{tr("عدد الشعب")}</th><th>{tr("طاقة الشعبة")}</th><th>{tr("المقاعد")}</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={`${r.grade}-${r.track}`} className={r.sections * r.capacity < (r.expected ?? 0) ? "table-danger" : ""}>
              <td>{r.grade}</td><td>{r.track ? TRACK[r.track] ?? r.track : "—"}</td><td>{r.expected ?? 0}</td>
              <td><input type="number" min={0} max={10} className="form-control form-control-sm" style={{ width: 80 }} value={r.sections} disabled={!canEdit} onChange={(e) => set(i, "sections", Number(e.target.value))} /></td>
              <td><input type="number" min={1} max={60} className="form-control form-control-sm" style={{ width: 80 }} value={r.capacity} disabled={!canEdit} onChange={(e) => set(i, "capacity", Number(e.target.value))} /></td>
              <td>{r.sections * r.capacity}</td></tr>))}</tbody>
        </table>
        {canEdit && <button className="btn btn-success" disabled={busy} onClick={run}><i className="bi bi-arrow-up-circle ms-1"></i>{busy ? tr("جارٍ التنفيذ...") : tr("تنفيذ الترفيع")}</button>}
      </div></div>
    );
  }
  const grades = [...new Set(nx.data.sections.map((s) => s.grade))];
  return (
    <div className="mt-4">
      <h2 className="h6 fw-bold"><i className="bi bi-grid-3x3-gap ms-1"></i>{tr("شعب السنة")} <bdi dir="ltr">{nx.data.toYear}</bdi></h2>
      <p className="small text-secondary">{tr("تسجيلات السنة القادمة تبدأ مع بداية العام الدراسي.")} {canEdit && tr("لنقل طالب اختر الشعبة الجديدة من القائمة بجانب اسمه.")}</p>
      {grades.map((g) => {
        const secs = nx.data!.sections.filter((s) => s.grade === g);
        return (
          <div key={g} className="row g-3 mb-2">
            {secs.map((s) => (
              <div key={s.id} className="col-md-6 col-xl-4"><div className="card border-0 shadow-sm rounded-4 h-100"><div className="card-body">
                <div className="d-flex justify-content-between"><b>{s.className} — {s.name}{s.track ? ` (${TRACK[s.track] ?? s.track})` : ""}</b>
                  <span className="small text-secondary">{s.students.length} / {s.capacity ?? "∞"}</span></div>
                <ul className="list-unstyled small mb-0 mt-2" style={{ maxHeight: 220, overflowY: "auto" }}>
                  {s.students.map((st) => (
                    <li key={st.enrollmentId} className="d-flex justify-content-between align-items-center border-bottom py-1">
                      <span>{st.name}{st.isRepeat && <span className="badge text-bg-light border ms-1">{tr("معيد")}</span>}</span>
                      {canEdit && secs.length > 1 && (
                        <select className="form-select form-select-sm w-auto no-print" value={s.id} aria-label={tr("نقل {{v0}}", { v0: st.name })}
                          onChange={(e) => move(st.enrollmentId, Number(e.target.value))}>
                          {secs.filter((o) => o.track === s.track).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                        </select>)}
                    </li>))}
                  {!s.students.length && <li className="text-secondary">{tr("لا طلاب بعد (المستجدون يُسجَّلون من صفحة الطلاب).")}</li>}
                </ul>
              </div></div></div>))}
          </div>);
      })}
    </div>
  );
}

// ---------------------------------------------------------------- school file (principal, deputy, directorate)
function SchoolFile({ schoolId, canEdit, reviewer }: { schoolId?: number; canEdit: boolean; reviewer?: boolean }) {
  const q = schoolId ? `?schoolId=${schoolId}` : "";
  const d = useApi<SchoolData>(`/promotion/school${q}`);
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const [grade, setGrade] = useState("");
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const say = (m: string, ok: boolean) => { setMsg(ok ? { ok: m, err: "" } : { ok: "", err: m }); if (ok) d.reload(); };

  const list = useMemo(() => (d.data?.students ?? []).filter((s) =>
    (!grade || String(s.gradeLevel) === grade) && (!filter || (filter === "EXC" ? s.isException : filter === "LEAVE" ? s.leavesSchool : s.outcome === filter))
    && (!search || s.name.includes(search) || s.studentNumber?.includes(search))), [d.data, grade, filter, search]);

  if (d.loading && !d.data) return <Loading />;
  if (!d.data) return <Alert kind="danger">{d.error}</Alert>;
  const { batch, counts, year, rules, pendingSheets } = d.data;
  const unlocked = !batch || batch.status === "RETURNED";
  const editableRow = (s: Student) => canEdit && (unlocked || (s.outcome === "PENDING" && (batch?.status === "APPROVED" || batch?.status === "EXECUTED")));
  const grades = [...new Set(d.data.students.map((s) => s.gradeLevel))];
  const passed = counts.PROMOTED + counts.GRADUATED;

  async function submit() {
    if (!confirm(tr("إرسال نتائج {{v0}} طالباً إلى المديرية؟ بعد الإرسال لا يمكن التعديل إلا إذا أعادتها المديرية.", { v0: counts.total }))) return;
    try { const r = await apiFetch<{ message: string }>("/promotion/submit", { method: "POST" }); say(r.message, true); } catch (e) { say((e as Error).message, false); }
  }
  async function review(action: "approve" | "return") {
    try {
      const r = await apiFetch<{ message: string }>(`/promotion/batches/${batch!.id}/review`, { method: "POST", body: JSON.stringify({ action, note }) });
      say(r.message, true);
    } catch (e) { say((e as Error).message, false); }
  }

  return (
    <div>
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err}</Alert>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <span className="fw-bold">{d.data.school.name} {tr("· السنة")} <bdi dir="ltr">{year.name}</bdi></span>
        {batch ? <span className={`badge ${BATCH_STATUS[batch.status]?.cls}`}>{BATCH_STATUS[batch.status]?.label}</span> : <span className="badge text-bg-light border">{tr("لم تُرسل بعد")}</span>}
        {batch && <button className="btn btn-sm btn-outline-success ms-auto no-print" onClick={() => downloadXlsx(`/promotion/export${q}`, tr("الترفيع {{v0}}.xlsx", { v0: d.data!.school.name })).catch((e) => say((e as Error).message, false))}>
          <i className="bi bi-file-earmark-excel ms-1"></i>{tr("القوائم وسجل الترفيع (Excel)")}</button>}
      </div>

      {!year.ended && unlocked && <Alert kind="info">{tr("السنة الدراسية تنتهي في")} <bdi dir="ltr">{year.endDate}</bdi>{tr(". النتائج المعروضة محسوبة من المحصّلات المرفوعة حتى الآن.")}</Alert>}
      {unlocked && (pendingSheets.term1 + pendingSheets.term2 > 0) && <Alert kind="warning">{tr("كشوف محصّلات لم تُرفع بعد — الفصل الأول:")} {pendingSheets.term1}{tr("، الفصل الثاني:")} {pendingSheets.term2}{tr(". طلابها يظهرون «لم تصدر».")}</Alert>}
      {batch?.status === "RETURNED" && <Alert kind="warning">{tr("أعادت المديرية النتائج (")}{batch.reviewedBy}{tr("،")} {batch.reviewedAt}): {batch.reviewNote}</Alert>}
      {batch?.status === "SUBMITTED" && !reviewer && <Alert kind="info">{tr("أُرسلت النتائج في")} {batch.submittedAt} {tr("وهي بانتظار اعتماد المديرية.")}</Alert>}
      {batch?.status === "EXECUTED" && <Alert kind="success">{tr("نُفّذ الترفيع إلى السنة")} <bdi dir="ltr">{batch.toYearName}</bdi> ({batch.executedBy}{tr("،")} {batch.executedAt}).</Alert>}

      <div className="row g-2 mb-3">
        <Kpi label={tr("الطلاب")} value={counts.total} />
        <Kpi label={tr("ناجح ({{v0}}%)", { v0: pct(passed, counts.total) })} value={passed} tone="text-success" />
        <Kpi label={tr("راسب")} value={counts.REPEAT} tone="text-danger" />
        <Kpi label={tr("منقول")} value={counts.TRANSFERRED} tone="text-info" />
        <Kpi label={tr("لم تصدر")} value={counts.PENDING} tone="text-secondary" />
        <Kpi label={tr("ينتقلون لمدرسة أخرى")} value={counts.leaving} />
        <Kpi label={tr("استثناءات")} value={counts.exceptions} tone="text-warning" />
      </div>

      <div className="small text-secondary mb-2">{tr("الشروط الحالية: علامة نجاح المادة")} {rules.passMark}{tr("، المعدل الأدنى")} {rules.minAverage}{tr("، حتى")} {rules.maxFailedSubjects} {tr("مواد راسبة، والطالب الذي أعاد")} {rules.maxRepeatsPerStage} {tr("مرة في الحلقة يُنقل بدل الإعادة. صف البكالوريا حسب الشهادة الثانوية (مع الدورة التكميلية). تُعدّل الشروط من صفحة الإعدادات.")}</div>

      <div className="d-flex flex-wrap gap-2 mb-2 no-print">
        <select className="form-select form-select-sm w-auto" value={grade} onChange={(e) => setGrade(e.target.value)} aria-label={tr("الصف")}>
          <option value="">{tr("كل الصفوف")}</option>{grades.map((g) => <option key={g} value={g}>{tr("الصف")} {g}</option>)}</select>
        <select className="form-select form-select-sm w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={tr("النتيجة")}>
          <option value="">{tr("كل النتائج")}</option>{Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          <option value="EXC">{tr("الاستثناءات")}</option><option value="LEAVE">{tr("ينتقلون لمدرسة أخرى")}</option></select>
        <input className="form-control form-control-sm w-auto" placeholder={tr("بحث بالاسم أو الرقم")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="small text-secondary align-self-center">{list.length} {tr("طالباً")}</span>
      </div>

      <div className="table-responsive bg-white rounded-4 shadow-sm">
        <table className="table table-sm table-hover align-middle mb-0">
          <thead className="table-light"><tr><th>{tr("الطالب")}</th><th>{tr("الصف/الشعبة")}</th><th>{tr("المعدل")}</th><th>{tr("راسب")}</th><th>{tr("النتيجة")}</th><th>{tr("إلى")}</th><th>{tr("السبب")}</th><th className="no-print"></th></tr></thead>
          <tbody>{list.map((s) => <StudentRow key={s.enrollmentId} s={s} editable={!!editableRow(s)} onSaved={say} />)}</tbody>
        </table>
      </div>

      {canEdit && unlocked && (
        <div className="d-flex gap-2 align-items-center mt-3">
          <button className="btn btn-primary" onClick={submit}><i className="bi bi-send ms-1"></i>{batch?.status === "RETURNED" ? tr("إعادة الإرسال للمديرية") : tr("اعتماد النتائج وإرسالها للمديرية")}</button>
          <span className="small text-secondary">{tr("الطلاب «لم تصدر» يُستثنون مؤقتاً من الترفيع ويُستكملون لاحقاً.")}</span>
        </div>
      )}
      {reviewer && batch?.status === "SUBMITTED" && (
        <div className="card border-0 shadow-sm rounded-4 mt-3"><div className="card-body d-flex flex-wrap gap-2 align-items-end">
          <div className="flex-grow-1"><label className="form-label small mb-0">{tr("ملاحظة (إلزامية عند الإعادة)")}</label>
            <input className="form-control" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("مثلاً: راجعوا استثناءات الصف الثامن")} /></div>
          <button className="btn btn-success" onClick={() => review("approve")}><i className="bi bi-check2-circle ms-1"></i>{tr("اعتماد")}</button>
          <button className="btn btn-outline-danger" disabled={note.trim().length < 3} onClick={() => review("return")}><i className="bi bi-arrow-return-right ms-1"></i>{tr("إعادة للمدرسة")}</button>
        </div></div>
      )}
      {batch && (batch.status === "APPROVED" || batch.status === "EXECUTED") && <NextYear canEdit={canEdit} schoolId={schoolId} onDone={say} />}
    </div>
  );
}

// ---------------------------------------------------------------- directorate and ministry
interface DirSchool { id: string; name: string; stage: number; batch_id: string | null; status: string | null; submitted_at: string | null; total: number; passed: number; repeat: number; transferred: number; pending: number; exceptions: number }

function DirectorateView() {
  const d = useApi<{ year: { name: string }; schools: DirSchool[] }>("/promotion/directorate");
  const [school, setSchool] = useState<number | null>(null);
  if (school) {
    return (
      <div>
        <button className="btn btn-sm btn-outline-secondary mb-3" onClick={() => { setSchool(null); d.reload(); }}><i className="bi bi-arrow-right back-icon ms-1"></i>{tr("كل المدارس")}</button>
        <SchoolFile schoolId={school} canEdit={false} reviewer />
      </div>
    );
  }
  if (d.loading && !d.data) return <Loading />;
  return (
    <div>
      <Alert kind="danger">{d.error}</Alert>
      <p className="small text-secondary">{tr("نسب النجاح والرسوب لكل مدرسة في السنة")} <bdi dir="ltr">{d.data?.year.name}</bdi>{tr(". افتح المدرسة لمراجعة قائمة طلابها واعتماد النتائج أو إعادتها.")}</p>
      <div className="table-responsive bg-white rounded-4 shadow-sm">
        <table className="table table-hover align-middle mb-0">
          <thead className="table-light"><tr><th>{tr("المدرسة")}</th><th>{tr("الحالة")}</th><th>{tr("الطلاب")}</th><th>{tr("ناجح")}</th><th>{tr("راسب")}</th><th>{tr("منقول")}</th><th>{tr("لم تصدر")}</th><th>{tr("استثناءات")}</th><th></th></tr></thead>
          <tbody>{d.data?.schools.map((s) => (
            <tr key={s.id}>
              <td className="fw-bold">{s.name}</td>
              <td>{s.status ? <span className={`badge ${BATCH_STATUS[s.status]?.cls}`}>{BATCH_STATUS[s.status]?.label}</span> : <span className="text-secondary small">{tr("لم تُرسل")}</span>}
                {s.submitted_at && <div className="small text-secondary">{s.submitted_at}</div>}</td>
              <td>{s.total || "—"}</td>
              <td>{s.total ? <><b className="text-success">{pct(s.passed, s.total)}%</b> <span className="small text-secondary">({s.passed})</span></> : "—"}</td>
              <td>{s.total ? `${pct(s.repeat, s.total)}%` : "—"}</td><td>{s.transferred || "—"}</td><td>{s.pending || "—"}</td><td>{s.exceptions || "—"}</td>
              <td><button className="btn btn-sm btn-outline-primary" onClick={() => setSchool(Number(s.id))}>{s.status === "SUBMITTED" ? tr("مراجعة واعتماد") : tr("عرض")}</button></td>
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

interface DirSummary { id: string; name: string; schools: number; submitted: number; approved: number; executed: number; total: number; passed: number; repeat: number; transferred: number; pending: number; graduated: number }

function MinistryView() {
  const d = useApi<{ year: { name: string }; directorates: DirSummary[] }>("/promotion/summary");
  if (d.loading && !d.data) return <Loading />;
  return (
    <div>
      <Alert kind="danger">{d.error}</Alert>
      <p className="small text-secondary">{tr("أرقام مجمّعة للسنة")} <bdi dir="ltr">{d.data?.year.name}</bdi> {tr("من نتائج المدارس التي اعتمدتها المديريات — بدون أسماء طلاب.")}</p>
      <div className="row g-3">{d.data?.directorates.map((x) => (
        <div key={x.id} className="col-lg-6"><div className="card border-0 shadow-sm rounded-4 h-100"><div className="card-body">
          <h2 className="h6 fw-bold">{x.name}</h2>
          <div className="small text-secondary mb-2">{x.schools} {tr("مدرسة · أرسلت")} {x.submitted} {tr("· اعتمدت المديرية")} {x.approved} {tr("· نُفّذ الترفيع في")} {x.executed}</div>
          {x.total ? (<>
            <div className="progress mb-2" style={{ height: 22 }} role="img" aria-label={tr("توزيع النتائج")}>
              <div className="progress-bar bg-success" style={{ width: `${pct(x.passed, x.total)}%` }}>{pct(x.passed, x.total)}%</div>
              <div className="progress-bar bg-info" style={{ width: `${pct(x.transferred, x.total)}%` }}></div>
              <div className="progress-bar bg-danger" style={{ width: `${pct(x.repeat, x.total)}%` }}>{pct(x.repeat, x.total)}%</div>
              <div className="progress-bar bg-secondary" style={{ width: `${pct(x.pending, x.total)}%` }}></div>
            </div>
            <div className="small">{tr("طلاب:")} {x.total} {tr("· ناجح")} {x.passed} {tr("(منهم أنهى الثانوية")} {x.graduated}{tr(") · منقول")} {x.transferred} {tr("· راسب")} {x.repeat} {tr("· لم تصدر")} {x.pending}</div>
          </>) : <div className="small text-secondary">{tr("لا توجد نتائج معتمدة بعد.")}</div>}
        </div></div></div>))}</div>
    </div>
  );
}

export default function PromotionPage() {
  const { user } = useAuth();
  const role = user?.role;
  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader title={tr("الترفيع ونتائج نهاية العام")} subtitle={role === "MINISTRY_ADMIN" ? tr("نسب النجاح والرسوب لكل مديرية") : role === "DIRECTORATE_ADMIN" ? tr("اعتماد نتائج المدارس قبل الترفيع") : tr("نتيجة كل طالب، الإرسال للمديرية، وتوزيع الطلاب على شعب السنة القادمة")} />
      {role === "MINISTRY_ADMIN" ? <MinistryView /> : role === "DIRECTORATE_ADMIN" ? <DirectorateView /> : <SchoolFile canEdit={role === "SCHOOL_PRINCIPAL"} />}
    </div>
  );
}
