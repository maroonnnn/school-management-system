import { tr } from "../i18n";
export type Role =
  | "MINISTRY_ADMIN"
  | "DIRECTORATE_ADMIN"
  | "SCHOOL_PRINCIPAL"
  | "SCHOOL_DEPUTY"
  | "TEACHER"
  | "SUPERVISOR";

export type DirectorateTitle = "DIRECTOR" | "DEPUTY_DIRECTOR" | "PLANNING" | "ADMIN_AFFAIRS" | "BUILDINGS";

export const directorateTitleLabels: Record<DirectorateTitle, string> = {
  DIRECTOR: tr("مدير التربية"),
  DEPUTY_DIRECTOR: tr("معاون مدير التربية"),
  PLANNING: tr("رئيس دائرة التخطيط والإحصاء"),
  ADMIN_AFFAIRS: tr("رئيس دائرة الشؤون الإدارية والكوادر"),
  BUILDINGS: tr("رئيس دائرة الأبنية والصيانة"),
};

/** Departments a request can be referred to. */
export const DEPARTMENT_TITLES: DirectorateTitle[] = ["BUILDINGS", "ADMIN_AFFAIRS", "PLANNING"];

/** The label shown for a signed-in user: directorate accounts show their job title. */
export function userRoleLabel(u: { role: Role; directorateTitle?: DirectorateTitle | null }): string {
  return u.role === "DIRECTORATE_ADMIN" && u.directorateTitle ? directorateTitleLabels[u.directorateTitle] : roleLabels[u.role];
}

export interface AuthUser {
  id: number;
  fullName: string;
  username: string;
  role: Role;
  employeeNumber: string | null;
  /** Directorate accounts only: the job title inside the directorate. */
  directorateTitle?: DirectorateTitle | null;
  schoolId: number | null;
  directorateId: number | null;
}

export const roleLabels: Record<Role, string> = {
  MINISTRY_ADMIN: tr("مسؤول الوزارة"),
  DIRECTORATE_ADMIN: tr("مسؤول مديرية التربية"),
  SCHOOL_PRINCIPAL: tr("مدير المدرسة"),
  SCHOOL_DEPUTY: tr("نائب مدير المدرسة"),
  TEACHER: tr("معلم"),
  SUPERVISOR: tr("موجّه"),
};
