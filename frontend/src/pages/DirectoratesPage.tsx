import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApi } from "../hooks/useApi";
import { apiFetch } from "../services/api";
import { Alert, Loading, PageHeader } from "../components/ui";
import { STAGE_LABELS } from "../config/labels";
import SchoolsPage from "./SchoolsPage";

// The ministry works through directorates: it picks a directorate and sees that directorate's aggregated figures and schools.
// Only aggregated numbers are shown — the ministry never sees information about individuals.

interface Agg {
  schools: number; students: number; teachers: number; staff: number; attendanceRate: number | null; quotaCompletion: number | null;
  requestsOpen: number; requestsOverdue: number; outages: number; staffShortage: number; resultsSubmitted: number; resultsDue: number;
}
interface SchoolRow {
  schoolId: number; schoolName: string; stage: number; directorateId: number; students: number; teachers: number; staff: number;
  attendanceRate: number | null; quotaCompletion: number | null; requestsOpen: number; requestsOverdue: number; staffShortage: number;
}
interface Central {
  period: { from: string; to: string };
  directorates: (Agg & { directorateId: number; directorateName: string })[];
  schools: SchoolRow[];
}
interface Directorate { id: number; name: string; phone: string | null }

const pct = (x: number | null | undefined) => (x == null ? "—" : `${x}%`);
const monthStart = () => new Date().toISOString().slice(0, 8) + "01";
const today = () => new Date().toISOString().slice(0, 10);

// The aggregated figures take a few seconds to compute, so they are kept for two minutes and shared by the list and the detail page.
let cache: { at: number; key: string; data: Central } | null = null;

function useCentral() {
  const key = `${monthStart()}|${today()}`;
  const fresh = cache && cache.key === key && Date.now() - cache.at < 120_000 ? cache.data : null;
  const [data, setData] = useState<Central | null>(fresh);
  const [error, setError] = useState("");
  useEffect(() => {
    if (fresh) return;
    let alive = true;
    apiFetch<{ data: Central }>(`/dashboard/indicators?from=${monthStart()}&to=${today()}`)
      .then((r) => { cache = { at: Date.now(), key, data: r.data }; if (alive) setData(r.data); })
      .catch((e) => { if (alive) setError((e as Error).message); });
    return () => { alive = false; };
  }, [key, fresh]);
  return { data, loading: !data && !error, error };
}

function useDirectorates() {
  const central = useCentral();
  const info = useApi<Directorate[]>("/schools/directorates");
  return { central, info };
}

function Kpi({ icon, value, label, tone }: { icon: string; value: string | number; label: string; tone?: "warn" }) {
  return (
    <div className="col-6 col-md-3">
      <div className="kpi-card p-3 h-100">
        <div className="d-flex align-items-center gap-3">
          <span className="kpi-icon"><i className={`bi ${icon}`}></i></span>
          <div>
            <div className={`kpi-value ${tone === "warn" ? "text-danger" : ""}`}>{value}</div>
            <div className="kpi-label">{label}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function List() {
  const { central, info } = useDirectorates();
  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader title="المديريات" subtitle="اختر مديرية لعرض معلوماتها ومدارسها — أرقام مجمّعة لهذا الشهر" />
      <Alert kind="danger">{central.error || info.error}</Alert>
      {central.loading && !central.data ? <Loading /> : (
        <div className="row g-3">
          {central.data?.directorates.map((d) => {
            const meta = info.data?.find((x) => Number(x.id) === Number(d.directorateId));
            return (
              <div className="col-lg-6" key={d.directorateId}>
                <Link to={`/directorates/${d.directorateId}`} className="text-decoration-none text-reset">
                  <div className="card border-0 shadow-sm rounded-4 h-100 directorate-card">
                    <div className="card-body">
                      <div className="d-flex justify-content-between align-items-start mb-3">
                        <div>
                          <h2 className="h5 fw-bold mb-1"><i className="bi bi-diagram-3 ms-1"></i>{d.directorateName}</h2>
                          {meta?.phone && <div className="small text-secondary" dir="ltr">{meta.phone}</div>}
                        </div>
                        <span className="badge text-bg-light border">{d.schools} مدارس</span>
                      </div>
                      <div className="row g-2 text-center">
                        <div className="col-3"><div className="fw-bold">{d.students}</div><div className="small text-secondary">طالب</div></div>
                        <div className="col-3"><div className="fw-bold">{d.teachers}</div><div className="small text-secondary">معلم</div></div>
                        <div className="col-3"><div className="fw-bold">{pct(d.attendanceRate)}</div><div className="small text-secondary">الحضور</div></div>
                        <div className="col-3"><div className="fw-bold">{pct(d.quotaCompletion)}</div><div className="small text-secondary">النصاب</div></div>
                      </div>
                      <div className="d-flex gap-2 mt-3 small">
                        <span className="badge text-bg-info">طلبات مفتوحة: {d.requestsOpen}</span>
                        {d.requestsOverdue > 0 && <span className="badge text-bg-danger">متأخرة: {d.requestsOverdue}</span>}
                        {d.staffShortage > 0 && <span className="badge text-bg-warning">نقص كادر: {d.staffShortage}</span>}
                      </div>
                    </div>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Detail({ id }: { id: number }) {
  const { central, info } = useDirectorates();
  const d = central.data?.directorates.find((x) => Number(x.directorateId) === id);
  const meta = info.data?.find((x) => Number(x.id) === id);
  const schools = (central.data?.schools ?? []).filter((s) => Number(s.directorateId) === id);

  return (
    <div className="container-fluid p-3 p-lg-4">
      <div className="mb-2"><Link to="/directorates" className="btn btn-sm btn-outline-secondary"><i className="bi bi-arrow-right ms-1"></i>كل المديريات</Link></div>
      <PageHeader title={meta?.name ?? d?.directorateName ?? "مديرية"} subtitle={meta?.phone ? `هاتف المديرية: ${meta.phone}` : "معلومات المديرية ومدارسها — أرقام مجمّعة لهذا الشهر"} />
      <Alert kind="danger">{central.error || info.error}</Alert>
      {central.loading && !central.data ? <Loading /> : !d ? <p className="text-secondary">المديرية غير موجودة.</p> : (
        <>
          <div className="row g-3 mb-4">
            <Kpi icon="bi-building" value={d.schools} label="مدرسة" />
            <Kpi icon="bi-mortarboard" value={d.students} label="طالب" />
            <Kpi icon="bi-person-workspace" value={d.teachers} label={`معلم (+ ${d.staff} إداري)`} />
            <Kpi icon="bi-person-check" value={pct(d.attendanceRate)} label="نسبة الحضور" />
            <Kpi icon="bi-speedometer2" value={pct(d.quotaCompletion)} label="إنجاز النصاب" />
            <Kpi icon="bi-inbox" value={d.requestsOpen} label="طلبات مفتوحة" />
            <Kpi icon="bi-alarm" value={d.requestsOverdue} label="طلبات متأخرة" tone={d.requestsOverdue > 0 ? "warn" : undefined} />
            <Kpi icon="bi-journal-check" value={`${d.resultsSubmitted}/${d.resultsDue}`} label="محصّلات مرفوعة" />
          </div>

          <div className="card border-0 shadow-sm rounded-4 mb-4">
            <div className="card-body">
              <h2 className="h6 fw-bold">مقارنة مدارس المديرية</h2>
              <div className="table-responsive">
                <table className="table table-sm align-middle mb-0">
                  <thead className="table-light">
                    <tr><th>المدرسة</th><th>الحلقة</th><th>الطلاب</th><th>المعلمون</th><th>الحضور</th><th>النصاب</th><th>طلبات مفتوحة</th><th>نقص كادر</th></tr>
                  </thead>
                  <tbody>
                    {schools.map((s) => (
                      <tr key={s.schoolId}>
                        <td className="fw-semibold">{s.schoolName}</td><td>{STAGE_LABELS[s.stage]}</td><td>{s.students}</td><td>{s.teachers}</td>
                        <td>{pct(s.attendanceRate)}</td><td>{pct(s.quotaCompletion)}</td>
                        <td>{s.requestsOpen}{s.requestsOverdue > 0 && <span className="badge text-bg-danger me-1">{s.requestsOverdue} متأخر</span>}</td>
                        <td>{s.staffShortage}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <SchoolsPage fixedDirectorateId={id} />
        </>
      )}
    </div>
  );
}

export default function DirectoratesPage() {
  const { directorateId } = useParams();
  return directorateId ? <Detail id={Number(directorateId)} /> : <List />;
}
