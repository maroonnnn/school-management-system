import { useState } from "react";
import { apiFetch } from "../services/api";
import { useApi } from "../hooks/useApi";
import { Alert, Loading } from "./ui";
import { Stat, TimetableGrid } from "./schedule";
import { useScheduleConfig } from "../utils/schedule";
import { DAY_LABELS } from "../config/labels";

import { tr } from "../i18n";
type Mode = "ALL" | "MISSING" | "TEACHER";
interface Lesson { assignmentId: number; sectionId: number; sectionName: string; day: number; period: number; subject: string; teacher: string }
interface FixedLesson extends Lesson { executed: boolean }
interface Unplaced { assignmentId: number; sectionName: string; subject: string; teacher: string; missing: number; reason: string }
interface Draft {
  mode: Mode; lessons: Lesson[]; fixed?: FixedLesson[]; unplaced: Unplaced[];
  stats: { requested: number; placed: number; teacherGaps: number; heavyLate: number; repeatedInDay: number; cost: number; removed: number; kept: number };
}
interface Availability { employee_assignment_id: string; teacher_name: string; days: number[] }

const MODES: { id: Mode; title: string; hint: string }[] = [
  { id: "ALL", title: tr("برنامج جديد لكل المدرسة"), hint: tr("يعيد توزيع كل الحصص (ما عدا الحصص المسجّل تنفيذها)") },
  { id: "MISSING", title: tr("إكمال الحصص الناقصة فقط"), hint: tr("يبقي كل شيء كما هو ويضيف الحصص غير الموزّعة (معلم أو مادة جديدة)") },
  { id: "TEACHER", title: tr("إعادة توزيع حصص معلمين محددين"), hint: tr("للغياب أو تغيّر أيام الدوام: تتحرك حصصهم فقط وكل الباقي ثابت") },
];

/** The principal's assistant: builds a DRAFT timetable; nothing changes for teachers until "اعتماد". */
export default function TimetableAssistant({ onApplied }: { onApplied: () => void }) {
  const config = useScheduleConfig();
  const avail = useApi<Availability[]>("/schedule/availability");
  const [mode, setMode] = useState<Mode>("ALL");
  const [picked, setPicked] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [previewSection, setPreviewSection] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const [showAvail, setShowAvail] = useState(false);

  const body = () => ({ mode, teacherAssignmentIds: picked.map(Number) });

  async function generate() {
    setBusy(true); setMsg({ ok: "", err: "" });
    try {
      const r = await apiFetch<{ data: Draft }>("/schedule/generate", { method: "POST", body: JSON.stringify(body()) });
      setDraft(r.data ?? null);
      setPreviewSection("");
    } catch (e) { setMsg({ ok: "", err: (e as Error).message }); setDraft(null); }
    setBusy(false);
  }

  async function apply() {
    if (!draft) return;
    if (!window.confirm(tr("سيتم اعتماد البرنامج وتحديث جداول المعلمين مباشرة ({{v0}} حصة). متابعة؟", { v0: draft.lessons.length }))) return;
    setBusy(true); setMsg({ ok: "", err: "" });
    try {
      const placements = draft.lessons.map(({ assignmentId, sectionId, day, period }) => ({ assignmentId, sectionId, day, period }));
      const r = await apiFetch<{ message: string }>("/schedule/apply", { method: "POST", body: JSON.stringify({ ...body(), placements }) });
      setMsg({ ok: r.message, err: "" });
      setDraft(null);
      onApplied();
    } catch (e) { setMsg({ ok: "", err: (e as Error).message }); }
    setBusy(false);
  }

  async function saveDays(eaId: string, days: number[]) {
    try {
      await apiFetch(`/schedule/availability/${eaId}`, { method: "PUT", body: JSON.stringify({ days }) });
      avail.reload();
      setDraft(null); // the old draft no longer reflects the limits
    } catch (e) { setMsg({ ok: "", err: (e as Error).message }); }
  }

  const sections = draft ? [...new Map([...draft.lessons, ...(draft.fixed ?? [])].map((l) => [l.sectionId, l.sectionName])).entries()] : [];
  const shown = draft?.lessons.filter((l) => String(l.sectionId) === previewSection) ?? [];
  // lessons that keep their place (an execution is recorded, or the mode does not move them): drawn too, so the week is complete
  const shownFixed = draft?.fixed?.filter((l) => String(l.sectionId) === previewSection) ?? [];
  const workDays = config.data?.workDays ?? [];

  return (
    <div className="card border-0 shadow-sm rounded-4 mb-3">
      <div className="card-body">
        <h2 className="h6 fw-bold mb-1">{tr("المساعد الآلي للبرنامج الدراسي")}</h2>
        <p className="small text-secondary">{tr("يقترح البرنامج مع مراعاة تفرّغ المعلمين وعدم تعارض الحصص (حتى بين المدارس). الناتج مسودة، ولا يتغيّر شيء عند المعلمين قبل اعتمادك.")}</p>
        <Alert kind="success">{msg.ok}</Alert>
        <Alert kind="danger">{msg.err}</Alert>

        <div className="row g-2 mb-3">
          {MODES.map((m) => (
            <div className="col-md-4" key={m.id}>
              <label className={`border rounded-3 p-2 h-100 d-block ${mode === m.id ? "border-primary bg-primary-subtle" : ""}`} style={{ cursor: "pointer" }}>
                <input type="radio" className="form-check-input me-2" checked={mode === m.id} onChange={() => { setMode(m.id); setDraft(null); }} />
                <span className="fw-semibold">{m.title}</span>
                <div className="small text-secondary">{m.hint}</div>
              </label>
            </div>
          ))}
        </div>

        {mode === "TEACHER" && (
          <div className="mb-3">
            <div className="small fw-semibold mb-1">{tr("المعلمون المطلوب إعادة توزيع حصصهم")}</div>
            <div className="d-flex flex-wrap gap-2">
              {avail.data?.map((t) => (
                <label key={t.employee_assignment_id} className="form-check-label border rounded-pill px-3 py-1 small" style={{ cursor: "pointer" }}>
                  <input type="checkbox" className="form-check-input me-1" checked={picked.includes(t.employee_assignment_id)}
                    onChange={(e) => { setPicked(e.target.checked ? [...picked, t.employee_assignment_id] : picked.filter((x) => x !== t.employee_assignment_id)); setDraft(null); }} />
                  {t.teacher_name}
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="mb-3">
          <button className="btn btn-sm btn-outline-secondary" onClick={() => setShowAvail((s) => !s)}>{tr("أيام عدم توفر المعلمين")} {showAvail ? "▲" : "▼"}
          </button>
          {showAvail && (
            <div className="table-responsive mt-2">
              <table className="table table-sm align-middle mb-0">
                <thead><tr><th>{tr("المعلم")}</th>{workDays.map((d) => <th key={d} className="text-center">{DAY_LABELS[d]}</th>)}</tr></thead>
                <tbody>
                  {avail.data?.map((t) => (
                    <tr key={t.employee_assignment_id}>
                      <td>{t.teacher_name}</td>
                      {workDays.map((d) => (
                        <td key={d} className="text-center">
                          <input type="checkbox" className="form-check-input" title={tr("لا يداوم هذا اليوم")} checked={t.days.includes(d)}
                            onChange={(e) => saveDays(t.employee_assignment_id, e.target.checked ? [...t.days, d] : t.days.filter((x) => x !== d))} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="small text-secondary mt-1">{tr("العلامة = المعلم لا يداوم هذا اليوم، ولن توضع له حصة فيه.")}</div>
            </div>
          )}
        </div>

        <button className="btn btn-primary" disabled={busy || (mode === "TEACHER" && picked.length === 0)} onClick={generate}>
          {busy ? tr("جارٍ التوليد...") : tr("توليد برنامج مقترح")}
        </button>

        {busy && !draft && <Loading />}

        {draft && (
          <div className="mt-4">
            <div className="row g-2 mb-3">
              <Stat label={tr("حصص موزّعة")} value={`${draft.stats.placed}/${draft.stats.requested}`} tone={draft.unplaced.length ? "warning" : "success"} />
              <Stat label={tr("حصص ثابتة بقيت")} value={draft.stats.kept} />
              <Stat label={tr("فجوات المعلمين")} value={draft.stats.teacherGaps} hint={tr("حصص فارغة بين حصصهم")} />
              <Stat label={tr("مادة ثقيلة متأخرة")} value={draft.stats.heavyLate} hint={tr("رياضيات/عربي بعد الحصة 3")} />
            </div>

            {draft.unplaced.length > 0 && (
              <div className="alert alert-warning">
                <div className="fw-bold mb-1">{tr("تعذّر توزيع")} {draft.unplaced.reduce((n, u) => n + u.missing, 0)} {tr("حصة:")}</div>
                <ul className="mb-0 small">
                  {draft.unplaced.map((u) => <li key={u.assignmentId}>{u.sectionName} — {u.subject} ({u.teacher}{tr(") ناقص")} {u.missing}: {u.reason}</li>)}
                </ul>
              </div>
            )}

            {sections.length > 0 && (
              <>
                <select className="form-select mb-2" style={{ maxWidth: 280 }} value={previewSection} onChange={(e) => setPreviewSection(e.target.value)} aria-label={tr("معاينة شعبة")}>
                  <option value="">{tr("معاينة شعبة من المسودة...")}</option>
                  {sections.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
                {previewSection && config.data && (
                  <>
                    <TimetableGrid config={config.data} cell={(d, p) => {
                      const l = shown.find((x) => x.day === d && x.period === p);
                      if (l) return <div className="timetable-cell bg-warning-subtle"><div className="fw-semibold">{l.subject}</div><div className="small text-secondary">{l.teacher}</div></div>;
                      const f = shownFixed.find((x) => x.day === d && x.period === p);
                      if (f) return (
                        <div className="timetable-cell bg-body-secondary" title={f.executed ? tr("حصة مسجّل تنفيذها: لا يحرّكها المساعد") : tr("حصة لا تشملها إعادة التوزيع")}>
                          <div className="fw-semibold">{f.subject}</div>
                          <div className="small text-secondary">{f.teacher}</div>
                          <div className="small text-secondary"><i className="bi bi-lock-fill ms-1" aria-hidden="true"></i>{f.executed ? tr("منفّذة — ثابتة") : tr("بلا تغيير")}</div>
                        </div>
                      );
                      return <div className="timetable-cell empty">—</div>;
                    }} />
                    <div className="small text-secondary mt-1">
                      <span className="badge bg-warning-subtle text-body border ms-1">&nbsp;</span>{tr("حصة يضعها المساعد")}
                      <span className="badge bg-body-secondary text-body border ms-1 me-3">&nbsp;</span>{tr("حصة باقية بمكانها")}
                    </div>
                  </>
                )}
              </>
            )}

            <div className="d-flex gap-2 mt-3 align-items-center">
              <button className="btn btn-success" disabled={busy || draft.lessons.length === 0} onClick={apply}>{tr("اعتماد البرنامج")}</button>
              <button className="btn btn-outline-secondary" onClick={() => setDraft(null)}>{tr("تجاهل المسودة")}</button>
              <span className="small text-secondary">{tr("سيُحذف")} {draft.stats.removed} {tr("حصة من البرنامج الحالي وتُستبدل بالمقترح.")}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
