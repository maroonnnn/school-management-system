import { useState, type FormEvent } from "react";
import { useScopedSchool } from "../context/SchoolScope";
import { useApi } from "../hooks/useApi";
import { ApiError, apiFetch } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { Alert, DuplicateWarning, Field, Loading, PageHeader, SchoolPicker } from "../components/ui";
import { EMPLOYMENT_LABELS } from "../config/labels";

import { tr } from "../i18n";
interface Employee {
  id: number;
  employee_number: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  hire_date: string | null;
  position_type: "TEACHER" | "PRINCIPAL" | "DEPUTY" | "ADMINISTRATIVE" | "SUPERVISOR";
  weekly_quota_units: string | null;
  specialization: string | null;
  qualification: string | null;
  years_of_experience: number | null;
  employment_type: "PERMANENT" | "CONTRACT" | null;
  contract_weekly_hours: string | null;
  required_weekly_quota: string | null;
  years_of_service: number | null;
  schools_count: number;
  username: string | null;
}

const POSITION_LABELS: Record<string, string> = {
  TEACHER: tr("معلم"), PRINCIPAL: tr("مدير"), DEPUTY: tr("نائب مدير"), ADMINISTRATIVE: tr("إداري"), SUPERVISOR: tr("موجّه"),
};

const empty = {
  fullName: "", employeeNumber: "", phone: "", email: "", hireDate: "", position: "TEACHER",
  specialization: "", qualification: "", yearsOfExperience: "0",
  employmentType: "PERMANENT", contractWeeklyHours: "", hoursAtSchool: "",
};

// FR-DATA-02 (teachers), FR-DATA-03 (admin staff — principal only), FR-DATA-06, FR-DATA-11.
// All staff are appointed by the directorate: it adds them here (school workspace); the principal edits his staff's
// details but adds no one. The deputy only reads.
function StaffPage() {
  const { user } = useAuth();
  const isPrincipal = user?.role === "SCHOOL_PRINCIPAL";
  const isDirectorate = user?.role === "DIRECTORATE_ADMIN";
  const canEdit = isPrincipal || isDirectorate;
  const blank = empty;
  const canEditRow = (e: Employee) => canEdit && e.position_type !== "PRINCIPAL";
  const scopedSchool = useScopedSchool();
  const [schoolId, setSchoolId] = useState<number | null>(scopedSchool ?? user?.schoolId ?? null);
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const { data, loading, error, reload } = useApi<Employee[]>(schoolId ? `/employees?schoolId=${schoolId}` : null);
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [duplicates, setDuplicates] = useState<Employee[] | null>(null);
  const [msg, setMsg] = useState({ ok: "", err: "" });

  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  function startEdit(emp: Employee) {
    setForm({
      fullName: emp.full_name, employeeNumber: emp.employee_number, phone: emp.phone ?? "", email: emp.email ?? "",
      hireDate: emp.hire_date?.slice(0, 10) ?? "", position: emp.position_type,
      specialization: emp.specialization ?? "", qualification: emp.qualification ?? "",
      yearsOfExperience: String(emp.years_of_experience ?? 0),
      employmentType: emp.employment_type ?? "PERMANENT",
      contractWeeklyHours: emp.contract_weekly_hours ? String(Number(emp.contract_weekly_hours)) : "",
      hoursAtSchool: emp.employment_type === "CONTRACT" && emp.weekly_quota_units ? String(Number(emp.weekly_quota_units)) : "",
    });
    setEditingId(emp.id);
    setShowForm(true);
    setDuplicates(null);
  }

  async function save(confirmDuplicate = false) {
    setMsg({ ok: "", err: "" });
    try {
      const r = await apiFetch<{ message: string }>(editingId ? `/employees/${editingId}` : "/employees", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify({
          ...form, yearsOfExperience: Number(form.yearsOfExperience), confirmDuplicate, schoolId: isDirectorate ? schoolId : undefined,
          contractWeeklyHours: Number(form.contractWeeklyHours) || null,
          hoursAtSchool: Number(form.hoursAtSchool || form.contractWeeklyHours) || null,
        }),
      });
      setMsg({ ok: r.message, err: "" });
      setShowForm(false);
      setDuplicates(null);
      setForm(blank);
      setEditingId(null);
      reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && Array.isArray(err.body?.duplicates)) {
        setDuplicates(err.body.duplicates as Employee[]);
      } else {
        setMsg({ ok: "", err: (err as Error).message });
      }
    }
  }

  const rows = (data ?? []).filter(
    (e) => (filter === "ALL" || e.position_type === filter) &&
      (!search || e.full_name.includes(search) || e.employee_number.includes(search)),
  );

  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader
        title={tr("الكادر التدريسي والإداري")}
        subtitle={isPrincipal ? tr("تعديل بيانات كادر مدرستك — تعيين المعلمين والإداريين من المديرية") : isDirectorate ? tr("تعيين المعلمين والإداريين في المدرسة") : tr("عرض فقط")}
        actions={isDirectorate && schoolId && (
          <button className="btn btn-primary" onClick={() => { setForm(blank); setEditingId(null); setShowForm((s) => !s); setDuplicates(null); }}>
            <i className="bi bi-person-plus ms-1"></i>{tr("موظف جديد")}</button>
        )}
      />
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err || error}</Alert>

      {showForm && canEdit && (
        <form className="card border-0 shadow-sm rounded-4 mb-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save(); }}>
          <div className="card-body row g-3">
            <h2 className="h6 fw-bold col-12 mb-0">{editingId ? tr("تعديل الملف") : tr("إضافة موظف")}</h2>
            <Field label={tr("الاسم الكامل *")}><input className="form-control" value={form.fullName} onChange={set("fullName")} required /></Field>
            <Field label={tr("نوع الوظيفة *")} col="col-md-3">
              <select className="form-select" value={form.position} onChange={set("position")} disabled={!!editingId}>
                <option value="TEACHER">{tr("معلم")}</option>
                <option value="ADMINISTRATIVE">{tr("إداري")}</option>
                <option value="DEPUTY">{tr("نائب مدير")}</option>
                <option value="SUPERVISOR">{tr("موجّه")}</option>
              </select>
            </Field>
            <Field label={tr("الرقم الوظيفي")} col="col-md-3">
              <input className="form-control" value={form.employeeNumber} onChange={set("employeeNumber")} placeholder={tr("يُولّد تلقائياً")} />
            </Field>
            <Field label={tr("الهاتف")} col="col-md-3"><input className="form-control" value={form.phone} onChange={set("phone")} /></Field>
            <Field label={tr("البريد الإلكتروني")} col="col-md-3"><input type="email" className="form-control" value={form.email} onChange={set("email")} /></Field>
            <Field label={tr("تاريخ التعيين")} col="col-md-3"><input type="date" className="form-control" value={form.hireDate} onChange={set("hireDate")} /></Field>
            {form.position === "TEACHER" && (
              <>
                <Field label={tr("التخصص")} col="col-md-3"><input className="form-control" value={form.specialization} onChange={set("specialization")} /></Field>
                <Field label={tr("المؤهل العلمي")} col="col-md-4"><input className="form-control" value={form.qualification} onChange={set("qualification")} /></Field>
                <Field label={tr("سنوات الخبرة")} col="col-md-2"><input type="number" min={0} max={60} className="form-control" value={form.yearsOfExperience} onChange={set("yearsOfExperience")} /></Field>
                <Field label={tr("نوع التعيين *")} col="col-md-3">
                  <select className="form-select" value={form.employmentType} onChange={set("employmentType")}>
                    <option value="PERMANENT">{tr("مثبّت — النصاب حسب سنين الخدمة")}</option>
                    <option value="CONTRACT">{tr("وكيل — ساعات تكليف")}</option>
                  </select>
                </Field>
                {form.employmentType === "CONTRACT" && (
                  <>
                    <Field label={tr("ساعات التكليف الأسبوعية (كل المدارس) *")} col="col-md-3">
                      <input type="number" min={1} max={40} className="form-control" value={form.contractWeeklyHours} onChange={set("contractWeeklyHours")} required />
                    </Field>
                    <Field label={tr("منها في هذه المدرسة")} col="col-md-3">
                      <input type="number" min={1} max={40} className="form-control" value={form.hoursAtSchool} onChange={set("hoursAtSchool")} placeholder={tr("كلها")} />
                    </Field>
                  </>
                )}
              </>
            )}
            {duplicates && (
              <div className="col-12">
                <DuplicateWarning duplicates={duplicates} onConfirm={() => save(true)} onCancel={() => setDuplicates(null)} />
              </div>
            )}
            <div className="col-12 d-flex gap-2">
              <button className="btn btn-primary">{tr("حفظ")}</button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => setShowForm(false)}>{tr("إلغاء")}</button>
            </div>
          </div>
        </form>
      )}

      <div className="d-flex flex-wrap gap-2 mb-3">
        <SchoolPicker value={schoolId} onChange={setSchoolId} />
        <select className="form-select" style={{ maxWidth: 180 }} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={tr("نوع الوظيفة")}>
          <option value="ALL">{tr("كل الوظائف")}</option>
          {Object.entries(POSITION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input className="form-control" style={{ maxWidth: 260 }} placeholder={tr("بحث بالاسم أو الرقم...")} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="card border-0 shadow-sm rounded-4">
        {!schoolId ? <p className="text-secondary p-4 mb-0">{tr("اختر مدرسة لعرض كادرها.")}</p> : loading ? <Loading /> : (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light">
                <tr><th>{tr("الرقم")}</th><th>{tr("الاسم")}</th><th>{tr("الوظيفة")}</th><th>{tr("التعيين")}</th><th>{tr("التخصص")}</th><th>{tr("النصاب المطلوب")}</th><th>{tr("الهاتف")}</th><th>{tr("الحساب")}</th>{canEdit && <th></th>}</tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td className="text-secondary small">{e.employee_number}</td>
                    <td className="fw-semibold">{e.full_name}</td>
                    <td>{POSITION_LABELS[e.position_type]}</td>
                    <td>
                      {e.employment_type ? (
                        <span className={`badge ${e.employment_type === "CONTRACT" ? "text-bg-info" : "text-bg-light border"}`}>
                          {EMPLOYMENT_LABELS[e.employment_type]}{e.schools_count > 1 && tr(" · {{v0}} مدارس", { v0: e.schools_count })}
                        </span>
                      ) : "—"}
                    </td>
                    <td>{e.specialization ?? "—"}</td>
                    <td title={e.employment_type === "PERMANENT" ? tr("{{v0}} سنة خدمة", { v0: e.years_of_service }) : e.contract_weekly_hours ? tr("تكليف كلي {{v0}} ساعة", { v0: Number(e.contract_weekly_hours) }) : ""}>
                      {e.required_weekly_quota ? Number(e.required_weekly_quota) : "—"}
                    </td>
                    <td dir="ltr" className="text-end">{e.phone}</td>
                    <td>{e.username ? <span className="badge text-bg-light border">{e.username}</span> : <span className="text-secondary small">{tr("لا يوجد")}</span>}</td>
                    {canEdit && (
                      <td>{canEditRow(e) && <button className="btn btn-sm btn-outline-primary" onClick={() => startEdit(e)}>{tr("تعديل")}</button>}</td>
                    )}
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={9} className="text-center text-secondary py-4">{tr("لا توجد نتائج")}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default StaffPage;
