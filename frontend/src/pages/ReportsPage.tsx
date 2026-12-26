import { useState, type ReactNode } from "react";
import { useApi } from "../hooks/useApi";
import { API_BASE, ApiError, apiFetch, getToken } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { Alert, Loading, PageHeader, SchoolPicker } from "../components/ui";
import { Stat } from "../components/schedule";
import { CORRECTED_STATUS, CORRECTION_STATE, DAY_STATUS, LEAVE_LABELS, LESSON_STATUS, POSITION_LABELS, REQUEST_STATUS, REQUEST_TYPE, STAGE_LABELS } from "../config/labels";
import type { Role } from "../types/auth";

import { locale, tr } from "../i18n";
// FR-RPT-01..09: teacher, school, requests and central reports. Excel from the server; PDF = browser print (Arabic RTL, Cairo font).

type Tab = "teacher" | "school" | "requests" | "central";
// directorate accounts: the department heads see only their own tabs (planning: central; administrative affairs: teacher + school)
const HEAD_TABS: Record<string, Tab[]> = { PLANNING: ["central"], ADMIN_AFFAIRS: ["teacher", "school"] };
const TABS: { id: Tab; label: string; icon: string; roles: Role[] }[] = [
  { id: "teacher", label: tr("تقرير المعلم"), icon: "bi-person-badge", roles: ["TEACHER", "SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY", "DIRECTORATE_ADMIN"] },
  { id: "school", label: tr("تقرير المدرسة"), icon: "bi-building", roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY", "DIRECTORATE_ADMIN"] },
  { id: "requests", label: tr("تقرير الطلبات"), icon: "bi-inbox", roles: ["DIRECTORATE_ADMIN"] },
  { id: "central", label: tr("التقرير المركزي"), icon: "bi-globe2", roles: ["DIRECTORATE_ADMIN", "MINISTRY_ADMIN"] },
];

const pct = (x: number | null | undefined) => (x == null ? "—" : `${x}%`);
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };
const monthStart = () => new Date().toISOString().slice(0, 8) + "01";
const today = () => new Date().toISOString().slice(0, 10);

async function downloadXlsx(path: string, fileName: string) {
  const r = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => null))?.message ?? tr("تعذّر تنزيل الملف"));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

function ExportButtons({ path, fileName, onError }: { path: string; fileName: string; onError: (m: string) => void }) {
  return (
    <div className="d-flex gap-2 no-print">
      <button className="btn btn-outline-success" onClick={() => downloadXlsx(path, fileName).catch((e) => onError((e as Error).message))}>
        <i className="bi bi-file-earmark-excel ms-1"></i>Excel
      </button>
      <button className="btn btn-outline-secondary" onClick={() => window.print()}><i className="bi bi-printer ms-1"></i>{tr("طباعة / PDF")}</button>
    </div>
  );
}

/** Official header shown only on paper. */
function PrintHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="print-only print-header">
      <img src="/brand/eagle.png" alt="" style={{ objectFit: "contain" }} />
      <div>
        <div className="fw-bold">{tr("الجمهورية العربية السورية — وزارة التربية والتعليم")}</div>
        <div className="fs-5 fw-bold">{title}</div>
        <div className="small">{sub} {tr("· تاريخ الطباعة:")} {new Date().toLocaleString(locale)}</div>
      </div>
    </div>
  );
}

function Signatures({ names }: { names: string[] }) {
  return (
    <div className="print-only print-signatures">
      {names.map((n) => <div key={n}><div>{n}</div><div className="sig-line"></div></div>)}
    </div>
  );
}

function Card({ title, children, extra }: { title?: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="card border-0 shadow-sm rounded-4 mb-3">
      <div className="card-body">
        {(title || extra) && <div className="d-flex justify-content-between align-items-center mb-2">{title && <h2 className="h6 fw-bold mb-0">{title}</h2>}{extra}</div>}
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- teacher

interface TeacherOption { assignment_id: number; full_name: string; employee_number: string; school_name: string }
interface DayCounts { dutyDays: number; present: number; late: number; earlyLeave: number; incomplete: number; possibleAbsence: number; absent: number; excused: number; outage: number; corrected: number; lateMinutes: number; earlyMinutes: number; attendanceRate: number | null }
interface Quota { employmentType: string; requiredWeekly: number; required: number; scheduled: number; executed: number; compensated: number; notExecuted: number; excused: number; remaining: number; completion: number | null; teachingMinutes: number; presenceMinutes: number }
interface TeacherReport {
  teacher: { assignmentId: number; employeeNumber: string; name: string; schoolId: number; schoolName: string };
  period: { from: string; to: string; complete: boolean };
  workingDays: number;
  days: { date: string; status: string; correctedStatus: string | null; firstIn: string | null; lastOut: string | null; expectedStart: string | null; expectedEnd: string | null; reasons: string[]; pendingCorrection: boolean }[];
  dayCounts: DayCounts;
  lessons: { lesson_date: string; period_number: number; subject_name: string; class_name: string; section_name: string; status: string }[];
  quota: Quota | null;
  contractEstimate: { rate: number; amount: number } | null;
  leaves: { leave_type: string; start_date: string; end_date: string; notes: string | null }[];
  corrections: { work_date: string; corrected_status: string; reason: string; status: string; proposed_by_name: string; decided_by_name: string | null }[];
  pending: { pendingCorrections: number; incompleteDays: number; possibleAbsences: number };
  approval: { approved_by_name: string; approved_at: string; notes: string | null } | null;
}

function TeacherTab({ initial, onError }: { initial: number | null; onError: (m: string) => void }) {
  const { user } = useAuth();
  const isTeacher = user?.role === "TEACHER";
  const [schoolId, setSchoolId] = useState<number | null>(user?.schoolId ?? null);
  const [ea, setEa] = useState<number | null>(initial);
  const [month, setMonth] = useState(prevMonth());
  const [ack, setAck] = useState(false);
  const [notes, setNotes] = useState("");
  const [ok, setOk] = useState("");
  const teachers = useApi<TeacherOption[]>(isTeacher ? "/reports/teachers" : schoolId ? `/reports/teachers?schoolId=${schoolId}` : null);
  const selected = ea ?? (isTeacher ? teachers.data?.[0]?.assignment_id ?? null : null);
  const report = useApi<TeacherReport>(selected ? `/reports/teacher?assignmentId=${selected}&month=${month}` : null);
  const r = report.data;

  async function approve() {
    onError(""); setOk("");
    try {
      const res = await apiFetch<{ message: string }>("/reports/teacher/approve", { method: "POST", body: JSON.stringify({ assignmentId: selected, month, notes, acknowledgeAbsences: ack }) });
      setOk(res.message);
      report.reload();
    } catch (e) { onError((e as Error).message); }
  }

  const dc = r?.dayCounts;
  const q = r?.quota;
  return (
    <>
      <div className="d-flex flex-wrap gap-2 mb-3 no-print">
        {!isTeacher && <SchoolPicker value={schoolId} onChange={(id) => { setSchoolId(id); setEa(null); }} />}
        {(!isTeacher || (teachers.data?.length ?? 0) > 1) && (
          <select className="form-select" style={{ maxWidth: 300 }} value={selected ?? ""} onChange={(e) => setEa(Number(e.target.value) || null)} aria-label={tr("المعلم")}>
            <option value="">{tr("اختر المعلم...")}</option>
            {teachers.data?.map((t) => <option key={t.assignment_id} value={t.assignment_id}>{isTeacher ? t.school_name : `${t.full_name} (${t.employee_number})`}</option>)}
          </select>
        )}
        <input type="month" className="form-control" style={{ maxWidth: 170 }} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={tr("الشهر")} />
      </div>
      <Alert kind="success">{ok}</Alert>
      <Alert kind="danger">{report.error}</Alert>
      {!selected ? <p className="text-secondary">{tr("اختر معلماً لعرض تقريره.")}</p> : !r ? <Loading /> : (
        <div className="report-print-area">
          <PrintHeader title={tr("التقرير الشهري للمعلم — {{v0}}", { v0: month })} sub={`${r.teacher.name} · ${r.teacher.employeeNumber} · ${r.teacher.schoolName}`} />
          <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
            <div>
              <h2 className="h5 fw-bold mb-1">{r.teacher.name} <span className="text-secondary fs-6">({r.teacher.employeeNumber})</span></h2>
              <div className="small text-secondary">{r.teacher.schoolName} {tr("· الفترة")} {r.period.from} → {r.period.to}{!r.period.complete && tr(" (الشهر لم ينتهِ — حتى اليوم)")} · {r.workingDays} {tr("يوم عمل")}</div>
              {r.approval
                ? <span className="badge text-bg-success mt-1">{tr("معتمد —")} {r.approval.approved_by_name} · {r.approval.approved_at}</span>
                : <span className="badge text-bg-secondary mt-1">{tr("غير معتمد")}</span>}
            </div>
            <ExportButtons path={`/reports/teacher?assignmentId=${selected}&month=${month}&format=xlsx`} fileName={tr("تقرير {{v0}} {{v1}}.xlsx", { v0: r.teacher.name, v1: month })} onError={onError} />
          </div>

          <div className="row g-2 mb-3">
            <Stat label={tr("نسبة الحضور")} value={pct(dc!.attendanceRate)} hint={tr("{{v0}} يوم دوام", { v0: dc!.dutyDays })} tone="success" />
            <Stat label={tr("تأخر")} value={dc!.late} hint={tr("{{v0}} دقيقة", { v0: dc!.lateMinutes })} tone="warning" />
            <Stat label={tr("خروج مبكر")} value={dc!.earlyLeave} hint={tr("{{v0}} دقيقة", { v0: dc!.earlyMinutes })} tone="warning" />
            <Stat label={tr("تسجيل ناقص")} value={dc!.incomplete} tone="danger" />
            <Stat label={tr("غياب محتمل")} value={dc!.possibleAbsence} tone="danger" />
            <Stat label={tr("إجازة")} value={dc!.excused} hint={dc!.corrected ? tr("{{v0}} يوم مصحّح", { v0: dc!.corrected }) : undefined} tone="secondary" />
          </div>
          {q && (
            <div className="row g-2 mb-3">
              <Stat label={tr("النصاب المطلوب للفترة")} value={q.required} hint={tr("{{v0}} أسبوعياً", { v0: q.requiredWeekly })} />
              <Stat label={tr("حصص منفّذة")} value={q.executed} hint={q.compensated ? tr("منها {{v0}} معوّضة", { v0: q.compensated }) : undefined} tone="success" />
              <Stat label={tr("غير منفّذة")} value={q.notExecuted} tone="danger" />
              <Stat label={tr("حصص إجازة")} value={q.excused} tone="secondary" />
              <Stat label={tr("إنجاز النصاب")} value={pct(q.completion)} hint={tr("المتبقي {{v0}}", { v0: q.remaining })} />
              {r.contractEstimate && <Stat label={tr("تقدير أجر الوكيل")} value={r.contractEstimate.amount.toLocaleString(locale)} hint={tr("ل.س — مؤشر وليس راتباً رسمياً")} tone="secondary" />}
            </div>
          )}

          {user?.role === "SCHOOL_PRINCIPAL" && !r.approval && (
            <div className="card border-warning mb-3 no-print">
              <div className="card-body">
                <h3 className="h6 fw-bold">{tr("اعتماد التقرير")}</h3>
                {!r.period.complete ? <p className="small text-secondary mb-0">{tr("يمكن الاعتماد بعد انتهاء الشهر.")}</p> : (
                  <>
                    <ul className="small mb-2">
                      <li className={r.pending.pendingCorrections ? "text-danger" : "text-success"}>{tr("تصحيحات بانتظار القرار:")} {r.pending.pendingCorrections}</li>
                      <li className={r.pending.incompleteDays ? "text-danger" : "text-success"}>{tr("أيام بتسجيل ناقص:")} {r.pending.incompleteDays}</li>
                      <li className={r.pending.possibleAbsences ? "text-warning" : "text-success"}>{tr("أيام غياب محتمل:")} {r.pending.possibleAbsences}</li>
                    </ul>
                    {r.pending.possibleAbsences > 0 && (
                      <div className="form-check mb-2">
                        <input className="form-check-input" type="checkbox" id="ack" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                        <label className="form-check-label small" htmlFor="ack">{tr("راجعت أيام الغياب المحتمل وأوافق على اعتبارها كما هي")}</label>
                      </div>
                    )}
                    <div className="d-flex flex-wrap gap-2">
                      <input className="form-control" style={{ maxWidth: 360 }} placeholder={tr("ملاحظات (اختياري)")} value={notes} onChange={(e) => setNotes(e.target.value)} />
                      <button className="btn btn-success" disabled={r.pending.pendingCorrections > 0 || r.pending.incompleteDays > 0 || (r.pending.possibleAbsences > 0 && !ack)} onClick={approve}>{tr("اعتماد التقرير")}</button>
                    </div>
                    {(r.pending.pendingCorrections > 0 || r.pending.incompleteDays > 0) && <div className="small text-danger mt-1">{tr("عالج الحالات المعلّقة من صفحة الحضور أولاً.")}</div>}
                  </>
                )}
              </div>
            </div>
          )}

          <Card title={tr("الحضور اليومي")}>
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0">
                <thead className="table-light"><tr><th>{tr("التاريخ")}</th><th>{tr("الحالة")}</th><th>{tr("الدوام المتوقع")}</th><th>{tr("الدخول")}</th><th>{tr("الخروج")}</th><th>{tr("التعليل")}</th></tr></thead>
                <tbody>
                  {r.days.filter((d) => d.status !== "NO_DUTY").map((d) => {
                    const st = DAY_STATUS[d.status];
                    return (
                      <tr key={d.date}>
                        <td className="text-nowrap">{d.date}</td>
                        <td><span className={`badge ${st?.cls ?? "text-bg-light"}`}>{st?.label ?? d.status}{d.correctedStatus && ` ← ${CORRECTED_STATUS[d.correctedStatus] ?? d.correctedStatus}`}</span>{d.pendingCorrection && <span className="badge text-bg-warning me-1">{tr("تصحيح معلّق")}</span>}</td>
                        <td className="text-nowrap small">{d.expectedStart ? `${d.expectedStart}–${d.expectedEnd}` : "—"}</td>
                        <td>{d.firstIn ?? "—"}</td>
                        <td>{d.lastOut ?? "—"}</td>
                        <td className="small text-secondary">{d.reasons.join(tr("، "))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="row g-3">
            <div className="col-lg-6">
              <Card title={tr("الإجازات")}>
                {r.leaves.length === 0 ? <p className="small text-secondary mb-0">{tr("لا توجد إجازات.")}</p> : (
                  <ul className="small mb-0">{r.leaves.map((l, i) => <li key={i}>{LEAVE_LABELS[l.leave_type] ?? l.leave_type}: {l.start_date} → {l.end_date}{l.notes && ` · ${l.notes}`}</li>)}</ul>
                )}
              </Card>
            </div>
            <div className="col-lg-6">
              <Card title={tr("تصحيحات الحضور")}>
                {r.corrections.length === 0 ? <p className="small text-secondary mb-0">{tr("لا توجد تصحيحات.")}</p> : (
                  <ul className="small mb-0">{r.corrections.map((c, i) => (
                    <li key={i}>{c.work_date}: {CORRECTED_STATUS[c.corrected_status] ?? c.corrected_status} · {c.reason} · <span className={`badge ${CORRECTION_STATE[c.status]?.cls ?? ""}`}>{CORRECTION_STATE[c.status]?.label ?? c.status}</span></li>
                  ))}</ul>
                )}
              </Card>
            </div>
          </div>

          <Card title={tr("سجل الحصص ({{v0}})", { v0: r.lessons.length })}>
            <div className="table-responsive" style={{ maxHeight: 360 }}>
              <table className="table table-sm mb-0">
                <thead className="table-light sticky-top"><tr><th>{tr("التاريخ")}</th><th>{tr("الحصة")}</th><th>{tr("المادة")}</th><th>{tr("الشعبة")}</th><th>{tr("الحالة")}</th></tr></thead>
                <tbody>{r.lessons.map((l, i) => (
                  <tr key={i}><td>{l.lesson_date}</td><td>{l.period_number}</td><td>{l.subject_name}</td><td>{l.class_name} / {l.section_name}</td>
                    <td><span className={`badge ${LESSON_STATUS[l.status]?.cls ?? ""}`}>{LESSON_STATUS[l.status]?.label ?? l.status}</span></td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
          <Signatures names={[tr("المعلم"), tr("مدير المدرسة")]} />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- school

interface SchoolRow extends DayCounts { assignmentId: number; employeeNumber: string; name: string; position: string; quota: Quota | null; reportApproved: boolean | null }
interface SchoolReport {
  school: { id: number; name: string };
  period: { from: string; to: string; complete: boolean };
  workingDays: number;
  rows: SchoolRow[];
  totals: DayCounts & { people: number; teachers: number; lessonsDue: number; lessonsExecuted: number; quotaCompletion: number | null; reportsApproved: number };
}

function SchoolTab({ onOpenTeacher, onError }: { onOpenTeacher: (ea: number) => void; onError: (m: string) => void }) {
  const { user } = useAuth();
  const [schoolId, setSchoolId] = useState<number | null>(user?.schoolId ?? null);
  const [month, setMonth] = useState(prevMonth());
  const rep = useApi<SchoolReport>(schoolId ? `/reports/school?schoolId=${schoolId}&month=${month}` : null);
  const r = rep.data;
  const t = r?.totals;
  return (
    <>
      <div className="d-flex flex-wrap gap-2 mb-3 no-print">
        <SchoolPicker value={schoolId} onChange={setSchoolId} />
        <input type="month" className="form-control" style={{ maxWidth: 170 }} value={month} onChange={(e) => setMonth(e.target.value)} aria-label={tr("الشهر")} />
      </div>
      <Alert kind="danger">{rep.error}</Alert>
      {!schoolId ? <p className="text-secondary">{tr("اختر مدرسة.")}</p> : !r || !t ? <Loading /> : (
        <div className="report-print-area">
          <PrintHeader title={tr("التقرير الشهري المجمّع — {{v0}}", { v0: r.school.name })} sub={`${month} · ${r.period.from} → ${r.period.to}`} />
          <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
            <div>
              <h2 className="h5 fw-bold mb-1">{r.school.name}</h2>
              <div className="small text-secondary">{tr("الفترة")} {r.period.from} → {r.period.to}{!r.period.complete && tr(" (حتى اليوم)")} · {r.workingDays} {tr("يوم عمل ·")} {t.people} {tr("موظف")}</div>
            </div>
            <ExportButtons path={`/reports/school?schoolId=${schoolId}&month=${month}&format=xlsx`} fileName={tr("تقرير {{v0}} {{v1}}.xlsx", { v0: r.school.name, v1: month })} onError={onError} />
          </div>
          <div className="row g-2 mb-3">
            <Stat label={tr("نسبة الحضور")} value={pct(t.attendanceRate)} hint={tr("{{v0}} يوم-موظف", { v0: t.dutyDays })} tone="success" />
            <Stat label={tr("تأخر")} value={t.late} hint={tr("{{v0}} دقيقة", { v0: t.lateMinutes })} tone="warning" />
            <Stat label={tr("غياب محتمل")} value={t.possibleAbsence} tone="danger" />
            <Stat label={tr("تسجيل ناقص")} value={t.incomplete} tone="danger" />
            <Stat label={tr("إنجاز النصاب")} value={pct(t.quotaCompletion)} hint={tr("{{v0}} من {{v1}}", { v0: t.lessonsExecuted, v1: t.lessonsDue })} />
            <Stat label={tr("تقارير معتمدة")} value={`${t.reportsApproved}/${t.teachers}`} tone="secondary" />
          </div>
          <Card>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0">
                <thead className="table-light"><tr>
                  <th>{tr("الاسم")}</th><th>{tr("الصفة")}</th><th>{tr("دوام")}</th><th>{tr("حضور")}</th><th>{tr("تأخر")}</th><th>{tr("خروج مبكر")}</th><th>{tr("ناقص")}</th><th>{tr("غياب محتمل")}</th><th>{tr("إجازة")}</th><th>{tr("نسبة الحضور")}</th><th>{tr("إنجاز النصاب")}</th><th>{tr("التقرير")}</th>
                </tr></thead>
                <tbody>
                  {r.rows.map((x) => (
                    <tr key={x.assignmentId} style={{ cursor: x.quota ? "pointer" : undefined }} onClick={() => x.quota && onOpenTeacher(x.assignmentId)}>
                      <td>{x.name}</td><td className="small">{POSITION_LABELS[x.position] ?? x.position}</td><td>{x.dutyDays}</td><td>{x.present}</td>
                      <td className={x.late ? "text-warning fw-semibold" : ""}>{x.late}</td><td>{x.earlyLeave}</td>
                      <td className={x.incomplete ? "text-danger" : ""}>{x.incomplete}</td><td className={x.possibleAbsence ? "text-danger fw-semibold" : ""}>{x.possibleAbsence}</td>
                      <td>{x.excused}</td><td>{pct(x.attendanceRate)}</td>
                      <td>{x.quota ? `${pct(x.quota.completion)} (${x.quota.executed})` : "—"}</td>
                      <td>{x.reportApproved == null ? "" : x.reportApproved ? <span className="badge text-bg-success">{tr("معتمد")}</span> : <span className="badge text-bg-light">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="small text-secondary mt-2 no-print">{tr("اضغط على اسم معلم لفتح تقريره التفصيلي.")}</div>
          </Card>
          <Signatures names={[tr("مدير المدرسة"), tr("المديرية")]} />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- requests

interface ReqSummary { total: number; open: number; approved: number; rejected: number; completed: number; overdue: number; avgDaysToDecision: number | null; avgDaysToCompletion: number | null }
interface RequestsReport {
  period: { from: string; to: string };
  overdueDays: number;
  totals: ReqSummary;
  byType: Record<string, number>;
  schools: (ReqSummary & { schoolId: number; schoolName: string })[];
  overdue: { id: number; request_number: string; school_name: string; request_type: string; title: string; status: string; waiting_days: number }[];
}

function PeriodPicker({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <>
      <label className="d-flex align-items-center gap-1 small">{tr("من")}<input type="date" className="form-control" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="d-flex align-items-center gap-1 small">{tr("إلى")}<input type="date" className="form-control" value={to} onChange={(e) => setTo(e.target.value)} /></label>
    </>
  );
}

function RequestsTab({ onError }: { onError: (m: string) => void }) {
  const [from, setFrom] = useState("2026-09-01");
  const [to, setTo] = useState(today());
  const qs = `from=${from}&to=${to}`;
  const rep = useApi<RequestsReport>(from && to ? `/reports/requests?${qs}` : null);
  const r = rep.data;
  return (
    <>
      <div className="d-flex flex-wrap gap-2 mb-3 no-print"><PeriodPicker {...{ from, to, setFrom, setTo }} /></div>
      <Alert kind="danger">{rep.error}</Alert>
      {!r ? <Loading /> : (
        <div className="report-print-area">
          <PrintHeader title={tr("تقرير الطلبات")} sub={`${r.period.from} → ${r.period.to}`} />
          <div className="d-flex justify-content-between align-items-start mb-3">
            <div className="small text-secondary">{tr("الفترة")} {r.period.from} → {r.period.to} {tr("· المتأخر = مفتوح منذ أكثر من")} {r.overdueDays} {tr("أيام")}</div>
            <ExportButtons path={`/reports/requests?${qs}&format=xlsx`} fileName={tr("تقرير الطلبات {{v0}} {{v1}}.xlsx", { v0: from, v1: to })} onError={onError} />
          </div>
          <div className="row g-2 mb-3">
            <Stat label={tr("إجمالي الطلبات")} value={r.totals.total} />
            <Stat label={tr("مفتوحة")} value={r.totals.open} tone="warning" />
            <Stat label={tr("متأخرة")} value={r.totals.overdue} tone="danger" />
            <Stat label={tr("منجزة")} value={r.totals.completed} tone="success" />
            <Stat label={tr("متوسط أيام القرار")} value={r.totals.avgDaysToDecision ?? "—"} tone="secondary" />
            <Stat label={tr("متوسط أيام الإنجاز")} value={r.totals.avgDaysToCompletion ?? "—"} tone="secondary" />
          </div>
          <div className="row g-3">
            <div className="col-lg-8">
              {r.schools.length > 0 && (
          <Card title={tr("حسب المدرسة")}>
                <div className="table-responsive">
                  <table className="table table-sm mb-0">
                    <thead className="table-light"><tr><th>{tr("المدرسة")}</th><th>{tr("الإجمالي")}</th><th>{tr("مفتوحة")}</th><th>{tr("مقبولة")}</th><th>{tr("مرفوضة")}</th><th>{tr("منجزة")}</th><th>{tr("متأخرة")}</th><th>{tr("أيام القرار")}</th></tr></thead>
                    <tbody>{r.schools.map((s) => (
                      <tr key={s.schoolId}><td>{s.schoolName}</td><td>{s.total}</td><td>{s.open}</td><td>{s.approved}</td><td>{s.rejected}</td><td>{s.completed}</td>
                        <td className={s.overdue ? "text-danger fw-semibold" : ""}>{s.overdue}</td><td>{s.avgDaysToDecision ?? "—"}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </Card>
          )}
            </div>
            <div className="col-lg-4">
              <Card title={tr("حسب النوع")}>
                <ul className="list-unstyled small mb-0">
                  {Object.entries(r.byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                    <li key={k} className="d-flex justify-content-between border-bottom py-1"><span>{REQUEST_TYPE[k] ?? k}</span><span className="fw-semibold">{v}</span></li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
          <Card title={tr("الطلبات المتأخرة ({{v0}})", { v0: r.overdue.length })}>
            {r.overdue.length === 0 ? <p className="small text-secondary mb-0">{tr("لا توجد طلبات متأخرة.")}</p> : (
              <div className="table-responsive">
                <table className="table table-sm mb-0">
                  <thead className="table-light"><tr><th>{tr("الرقم")}</th><th>{tr("المدرسة")}</th><th>{tr("النوع")}</th><th>{tr("العنوان")}</th><th>{tr("الحالة")}</th><th>{tr("أيام الانتظار")}</th></tr></thead>
                  <tbody>{r.overdue.map((x) => (
                    <tr key={x.id}><td className="small">{x.request_number}</td><td>{x.school_name}</td><td>{REQUEST_TYPE[x.request_type] ?? x.request_type}</td><td>{x.title}</td>
                      <td><span className={`badge ${REQUEST_STATUS[x.status]?.cls ?? ""}`}>{REQUEST_STATUS[x.status]?.label ?? x.status}</span></td><td className="text-danger fw-semibold">{x.waiting_days}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- central

interface Agg { schools: number; students: number; teachers: number; staff: number; attendanceRate: number | null; quotaCompletion: number | null; requestsOpen: number; requestsOverdue: number; outages: number }
interface CentralReport {
  period: { from: string; to: string };
  totals: Agg;
  directorates: (Agg & { directorateId: number; directorateName: string })[];
  schools: { schoolId: number; schoolName: string; stage: number; directorateName: string; students: number; teachers: number; staff: number; attendanceRate: number | null; quotaCompletion: number | null; requestsOpen: number; requestsOverdue: number; outages: number; resultsAverage: number | null }[];
}

function CentralTab({ onError }: { onError: (m: string) => void }) {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const { user } = useAuth();
  const [dirIds, setDirIds] = useState<number[]>([]);
  const [stages, setStages] = useState<number[]>([]);
  const [maxAtt, setMaxAtt] = useState("");        // show only rows whose attendance is below this %
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const dirs = useApi<{ id: number; name: string }[]>(user?.role === "MINISTRY_ADMIN" ? "/schools/directorates" : null);
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const preset = (p: "month" | "last-month" | "7d" | "term") => {
    const now = new Date(), iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    if (p === "month") { setFrom(iso(new Date(now.getFullYear(), now.getMonth(), 1))); setTo(iso(now)); }
    else if (p === "last-month") { setFrom(iso(new Date(now.getFullYear(), now.getMonth() - 1, 1))); setTo(iso(new Date(now.getFullYear(), now.getMonth(), 0))); }
    else if (p === "7d") { setFrom(iso(new Date(now.getTime() - 6 * 86400000))); setTo(iso(now)); }
    else { setFrom(`${now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1}-09-01`); setTo(iso(now)); }
  };
  const qs = `from=${from}&to=${to}` + (dirIds.length ? `&directorateIds=${dirIds.join(",")}` : "") + (stages.length ? `&stages=${stages.join(",")}` : "");
  const rep = useApi<CentralReport>(from && to ? `/reports/central?${qs}` : null);
  const r = rep.data;
  const limit = maxAtt === "" ? null : Number(maxAtt);
  const keep = (x: { attendanceRate: number | null; requestsOverdue: number }) =>
    (limit == null || (x.attendanceRate != null && x.attendanceRate < limit)) && (!onlyOverdue || x.requestsOverdue > 0);
  const filtered = limit != null || onlyOverdue;
  return (
    <>
      <div className="d-flex flex-wrap gap-2 mb-2 no-print align-items-center">
        {([["month", tr("هذا الشهر")], ["last-month", tr("الشهر الماضي")], ["7d", tr("آخر 7 أيام")], ["term", tr("منذ بداية العام")]] as const).map(([k, l]) => (
          <button key={k} type="button" className="btn btn-sm btn-outline-secondary" onClick={() => preset(k)}>{l}</button>
        ))}
        <PeriodPicker {...{ from, to, setFrom, setTo }} />
      </div>
      <div className="d-flex flex-wrap gap-2 mb-3 no-print align-items-center small">
        {dirs.data && dirs.data.length > 1 && (<>
          <span className="text-secondary">{tr("المديرية:")}</span>
          {dirs.data.map((d) => (
            <button key={d.id} type="button" className={`btn btn-sm ${dirIds.includes(d.id) ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setDirIds(toggle(dirIds, d.id))}>{d.name}</button>
          ))}
        </>)}
        <span className="text-secondary ms-2">{tr("الحلقة:")}</span>
        {[1, 2, 3].map((s) => (
          <button key={s} type="button" className={`btn btn-sm ${stages.includes(s) ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setStages(toggle(stages, s))}>{STAGE_LABELS[s]}</button>
        ))}
        <span className="text-secondary ms-2">{tr("عرض فقط الحضور أقل من")}</span>
        <input type="number" min={0} max={100} className="form-control form-control-sm" style={{ width: 80 }} value={maxAtt} onChange={(e) => setMaxAtt(e.target.value)} placeholder="%" />
        <label className="d-flex align-items-center gap-1"><input type="checkbox" className="form-check-input mt-0" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} />{tr("فيها طلبات متأخرة")}</label>
        {(dirIds.length > 0 || stages.length > 0 || filtered) && (
          <button type="button" className="btn btn-sm btn-link" onClick={() => { setDirIds([]); setStages([]); setMaxAtt(""); setOnlyOverdue(false); }}>{tr("مسح الفلاتر")}</button>
        )}
      </div>
      <Alert kind="danger">{rep.error}</Alert>
      {!r ? <Loading /> : (
        <div className="report-print-area">
          <PrintHeader title={tr("التقرير المركزي المجمّع")} sub={`${r.period.from} → ${r.period.to}`} />
          <div className="d-flex justify-content-between align-items-start mb-3">
            <div className="small text-secondary">{tr("أرقام مجمّعة فقط · الفترة")} {r.period.from} → {r.period.to}
              {(dirIds.length > 0 || stages.length > 0) && tr(" · مفلتر حسب المديرية/الحلقة")}
              {filtered && <span className="no-print"> {tr("· تصفية الأرقام تخص الجداول فقط (البطاقات والتصدير بدونها)")}</span>}
            </div>
            <ExportButtons path={`/reports/central?${qs}&format=xlsx`} fileName={tr("التقرير المركزي {{v0}} {{v1}}.xlsx", { v0: from, v1: to })} onError={onError} />
          </div>
          <div className="row g-2 mb-3">
            <Stat label={tr("المدارس")} value={r.totals.schools} hint={tr("{{v0}} طالب", { v0: r.totals.students })} />
            <Stat label={tr("المعلمون")} value={r.totals.teachers} hint={tr("{{v0}} إداري", { v0: r.totals.staff })} tone="secondary" />
            <Stat label={tr("نسبة الحضور")} value={pct(r.totals.attendanceRate)} tone="success" />
            <Stat label={tr("إنجاز النصاب")} value={pct(r.totals.quotaCompletion)} />
            <Stat label={tr("طلبات مفتوحة")} value={r.totals.requestsOpen} hint={tr("{{v0}} متأخرة", { v0: r.totals.requestsOverdue })} tone="warning" />
            <Stat label={tr("انقطاعات")} value={r.totals.outages} tone="secondary" />
          </div>
          <Card title={tr("حسب المديرية")}>
            <div className="table-responsive">
              <table className="table table-sm mb-0">
                <thead className="table-light"><tr><th>{tr("المديرية")}</th><th>{tr("مدارس")}</th><th>{tr("طلاب")}</th><th>{tr("معلمون")}</th><th>{tr("الحضور")}</th><th>{tr("النصاب")}</th><th>{tr("مفتوحة")}</th><th>{tr("متأخرة")}</th><th>{tr("انقطاعات")}</th></tr></thead>
                <tbody>{r.directorates.filter(keep).map((d) => (
                  <tr key={d.directorateId}><td>{d.directorateName}</td><td>{d.schools}</td><td>{d.students}</td><td>{d.teachers}</td><td>{pct(d.attendanceRate)}</td>
                    <td>{pct(d.quotaCompletion)}</td><td>{d.requestsOpen}</td><td>{d.requestsOverdue}</td><td>{d.outages}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
          {r.schools.length > 0 && <Card title={tr("حسب المدرسة")}>
            <div className="table-responsive">
              <table className="table table-sm mb-0">
                <thead className="table-light"><tr><th>{tr("المدرسة")}</th><th>{tr("الحلقة")}</th><th>{tr("طلاب")}</th><th>{tr("معلمون")}</th><th>{tr("الحضور")}</th><th>{tr("النصاب")}</th><th>{tr("مفتوحة")}</th><th>{tr("متأخرة")}</th><th>{tr("انقطاعات")}</th><th>{tr("متوسط المحصّلات")}</th></tr></thead>
                <tbody>{r.schools.filter(keep).map((s) => (
                  <tr key={s.schoolId}><td>{s.schoolName}</td><td className="small">{STAGE_LABELS[s.stage] ?? s.stage}</td><td>{s.students}</td><td>{s.teachers}</td>
                    <td>{pct(s.attendanceRate)}</td><td>{pct(s.quotaCompletion)}</td><td>{s.requestsOpen}</td><td className={s.requestsOverdue ? "text-danger" : ""}>{s.requestsOverdue}</td>
                    <td>{s.outages}</td><td>{s.resultsAverage ?? "—"}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- page

function ReportsPage() {
  const { user } = useAuth();
  const headTabs = user?.role === "DIRECTORATE_ADMIN" && user.directorateTitle ? HEAD_TABS[user.directorateTitle] : undefined;
  const tabs = TABS.filter((t) => user && t.roles.includes(user.role) && (!headTabs || headTabs.includes(t.id)));
  const [tab, setTab] = useState<Tab>(tabs[0]?.id ?? "teacher");
  const [teacherEa, setTeacherEa] = useState<number | null>(null);
  const [err, setErr] = useState("");
  return (
    <div className="container-fluid p-3 p-lg-4">
      <div className="no-print"><PageHeader title={tr("التقارير")} subtitle={tr("تقارير شهرية ومجمّعة، تصدير Excel وطباعة/حفظ PDF بالعربية")} /></div>
      {tabs.length > 1 && (
        <ul className="nav nav-tabs mb-3 no-print">
          {tabs.map((t) => (
            <li key={t.id} className="nav-item">
              <button type="button" className={`nav-link ${tab === t.id ? "active" : ""}`} onClick={() => { setTab(t.id); setErr(""); }}>
                <i className={`bi ${t.icon} ms-1`}></i>{t.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Alert kind="danger">{err}</Alert>
      {tab === "teacher" && <TeacherTab key={teacherEa ?? 0} initial={teacherEa} onError={setErr} />}
      {tab === "school" && <SchoolTab onOpenTeacher={(ea) => { setTeacherEa(ea); setTab("teacher"); }} onError={setErr} />}
      {tab === "requests" && <RequestsTab onError={setErr} />}
      {tab === "central" && <CentralTab onError={setErr} />}
    </div>
  );
}

export default ReportsPage;
