import { useState } from "react";
import { useApi } from "../hooks/useApi";
import { apiFetch } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { Alert, Loading, PageHeader } from "../components/ui";
import FaceCalibrationPanel from "../components/FaceCalibrationPanel";

import { tr } from "../i18n";
interface Setting { key: string; value: unknown; description: string; updated_at: string }
type Rule = { minYears: number; quota: number };

// FR-SCH-04 / 05: quota rules and lesson settings, editable by the directorate (and ministry)
function SettingsPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "DIRECTORATE_ADMIN" || user?.role === "MINISTRY_ADMIN";
  const settings = useApi<Setting[]>("/schedule/settings");
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const [drafts, setDrafts] = useState<Record<string, unknown>>({});

  const valueOf = (key: string) => (key in drafts ? drafts[key] : settings.data?.find((s) => s.key === key)?.value);
  const setDraft = (key: string, value: unknown) => setDrafts({ ...drafts, [key]: value });

  async function save(key: string) {
    setMsg({ ok: "", err: "" });
    try {
      const r = await apiFetch<{ message: string }>(`/schedule/settings/${key}`, { method: "PUT", body: JSON.stringify({ value: valueOf(key) }) });
      setMsg({ ok: r.message, err: "" });
      const rest = { ...drafts };
      delete rest[key];
      setDrafts(rest);
      settings.reload();
    } catch (err) {
      setMsg({ ok: "", err: (err as Error).message });
    }
  }

  if (!settings.data) return <div className="container-fluid p-4">{settings.error ? <Alert kind="danger">{settings.error}</Alert> : <Loading />}</div>;

  const rules = ((valueOf("permanent_quota_rules") as Rule[]) ?? []).slice().sort((a, b) => a.minYears - b.minYears);
  const times = (valueOf("period_times") as Record<string, string>) ?? {};
  const weights = (valueOf("request_priority_weights") as Record<string, number>) ?? {};
  const gradeImp = (valueOf("grade_importance") as Record<string, number>) ?? {};
  const saveBtn = (k: string) => canEdit ? <button className="btn btn-sm btn-primary" disabled={!(k in drafts)} onClick={() => save(k)}>{tr("حفظ")}</button> : null;

  return (
    <div className="container-fluid p-3 p-lg-4" style={{ maxWidth: 900 }}>
      <PageHeader title={tr("إعدادات النظام")} subtitle={canEdit ? tr("تُطبّق على كل المدارس فوراً") : tr("عرض فقط — التعديل للمديرية")} />
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err}</Alert>

      <div className="card border-0 shadow-sm rounded-4 mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h2 className="h6 fw-bold mb-0">{tr("نصاب المعلم المثبّت حسب سنين الخدمة")}</h2>
            {saveBtn("permanent_quota_rules")}
          </div>
          <table className="table table-sm align-middle mb-2" style={{ maxWidth: 480 }}>
            <thead><tr><th>{tr("من (سنة خدمة)")}</th><th>{tr("النصاب الأسبوعي")}</th>{canEdit && <th></th>}</tr></thead>
            <tbody>
              {rules.map((r, i) => (
                <tr key={i}>
                  <td><input type="number" min={0} className="form-control form-control-sm" disabled={!canEdit || r.minYears === 0} value={r.minYears}
                    onChange={(e) => setDraft("permanent_quota_rules", rules.map((x, j) => j === i ? { ...x, minYears: Number(e.target.value) } : x))} aria-label={tr("من سنة")} /></td>
                  <td><input type="number" min={1} max={40} className="form-control form-control-sm" disabled={!canEdit} value={r.quota}
                    onChange={(e) => setDraft("permanent_quota_rules", rules.map((x, j) => j === i ? { ...x, quota: Number(e.target.value) } : x))} aria-label={tr("النصاب")} /></td>
                  {canEdit && <td>{r.minYears !== 0 && <button className="btn btn-sm btn-link text-danger" onClick={() => setDraft("permanent_quota_rules", rules.filter((_, j) => j !== i))}>{tr("حذف")}</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {canEdit && <button className="btn btn-sm btn-outline-secondary" onClick={() => setDraft("permanent_quota_rules", [...rules, { minYears: (rules.at(-1)?.minYears ?? 0) + 5, quota: 18 }])}>{tr("+ شريحة")}</button>}
          <p className="small text-secondary mt-2 mb-0">{tr("تنطبق أعلى شريحة لا تتجاوز سنين خدمة المعلم. المعلم الوكيل نصابه = ساعات تكليفه.")}</p>
        </div>
      </div>

      <div className="card border-0 shadow-sm rounded-4 mb-3">
        <div className="card-body row g-3 align-items-end">
          <div className="col-md-5">
            <label className="form-label small fw-semibold">{tr("أجر الحصة للوكيل (ل.س) — للعرض فقط")}</label>
            <input type="number" min={0} className="form-control" disabled={!canEdit} value={Number(valueOf("contract_lesson_rate"))} onChange={(e) => setDraft("contract_lesson_rate", Number(e.target.value))} />
          </div>
          <div className="col-md-2">{saveBtn("contract_lesson_rate")}</div>
          <div className="col-md-5">
            <label className="form-label small fw-semibold">{tr("سماحية التأخير (دقيقة)")}</label>
            <div className="d-flex gap-2">
              <input type="number" min={0} max={120} className="form-control" disabled={!canEdit} value={Number(valueOf("late_tolerance_minutes"))} onChange={(e) => setDraft("late_tolerance_minutes", Number(e.target.value))} />
              {saveBtn("late_tolerance_minutes")}
            </div>
          </div>
        </div>
      </div>

      <div className="card border-0 shadow-sm rounded-4 mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h2 className="h6 fw-bold mb-0">{tr("أوزان أولوية طلبات المدارس")}</h2>
            {saveBtn("request_priority_weights")}
          </div>
          <div className="row g-2">
            {([["severity", tr("الخطورة")], ["affected", tr("عدد المتأثرين")], ["waiting", tr("مدة الانتظار")], ["fragility", tr("هشاشة المدرسة")], ["repetition", tr("تكرار الطلب")], ["level", tr("أهمية الصف المتأثر")]] as const).map(([k, label]) => (
              <div className="col-6 col-md" key={k}>
                <label className="form-label small mb-0">{label}</label>
                <input type="number" min={0} max={1} step={0.05} className="form-control form-control-sm" disabled={!canEdit}
                  value={weights[k] ?? 0} onChange={(e) => setDraft("request_priority_weights", { ...weights, [k]: Number(e.target.value) })} />
              </div>
            ))}
          </div>
          <h3 className="h6 fw-bold mt-3 mb-1">{tr("الأهمية التعليمية لكل صف")}</h3>
          <div className="d-flex justify-content-between align-items-center mb-1">
            <span className="small text-secondary">{tr("من 0 إلى 1؛ سنة الشهادة (12) الأعلى. تُستخدم لما تحدد المدرسة الصفوف المتأثرة بالطلب.")}</span>
            {saveBtn("grade_importance")}
          </div>
          <div className="row g-2 mb-2">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((g) => (
              <div className="col-4 col-md-2" key={g}>
                <label className="form-label small mb-0">{tr("الصف")} {g}</label>
                <input type="number" min={0} max={1} step={0.05} className="form-control form-control-sm" disabled={!canEdit}
                  value={gradeImp[String(g)] ?? 0} onChange={(e) => setDraft("grade_importance", { ...gradeImp, [String(g)]: Number(e.target.value) })} />
              </div>
            ))}
          </div>
          <p className="small text-secondary mt-2 mb-3">{tr("تُطبَّع الأوزان تلقائياً (لا يلزم أن يكون مجموعها 1). الدرجة أداة ترتيب فقط ولا تقبل أو ترفض أي طلب.")}</p>
          <div className="row g-3 align-items-end">
            <div className="col-md-5">
              <label className="form-label small fw-semibold">{tr("يُعتبر الطلب متأخراً بعد (يوم)")}</label>
              <div className="d-flex gap-2">
                <input type="number" min={1} max={60} className="form-control" disabled={!canEdit} value={Number(valueOf("request_overdue_days"))} onChange={(e) => setDraft("request_overdue_days", Number(e.target.value))} />
                {saveBtn("request_overdue_days")}
              </div>
            </div>
            <div className="col-md-5">
              <label className="form-label small fw-semibold">{tr("حد تطابق الوجه (0.2 – 0.9)")}</label>
              <div className="d-flex gap-2">
                <input type="number" min={0.2} max={0.9} step={0.01} className="form-control" disabled={!canEdit} value={Number(valueOf("face_match_threshold"))} onChange={(e) => setDraft("face_match_threshold", Number(e.target.value))} />
                {saveBtn("face_match_threshold")}
              </div>
            </div>
          </div>
        </div>
      </div>

      {canEdit && <FaceCalibrationPanel canEdit={canEdit} onApplied={() => settings.reload()} />}

      {(() => {
        const pr = (valueOf("promotion_rules") as Record<string, unknown>) ?? {};
        const setPr = (k: string, v: unknown) => setDraft("promotion_rules", { ...pr, [k]: v });
        const w = (pr.term_weights as number[]) ?? [0.5, 0.5];
        const num = (k: string, label: string, min: number, max: number, step = 1) => (
          <div className="col-6 col-md-4" key={k}>
            <label className="form-label small mb-0">{label}</label>
            <input type="number" min={min} max={max} step={step} className="form-control form-control-sm" disabled={!canEdit}
              value={Number(pr[k] ?? 0)} onChange={(e) => setPr(k, Number(e.target.value))} />
          </div>
        );
        return (
          <div className="card border-0 shadow-sm rounded-4 mb-3">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h2 className="h6 fw-bold mb-0">{tr("شروط النجاح والترفيع")}</h2>
                {saveBtn("promotion_rules")}
              </div>
              <div className="row g-2">
                {num("pass_mark", tr("علامة نجاح المادة"), 0, 100)}
                {num("min_average", tr("المعدل الأدنى للنجاح"), 0, 100)}
                {num("max_failed_subjects", tr("أقصى عدد مواد راسبة مع النجاح"), 0, 20)}
                {num("max_repeats_per_stage", tr("مرات الإعادة بالحلقة قبل النقل"), 0, 5)}
                {num("section_capacity", tr("طاقة الشعبة الافتراضية"), 1, 60)}
                <div className="col-6 col-md-4">
                  <label className="form-label small mb-0">{tr("وزن الفصل الأول / الثاني")}</label>
                  <div className="d-flex gap-1">
                    {[0, 1].map((i) => <input key={i} type="number" min={0} max={1} step={0.05} className="form-control form-control-sm" disabled={!canEdit}
                      value={w[i] ?? 0.5} onChange={(e) => setPr("term_weights", w.map((x, j) => (j === i ? Number(e.target.value) : x)))} aria-label={tr("وزن الفصل {{v0}}", { v0: i + 1 })} />)}
                  </div>
                </div>
                <div className="col-12">
                  <label className="form-label small mb-0">{tr("صفوف بترفيع تلقائي (مفصولة بفواصل، مثلاً 1,2,3)")}</label>
                  <input className="form-control form-control-sm" disabled={!canEdit} value={((pr.auto_promote_grades as number[]) ?? []).join(",")}
                    onChange={(e) => setPr("auto_promote_grades", e.target.value.split(",").map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x > 0))} />
                </div>
              </div>
              <p className="small text-secondary mt-2 mb-0">{tr("القيم الحالية مثال؛ تُضبط حسب تعليمات وزارة التربية لكل عام. صف البكالوريا لا يتبع هذه الشروط بل نتيجة الشهادة الثانوية (مع الدورة التكميلية).")}</p>
            </div>
          </div>
        );
      })()}

      {([
        ["school_performance_weights", tr("أوزان مؤشر أداء المدرسة"), [["attendance", tr("الحضور")], ["quota", tr("إنجاز النصاب")], ["requests", tr("سرعة معالجة الطلبات")], ["results", tr("مستوى المحصّلات")]]],
        ["school_need_weights", tr("أوزان مؤشر الاحتياج المركّب"), [["shortage", tr("نقص الكادر")], ["absence", tr("الغياب")], ["overdue", tr("الطلبات المتأخرة")], ["decline", tr("تراجع النتائج")]]],
      ] as const).map(([key, title, fields]) => {
        const w = (valueOf(key) as Record<string, number>) ?? {};
        return (
          <div className="card border-0 shadow-sm rounded-4 mb-3" key={key}>
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h2 className="h6 fw-bold mb-0">{title}</h2>
                {saveBtn(key)}
              </div>
              <div className="row g-2">
                {fields.map(([k, label]) => (
                  <div className="col-6 col-md" key={k}>
                    <label className="form-label small mb-0">{label}</label>
                    <input type="number" min={0} max={1} step={0.05} className="form-control form-control-sm" disabled={!canEdit}
                      value={w[k] ?? 0} onChange={(e) => setDraft(key, { ...w, [k]: Number(e.target.value) })} />
                  </div>
                ))}
              </div>
              <p className="small text-secondary mt-2 mb-0">{tr("تُطبَّع الأوزان تلقائياً. المؤشر لدعم القرار فقط (صفحة التحليلات الذكية).")}</p>
            </div>
          </div>
        );
      })}

      <div className="card border-0 shadow-sm rounded-4">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h2 className="h6 fw-bold mb-0">{tr("أوقات الحصص — مدة الحصة")} {Number(valueOf("lesson_duration_minutes"))} {tr("دقيقة")}</h2>
            {saveBtn("period_times")}
          </div>
          <div className="row g-2">
            {Object.keys(times).sort((a, b) => Number(a) - Number(b)).map((p) => (
              <div className="col-4 col-md-2" key={p}>
                <label className="form-label small mb-0">{tr("الحصة")} {p}</label>
                <input type="time" className="form-control form-control-sm" disabled={!canEdit} value={times[p]} onChange={(e) => setDraft("period_times", { ...times, [p]: e.target.value })} />
              </div>
            ))}
          </div>
          <p className="small text-secondary mt-2 mb-0">{tr("تغيير الأوقات يطبّق على الحصص الجديدة فقط. تغيير مدة الحصة غير متاح من الواجهة لأنه يتطلب إعادة توليد البرامج.")}</p>
        </div>
      </div>
    </div>
  );
}

export default SettingsPage;
