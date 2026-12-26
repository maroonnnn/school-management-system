import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../hooks/useApi";
import { apiFetch } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { Alert, Field, Loading, PageHeader } from "../components/ui";
import { STAGE_LABELS } from "../config/labels";

import { tr } from "../i18n";
interface School {
  id: number;
  name: string;
  school_code: string | null;
  address: string | null;
  phone: string | null;
  stage: number;
  is_active: boolean;
  directorate_id: number;
  directorate_name: string;
  employees_count: number;
  students_count: number;
}

const empty = { name: "", schoolCode: "", address: "", phone: "", stage: "", directorateId: "", isActive: true };

// FR-DATA-01
function SchoolsPage({ fixedDirectorateId }: { fixedDirectorateId?: number } = {}) {
  const { user } = useAuth();
  const isMinistry = user?.role === "MINISTRY_ADMIN";
  const all = useApi<School[]>("/schools");
  const { loading, error, reload } = all;
  // inside a directorate page (ministry) only that directorate's schools are shown and new schools belong to it
  const data = fixedDirectorateId ? all.data?.filter((s) => Number(s.directorate_id) === fixedDirectorateId) : all.data;
  const directorates = useApi<{ id: number; name: string }[]>(isMinistry ? "/schools/directorates" : null);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [msg, setMsg] = useState({ ok: "", err: "" });
  const [saving, setSaving] = useState(false);

  function startEdit(s: School) {
    setForm({
      name: s.name, schoolCode: s.school_code ?? "", address: s.address ?? "", phone: s.phone ?? "",
      stage: String(s.stage), directorateId: String(s.directorate_id), isActive: s.is_active,
    });
    setEditingId(s.id);
    setShowForm(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg({ ok: "", err: "" });
    try {
      const body = JSON.stringify({ ...form, stage: Number(form.stage), directorateId: fixedDirectorateId ?? (form.directorateId ? Number(form.directorateId) : undefined) });
      const r = await apiFetch<{ message: string }>(editingId ? `/schools/${editingId}` : "/schools", {
        method: editingId ? "PUT" : "POST",
        body,
      });
      setMsg({ ok: r.message, err: "" });
      setForm(empty);
      setEditingId(null);
      setShowForm(false);
      reload();
    } catch (err) {
      setMsg({ ok: "", err: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className={fixedDirectorateId ? "" : "container-fluid p-3 p-lg-4"}>
      <PageHeader
        title={fixedDirectorateId ? tr("إدارة مدارس المديرية") : tr("المدارس")}
        subtitle={fixedDirectorateId ? tr("إضافة المدارس وتعديلها") : tr("مدارس مديريتك")}
        actions={
          <button className="btn btn-primary" onClick={() => { setForm(empty); setEditingId(null); setShowForm((s) => !s); }}>
            <i className="bi bi-plus-lg ms-1"></i>{tr("مدرسة جديدة")}</button>
        }
      />
      <Alert kind="success">{msg.ok}</Alert>
      <Alert kind="danger">{msg.err || error}</Alert>

      {showForm && (
        <form className="card border-0 shadow-sm rounded-4 mb-4" onSubmit={save}>
          <div className="card-body row g-3">
            <h2 className="h6 fw-bold col-12 mb-0">{editingId ? tr("تعديل المدرسة") : tr("إضافة مدرسة")}</h2>
            <Field label={tr("اسم المدرسة *")}><input className="form-control" value={form.name} onChange={set("name")} required /></Field>
            <Field label={tr("رمز المدرسة")} col="col-md-3"><input className="form-control" value={form.schoolCode} onChange={set("schoolCode")} /></Field>
            <Field label={tr("الهاتف")} col="col-md-3"><input className="form-control" value={form.phone} onChange={set("phone")} /></Field>
            <Field label={tr("العنوان")}><input className="form-control" value={form.address} onChange={set("address")} /></Field>
            <Field label={tr("الحلقة *")} col="col-md-3">
              <select className="form-select" value={form.stage} onChange={set("stage")} required>
                <option value="">{tr("اختر...")}</option>
                {Object.entries(STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            {isMinistry && !fixedDirectorateId && (
              <Field label={tr("المديرية *")} col="col-md-3">
                <select className="form-select" value={form.directorateId} onChange={set("directorateId")} required>
                  <option value="">{tr("اختر...")}</option>
                  {directorates.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
            )}
            {editingId && (
              <div className="col-12 form-check ms-2">
                <input id="active" type="checkbox" className="form-check-input" checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                <label htmlFor="active" className="form-check-label">{tr("مدرسة فعّالة")}</label>
              </div>
            )}
            <div className="col-12 d-flex gap-2">
              <button className="btn btn-primary" disabled={saving}>{saving ? tr("جارٍ الحفظ...") : tr("حفظ")}</button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => setShowForm(false)}>{tr("إلغاء")}</button>
            </div>
          </div>
        </form>
      )}

      <div className="card border-0 shadow-sm rounded-4">
        {loading ? <Loading /> : (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light">
                <tr><th>{tr("المدرسة")}</th><th>{tr("الرمز")}</th><th>{tr("الحلقة")}</th><th>{tr("المديرية")}</th><th>{tr("الموظفون")}</th><th>{tr("الطلاب")}</th><th>{tr("الحالة")}</th><th></th></tr>
              </thead>
              <tbody>
                {data?.map((s) => (
                  <tr key={s.id}>
                    <td className="fw-semibold">{s.name}<div className="small text-secondary">{s.address}</div></td>
                    <td>{s.school_code}</td>
                    <td>{STAGE_LABELS[s.stage]}</td>
                    <td>{s.directorate_name}</td>
                    <td>{s.employees_count}</td>
                    <td>{s.students_count}</td>
                    <td>{s.is_active ? <span className="badge text-bg-success">{tr("فعّالة")}</span> : <span className="badge text-bg-secondary">{tr("موقوفة")}</span>}</td>
                    <td className="text-nowrap">
                      {user?.role === "DIRECTORATE_ADMIN" && <Link className="btn btn-sm btn-primary ms-1" to={`/schools/${s.id}/staff`}>{tr("فتح المدرسة")}</Link>}
                      <button className="btn btn-sm btn-outline-primary" onClick={() => startEdit(s)}>{tr("تعديل")}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default SchoolsPage;
