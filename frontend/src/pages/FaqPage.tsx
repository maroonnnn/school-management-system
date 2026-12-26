import { useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { PageHeader } from "../components/ui";
import { faqFor } from "../config/faq";
import { userRoleLabel } from "../types/auth";

import { tr } from "../i18n";
/** Frequently asked questions and common problems for the signed-in account (content in config/faq.ts). */
function FaqPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const items = useMemo(() => (user ? faqFor(user.role, user.directorateTitle) : []), [user]);
  const topics = useMemo(() => [...new Set(items.map((f) => f.topic))], [items]);
  const shown = items.filter((f) => (!topic || f.topic === topic) && (!search.trim() || (f.q + " " + f.a).includes(search.trim())));

  return (
    <div className="container-fluid p-3 p-lg-4">
      <PageHeader
        title={tr("الأسئلة الشائعة")}
        subtitle={user ? tr("أسئلة ومشاكل متوقعة لحساب «{{v0}}» مع جوابها", { v0: userRoleLabel(user) }) : undefined}
      />

      <div className="d-flex flex-wrap gap-2 mb-3 align-items-center">
        <input className="form-control" style={{ maxWidth: 320 }} placeholder={tr("ابحث بالأسئلة...")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <button type="button" className={`btn btn-sm ${topic === "" ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setTopic("")}>{tr("الكل (")}{items.length})</button>
        {topics.map((t) => (
          <button key={t} type="button" className={`btn btn-sm ${topic === t ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setTopic(topic === t ? "" : t)}>{t}</button>
        ))}
      </div>

      <div className="card border-0 shadow-sm rounded-4">
        {shown.length === 0 ? (
          <div className="p-4 text-center text-secondary">{tr("لا توجد نتيجة مطابقة. جرّب كلمة أخرى.")}</div>
        ) : (
          <div className="list-group list-group-flush rounded-4">
            {shown.map((f) => {
              const isOpen = open === f.q;
              return (
                <div key={f.q} className="list-group-item p-0">
                  <button type="button" className="btn w-100 text-end d-flex justify-content-between align-items-center gap-3 p-3" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.q)}>
                    <span className="fw-semibold">{f.q}</span>
                    <span className="d-flex align-items-center gap-2 flex-shrink-0">
                      <span className="badge text-bg-light border">{f.topic}</span>
                      <i className={`bi ${isOpen ? "bi-chevron-up" : "bi-chevron-down"}`}></i>
                    </span>
                  </button>
                  {isOpen && <div className="px-3 pb-3 text-secondary" style={{ lineHeight: 1.9 }}>{f.a}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <p className="small text-secondary mt-3 mb-0">{tr("لم تجد جوابك؟ تواصل مع الجهة التي أنشأت حسابك: الوزارة لحسابات المديريات، والمديرية لحسابات المدارس.")}</p>
    </div>
  );
}

export default FaqPage;
