import type { DirectorateTitle, Role } from "../types/auth";

import { tr } from "../i18n";
export interface NavItem {
  path: string;
  label: string;
  icon: string; // bootstrap-icons class
  description: string;
  roles: Role[] | "ALL";
  group: NavGroup;
}

export type NavGroup = "general" | "data" | "schedule" | "followup" | "admin" | "help";

/** Sidebar section titles, in display order. */
export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: "general", label: "" },
  { id: "data", label: tr("البيانات المدرسية") },
  { id: "schedule", label: tr("الدوام والنصاب") },
  { id: "followup", label: tr("المتابعة والتقارير") },
  { id: "admin", label: tr("الإدارة") },
  { id: "help", label: tr("المساعدة") },
];

/** Single source for sidebar links, home cards and route guards. Add new pages here. */
export const NAV_ITEMS: NavItem[] = [
  {
    path: "/",
    label: tr("الرئيسية"),
    icon: "bi-house-door",
    description: "",
    roles: "ALL",
    group: "general",
  },
  {
    path: "/directorates",
    label: tr("المديريات"),
    icon: "bi-diagram-3",
    description: tr("اختر مديرية لعرض معلوماتها ومدارسها وأرقامها المجمّعة، وإضافة مدارس لها."),
    roles: ["MINISTRY_ADMIN"],
    group: "data",
  },
  {
    path: "/schools",
    label: tr("المدارس"),
    icon: "bi-building",
    description: tr("إضافة المدارس وربطها بالمديرية وتعديل بياناتها."),
    roles: ["DIRECTORATE_ADMIN"],
    group: "data",
  },
  {
    path: "/staff",
    label: tr("الكادر"),
    icon: "bi-people",
    description: tr("ملفات المعلمين والكادر الإداري: البيانات والتخصص والتكليف."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "data",
  },
  {
    path: "/students",
    label: tr("الصفوف والطلاب"),
    icon: "bi-mortarboard",
    description: tr("الصفوف والشعب وأسماء الطلاب في كل شعبة."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "data",
  },
  {
    path: "/attendance",
    label: tr("الحضور والدوام"),
    icon: "bi-person-check",
    description: tr("تصنيف حضور الكادر اليومي، التصحيحات، الانقطاعات، وملف Excel الشهري."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "schedule",
  },
  {
    path: "/kiosk",
    label: tr("جهاز الحضور"),
    icon: "bi-camera-video",
    description: tr("تسجيل دخول وخروج الكادر بالتعرّف على الوجه على جهاز المدرسة."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "schedule",
  },
  {
    path: "/face-enroll",
    label: tr("تسجيل الوجوه"),
    icon: "bi-person-bounding-box",
    description: tr("تسجيل وجه المعلمين والإداريين (متجه مشفّر فقط، بدون صور)."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "admin",
  },
  {
    path: "/my-attendance",
    label: tr("حضوري"),
    icon: "bi-person-check",
    description: tr("سجل حضورك اليومي وحالته."),
    roles: ["TEACHER", "SUPERVISOR"],
    group: "schedule",
  },
  {
    path: "/timetable",
    label: tr("جدول الحصص"),
    icon: "bi-calendar3-week",
    description: tr("إدخال جدول حصص كل شعبة: اليوم والوقت والمادة والمعلم."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "schedule",
  },
  {
    path: "/quota",
    label: tr("النصاب والحصص"),
    icon: "bi-speedometer2",
    description: tr("النصاب المطلوب والمنفّذ والمتبقي لكل معلم، وسجل تنفيذ الحصص والإجازات."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "schedule",
  },
  {
    path: "/my-schedule",
    label: tr("جدولي ونصابي"),
    icon: "bi-calendar-check",
    description: tr("جدول حصصك الأسبوعي والنصاب المطلوب والمنفّذ."),
    roles: ["TEACHER"],
    group: "schedule",
  },
  {
    path: "/settings",
    label: tr("الإعدادات"),
    icon: "bi-sliders",
    description: tr("شرائح النصاب، أوقات الحصص، أوزان أولوية الطلبات، حد تطابق الوجه."),
    roles: ["MINISTRY_ADMIN", "DIRECTORATE_ADMIN", "SCHOOL_PRINCIPAL"],
    group: "admin",
  },
  {
    path: "/grades",
    label: tr("المحصّلات"),
    icon: "bi-journal-check",
    description: tr("المعلم يدخل محصّلات طلابه لكل فصل ويرفعها، والموجّه يراجعها ويصحّحها."),
    roles: ["TEACHER", "SUPERVISOR", "SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "followup",
  },
  {
    path: "/promotion",
    label: tr("الترفيع ونتائج العام"),
    icon: "bi-arrow-up-circle",
    description: tr("نتيجة كل طالب في نهاية العام، اعتماد المديرية، وترفيع الطلاب إلى شعب السنة القادمة."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY", "DIRECTORATE_ADMIN", "MINISTRY_ADMIN"],
    group: "followup",
  },
  {
    path: "/scholarships",
    label: tr("منح الأوائل"),
    icon: "bi-award",
    description: tr("علامات فحص البكالوريا العام: الطلاب الأوائل فوق الحد، والأول بكل مدرسة."),
    roles: ["DIRECTORATE_ADMIN", "MINISTRY_ADMIN"],
    group: "followup",
  },
  {
    path: "/exam-papers",
    label: tr("نماذج الأسئلة"),
    icon: "bi-file-earmark-lock",
    description: tr("المعلم يرسل نموذج أسئلة المذاكرة أو الفحص مباشرة إلى المدير، والمدير يستلمه أو يعيده للتعديل — سرّي."),
    roles: ["TEACHER", "SCHOOL_PRINCIPAL"],
    group: "followup",
  },
  {
    path: "/ministry-requests",
    label: tr("طلبات المديريات للوزارة"),
    icon: "bi-send-check",
    description: tr("المديرية ترفع طلباً للوزارة (ميزانية، كادر، أبنية…)، والوزارة تراجعه وتقرّر."),
    roles: ["DIRECTORATE_ADMIN", "MINISTRY_ADMIN"],
    group: "followup",
  },
  {
    path: "/users",
    label: tr("الحسابات"),
    icon: "bi-person-gear",
    description: tr("إنشاء حسابات المستخدمين وتعطيلها وتعيين الأدوار."),
    roles: ["DIRECTORATE_ADMIN", "MINISTRY_ADMIN"],
    group: "admin",
  },
  {
    path: "/insights",
    label: tr("التحليلات الذكية"),
    icon: "bi-stars",
    description: tr("مؤشر أداء المدارس وترتيبها، وتنبيهات الأنماط غير الطبيعية في الحضور — لدعم القرار فقط."),
    roles: ["DIRECTORATE_ADMIN", "SCHOOL_PRINCIPAL"],
    group: "followup",
  },
  {
    path: "/reports",
    label: tr("التقارير"),
    icon: "bi-bar-chart-line",
    description: tr("تقرير المعلم الشهري واعتماده، تقرير المدرسة، الطلبات، والتقرير المركزي — Excel وPDF."),
    roles: ["MINISTRY_ADMIN", "DIRECTORATE_ADMIN", "SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY", "TEACHER"],
    group: "followup",
  },
  {
    path: "/messages",
    label: tr("المراسلات والتعاميم"),
    icon: "bi-envelope-paper",
    description: tr("تعاميم الوزارة، إشعارات المديرية، ووارد وصادر المدرسة مع حالة الفتح والتأكيد."),
    roles: ["MINISTRY_ADMIN", "DIRECTORATE_ADMIN", "SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "followup",
  },
  {
    path: "/requests",
    label: tr("طلبات المدرسة"),
    icon: "bi-send",
    description: tr("تقديم طلبات الصيانة والتجهيزات والكادر وحسابات المعلمين للمديرية ومتابعتها."),
    roles: ["SCHOOL_PRINCIPAL", "SCHOOL_DEPUTY"],
    group: "followup",
  },
  {
    path: "/requests/review",
    label: tr("طلبات المدارس"),
    icon: "bi-file-earmark-check",
    description: tr("مراجعة الطلبات المقدمة إلى مديريتك وتحديث حالتها."),
    roles: ["DIRECTORATE_ADMIN"],
    group: "followup",
  },
  {
    path: "/faq",
    label: tr("الأسئلة الشائعة"),
    icon: "bi-question-circle",
    description: tr("أسئلة ومشاكل متوقعة لحسابك مع الحلول."),
    roles: "ALL",
    group: "help",
  },
];

/** Department heads of the directorate (planning, administrative affairs, buildings) see only these pages. */
export const HEAD_PAGES: Partial<Record<DirectorateTitle, string[]>> = {
  PLANNING: ["/", "/requests/review", "/reports", "/insights", "/faq"],
  ADMIN_AFFAIRS: ["/", "/requests/review", "/reports", "/faq"],
  BUILDINGS: ["/", "/requests/review", "/faq"],
};

export function headCanOpen(title: DirectorateTitle | null | undefined, path: string): boolean {
  const pages = title ? HEAD_PAGES[title] : undefined;
  if (!pages) return true; // not a department head
  return pages.some((p) => (p === "/" ? path === "/" : path === p || path.startsWith(p + "/")));
}

export function canAccess(item: Pick<NavItem, "roles"> & { path?: string }, role: Role | undefined, title?: DirectorateTitle | null): boolean {
  if (!role) return false;
  if (item.roles !== "ALL" && !item.roles.includes(role)) return false;
  return role !== "DIRECTORATE_ADMIN" || !item.path || headCanOpen(title, item.path);
}
