import type React from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useApi } from "../hooks/useApi";
import { SchoolScopeContext } from "../context/SchoolScope";
import { Loading } from "../components/ui";
import { STAGE_LABELS } from "../config/labels";
import StaffPage from "./StaffPage";
import StudentsPage from "./StudentsPage";
import AttendancePage from "./AttendancePage";
import TimetablePage from "./TimetablePage";
import QuotaPage from "./QuotaPage";
import GradesPage from "./GradesPage";

import { tr } from "../i18n";
// The directorate works inside one school at a time: the school pages are tabs of that school, not top-level pages.
const TABS: { key: string; label: string; icon: string; element: () => React.ReactElement }[] = [
  { key: "staff", label: tr("الكادر"), icon: "bi-people", element: () => <StaffPage /> },
  { key: "students", label: tr("الصفوف والطلاب"), icon: "bi-mortarboard", element: () => <StudentsPage /> },
  { key: "attendance", label: tr("الحضور والدوام"), icon: "bi-person-check", element: () => <AttendancePage /> },
  { key: "timetable", label: tr("جدول الحصص"), icon: "bi-calendar3", element: () => <TimetablePage /> },
  { key: "quota", label: tr("النصاب والحصص"), icon: "bi-speedometer2", element: () => <QuotaPage /> },
  { key: "grades", label: tr("المحصّلات"), icon: "bi-journal-check", element: () => <GradesPage /> },
];

interface School { id: number; name: string; stage: number; employees_count: number; students_count: number }

export default function SchoolWorkspace() {
  const { schoolId, tab } = useParams();
  const id = Number(schoolId);
  const schools = useApi<School[]>("/schools");
  const current = TABS.find((t) => t.key === tab);
  if (!current) return <Navigate to={`/schools/${schoolId}/staff`} replace />;
  const school = schools.data?.find((s) => Number(s.id) === id);

  return (
    <SchoolScopeContext.Provider value={id}>
      <div className="school-workspace-head px-3 px-lg-4 pt-3">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <Link to="/schools" className="btn btn-sm btn-outline-secondary"><i className="bi bi-arrow-right back-icon ms-1"></i>{tr("كل المدارس")}</Link>
          {schools.loading && !schools.data ? <Loading /> : (
            <h1 className="h5 fw-bold mb-0">
              <i className="bi bi-building ms-1"></i>{school ? school.name : tr("مدرسة غير موجودة ضمن مديريتك")}
              {school && <span className="small text-secondary fw-normal me-2">{STAGE_LABELS[school.stage]} · {school.employees_count} {tr("موظفاً ·")} {school.students_count} {tr("طالباً")}</span>}
            </h1>
          )}
        </div>
        <ul className="nav nav-tabs">
          {TABS.map((t) => (
            <li className="nav-item" key={t.key}>
              <Link to={`/schools/${id}/${t.key}`} className={`nav-link ${t.key === tab ? "active" : ""}`}>
                <i className={`bi ${t.icon} ms-1`}></i>{t.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {school ? <div key={`${id}-${tab}`}>{current.element()}</div> : null}
    </SchoolScopeContext.Provider>
  );
}
