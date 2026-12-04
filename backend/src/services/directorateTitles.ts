// Job titles inside a directorate. All of them hold the DIRECTORATE_ADMIN role; the title narrows what a department head can reach.
export const DIRECTORATE_TITLES = ["DIRECTOR", "DEPUTY_DIRECTOR", "PLANNING", "ADMIN_AFFAIRS", "BUILDINGS"] as const;
export type DirectorateTitle = (typeof DIRECTORATE_TITLES)[number];

export const TITLE_LABELS: Record<DirectorateTitle, string> = {
  DIRECTOR: "مدير التربية",
  DEPUTY_DIRECTOR: "معاون مدير التربية",
  PLANNING: "رئيس دائرة التخطيط والإحصاء",
  ADMIN_AFFAIRS: "رئيس دائرة الشؤون الإدارية والكوادر",
  BUILDINGS: "رئيس دائرة الأبنية والصيانة",
};

/** Departments a request can be referred to (the director refers; the head of that department handles it). */
export const DEPARTMENTS = ["BUILDINGS", "ADMIN_AFFAIRS", "PLANNING"] as const;

/** Suggested department per request type (shown as the default in the referral list). */
export const DEFAULT_DEPARTMENT: Record<string, DirectorateTitle> = {
  MAINTENANCE: "BUILDINGS", FURNITURE: "BUILDINGS",
  TEACHERS: "ADMIN_AFFAIRS", TEACHER_ACCOUNT: "ADMIN_AFFAIRS",
  TEXTBOOKS: "PLANNING", COMPUTERS: "PLANNING",
};

export const isDirectorateTitle = (v: unknown): v is DirectorateTitle => DIRECTORATE_TITLES.includes(v as DirectorateTitle);
export const isDepartmentHead = (t: string | null | undefined) => t === "PLANNING" || t === "ADMIN_AFFAIRS" || t === "BUILDINGS";

/** Request actions a department head may perform (execution only; the decision stays with the director). */
export const HEAD_ACTIONS = ["start", "complete"];

/**
 * What a department head may call. Everything else is 403, whatever the route says; the director and the deputy director are not restricted.
 * `path` is the URL after /api, without the query string.
 */
export function headAllows(title: DirectorateTitle, method: string, path: string): boolean {
  const get = method === "GET";
  if (path.startsWith("/auth")) return true;
  if (path.startsWith("/requests")) {
    if (get) return true;
    if (method === "POST" && /^\/requests\/\d+\/comments$/.test(path)) return true;
    const m = /^\/requests\/\d+\/actions\/(\w+)$/.exec(path);
    return method === "POST" && !!m && HEAD_ACTIONS.includes(m[1] ?? "");
  }
  if (!get) return false;
  if (path.startsWith("/dashboard") || path === "/schools" || path === "/schools/directorates") return true; // names for filters, aggregated indicators
  if (title === "PLANNING") return path.startsWith("/analytics") || path.startsWith("/reports/central");
  if (title === "ADMIN_AFFAIRS") return /^\/reports\/(teachers|teacher|school)(\/|$)/.test(path);
  return false;
}
