export type Role =
  | "MINISTRY_ADMIN"
  | "DIRECTORATE_ADMIN"
  | "SCHOOL_PRINCIPAL"
  | "SCHOOL_DEPUTY"
  | "TEACHER"
  | "SUPERVISOR";

export type DirectorateTitle = "DIRECTOR" | "DEPUTY_DIRECTOR" | "PLANNING" | "ADMIN_AFFAIRS" | "BUILDINGS";

export const directorateTitleLabels: Record<DirectorateTitle, string> = {
  DIRECTOR: "مدير التربية",
  DEPUTY_DIRECTOR: "معاون مدير التربية",
  PLANNING: "رئيس دائرة التخطيط والإحصاء",
  ADMIN_AFFAIRS: "رئيس دائرة الشؤون الإدارية والكوادر",
  BUILDINGS: "رئيس دائرة الأبنية والصيانة",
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
  MINISTRY_ADMIN: "مسؤول الوزارة",
  DIRECTORATE_ADMIN: "مسؤول مديرية التربية",
  SCHOOL_PRINCIPAL: "مدير المدرسة",
  SCHOOL_DEPUTY: "نائب مدير المدرسة",
  TEACHER: "معلم",
  SUPERVISOR: "موجّه",
};
