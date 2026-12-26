import { tr } from "../i18n";
/** Arabic labels for codes stored in the DB (single place — reuse everywhere). */

export const STAGE_LABELS: Record<number, string> = {
  1: tr("حلقة أولى (1–6)"),
  2: tr("حلقة ثانية (7–9)"),
  3: tr("حلقة ثالثة (10–12)"),
};

/** Grades allowed for each stage (mirrors DB function stage_allows_grade). */
export const STAGE_GRADES: Record<number, [number, number]> = { 1: [1, 6], 2: [7, 9], 3: [10, 12] };

export const TRACK_LABELS: Record<string, string> = {
  GENERAL_SCIENTIFIC: tr("عام — علمي"),
  GENERAL_LITERARY: tr("عام — أدبي"),
  COMMERCIAL: tr("تجاري"),
  INDUSTRIAL: tr("صناعي"),
};

export const EMPLOYMENT_LABELS: Record<string, string> = {
  PERMANENT: tr("مثبّت"),
  CONTRACT: tr("وكيل"),
};

export const DAY_LABELS: Record<number, string> = {
  1: tr("الأحد"), 2: tr("الاثنين"), 3: tr("الثلاثاء"), 4: tr("الأربعاء"), 5: tr("الخميس"), 6: tr("الجمعة"), 7: tr("السبت"),
};

export const LESSON_STATUS: Record<string, { label: string; cls: string }> = {
  EXECUTED: { label: tr("نُفّذت"), cls: "text-bg-success" },
  COMPENSATED: { label: tr("عُوّضت"), cls: "text-bg-info" },
  NOT_EXECUTED: { label: tr("لم تُنفّذ"), cls: "text-bg-danger" },
  EXCUSED: { label: tr("إجازة/تكليف"), cls: "text-bg-warning" },
  UPCOMING: { label: tr("قادمة"), cls: "text-bg-light border" },
};

export const LEAVE_LABELS: Record<string, string> = {
  ANNUAL: tr("إجازة إدارية"), SICK: tr("إجازة مرضية"), OFFICIAL_ASSIGNMENT: tr("تكليف رسمي"), TRAINING: tr("دورة تدريبية"), OTHER: tr("أخرى"),
};

/** Daily attendance classification (backend algorithms/attendanceClassifier.ts). */
export const DAY_STATUS: Record<string, { label: string; cls: string }> = {
  PRESENT: { label: tr("حاضر"), cls: "text-bg-success" },
  LATE: { label: tr("متأخر"), cls: "text-bg-warning" },
  EARLY_LEAVE: { label: tr("خروج مبكر"), cls: "text-bg-warning" },
  LATE_EARLY_LEAVE: { label: tr("تأخر وخروج مبكر"), cls: "text-bg-warning" },
  INCOMPLETE: { label: tr("تسجيل ناقص"), cls: "text-bg-info" },
  POSSIBLE_ABSENCE: { label: tr("غياب محتمل"), cls: "text-bg-danger" },
  EXCUSED: { label: tr("إجازة/تكليف"), cls: "text-bg-secondary" },
  OUTAGE_EXEMPT: { label: tr("مستثنى (انقطاع)"), cls: "text-bg-light border" },
  NO_DUTY: { label: tr("لا دوام"), cls: "text-bg-light border" },
  CORRECTED: { label: tr("مُصحّح"), cls: "text-bg-primary" },
};

/** Status a correction can set (attendance_corrections.corrected_status). */
export const CORRECTED_STATUS: Record<string, string> = {
  PRESENT: tr("حاضر"), LATE: tr("متأخر"), EARLY_LEAVE: tr("خروج مبكر"), ABSENT: tr("غائب"), EXCUSED: tr("معذور (إجازة/مهمة)"),
};

export const CORRECTION_STATE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: tr("بانتظار الاعتماد"), cls: "text-bg-warning" },
  APPROVED: { label: tr("معتمد"), cls: "text-bg-success" },
  REJECTED: { label: tr("مرفوض"), cls: "text-bg-danger" },
};

export const POSITION_LABELS: Record<string, string> = {
  TEACHER: tr("معلم"), PRINCIPAL: tr("مدير"), DEPUTY: tr("نائب مدير"), ADMINISTRATIVE: tr("إداري"), SUPERVISOR: tr("موجّه"),
};

export const REQUEST_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: tr("مسودة"), cls: "text-bg-light border" },
  SUBMITTED: { label: tr("تم التقديم"), cls: "text-bg-info" },
  UNDER_REVIEW: { label: tr("قيد المراجعة"), cls: "text-bg-primary" },
  RETURNED: { label: tr("مُعاد للتوضيح"), cls: "text-bg-warning" },
  APPROVED: { label: tr("مقبول"), cls: "text-bg-success" },
  REJECTED: { label: tr("مرفوض"), cls: "text-bg-danger" },
  IN_PROGRESS: { label: tr("قيد التنفيذ"), cls: "text-bg-primary" },
  COMPLETED: { label: tr("تم التنفيذ"), cls: "text-bg-success" },
  CLOSED: { label: tr("مغلق"), cls: "text-bg-secondary" },
};

export const REQUEST_TYPE: Record<string, string> = {
  MAINTENANCE: tr("صيانة"), TEXTBOOKS: tr("كتب ووسائل"), FURNITURE: tr("مقاعد وتجهيزات"), COMPUTERS: tr("أجهزة"),
  TEACHERS: tr("نقص كادر"), OTHER: tr("أخرى"), TEACHER_ACCOUNT: tr("إنشاء حساب معلم"),
};
