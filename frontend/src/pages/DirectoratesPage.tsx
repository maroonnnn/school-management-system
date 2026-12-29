import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApi } from "../hooks/useApi";
import { apiFetch } from "../services/api";
import { Alert, Loading, PageHeader } from "../components/ui";

import { tr } from "../i18n";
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
  // `fresh` covers the race where the cache fills (and the effect is re-run and cancelled) before this fetch answers
  const value = data ?? fresh;
  return { data: value, loading: !value && !error, error };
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
      <PageHeader title={tr("المديريات")} subtitle={tr("اختر مديرية لعرض مؤشراتها — أرقام مجمّعة لهذا الشهر")} />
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
                        <span className="badge text-bg-light border">{d.schools} {tr("مدارس")}</span>
                      </div>
                      <div className="row g-2 text-center">
                        <div className="col-3"><div className="fw-bold">{d.students}</div><div className="small text-secondary">{tr("طالب")}</div></div>
                        <div className="col-3"><div className="fw-bold">{d.teachers}</div><div className="small text-secondary">{tr("معلم")}</div></div>
                        <div className="col-3"><div className="fw-bold">{pct(d.attendanceRate)}</div><div className="small text-secondary">{tr("الحضور")}</div></div>
                        <div className="col-3"><div className="fw-bold">{pct(d.quotaCompletion)}</div><div className="small text-secondary">{tr("النصاب")}</div></div>
                      </div>
                      <div className="d-flex gap-2 mt-3 small">
                        <span className="badge text-bg-info">{tr("طلبات مفتوحة:")} {d.requestsOpen}</span>
                        {d.requestsOverdue > 0 && <span className="badge text-bg-danger">{tr("متأخرة:")} {d.requestsOverdue}</span>}
                        {d.staffShortage > 0 && <span className="badge text-bg-warning">{tr("نقص كادر:")} {d.staffShortage}</span>}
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

  return (
    <div className="container-fluid p-3 p-lg-4">
      <div className="mb-2"><Link to="/directorates" className="btn btn-sm btn-outline-secondary"><i className="bi bi-arrow-right back-icon ms-1"></i>{tr("كل المديريات")}</Link></div>
      <PageHeader title={meta?.name ?? d?.directorateName ?? tr("مديرية")} subtitle={meta?.phone ? tr("هاتف المديرية: {{v0}}", { v0: meta.phone }) : tr("مؤشرات المديرية — أرقام مجمّعة لهذا الشهر")} />
      <Alert kind="danger">{central.error || info.error}</Alert>
      {central.loading && !central.data ? <Loading /> : !d ? <p className="text-secondary">{tr("المديرية غير موجودة.")}</p> : (
        <>
          <div className="row g-3 mb-4">
            <Kpi icon="bi-building" value={d.schools} label={tr("مدرسة")} />
            <Kpi icon="bi-mortarboard" value={d.students} label={tr("طالب")} />
            <Kpi icon="bi-person-workspace" value={d.teachers} label={tr("معلم (+ {{v0}} إداري)", { v0: d.staff })} />
            <Kpi icon="bi-person-check" value={pct(d.attendanceRate)} label={tr("نسبة الحضور")} />
            <Kpi icon="bi-speedometer2" value={pct(d.quotaCompletion)} label={tr("إنجاز النصاب")} />
            <Kpi icon="bi-inbox" value={d.requestsOpen} label={tr("طلبات مفتوحة")} />
            <Kpi icon="bi-alarm" value={d.requestsOverdue} label={tr("طلبات متأخرة")} tone={d.requestsOverdue > 0 ? "warn" : undefined} />
            <Kpi icon="bi-journal-check" value={`${d.resultsSubmitted}/${d.resultsDue}`} label={tr("محصّلات مرفوعة")} />
          </div>

          <p className="small text-secondary">{tr("الوزارة ترى مؤشرات المديرية مجمّعة فقط؛ إدارة المدارس وتفاصيلها من صلاحيات المديرية.")}</p>
        </>
      )}
    </div>
  );
}

export default function DirectoratesPage() {
  const { directorateId } = useParams();
  return directorateId ? <Detail id={Number(directorateId)} /> : <List />;
}
