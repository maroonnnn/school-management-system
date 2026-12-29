import { useEffect, useRef } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

import { isEnglish, tr } from "../i18n";
import LanguageSwitch from "../components/LanguageSwitch";
const FEATURES = [
  { icon: "bi-person-check", title: tr("الحضور والدوام"), text: tr("تسجيل حضور الكادر بالتعرّف على الوجه، وتصنيف يومي مقارنةً بجدول الحصص مع سماحية قابلة للضبط.") },
  { icon: "bi-calendar3-week", title: tr("الجداول والنصاب"), text: tr("جدول حصص كل شعبة، ونصاب المعلم المثبّت والوكيل، والمنفّذ والمتبقي أسبوعياً.") },
  { icon: "bi-inbox", title: tr("طلبات المدارس"), text: tr("طلبات الصيانة والتجهيزات والكوادر تُرفع للمديرية وتُتابَع حالتها حتى الإغلاق.") },
  { icon: "bi-journal-check", title: tr("النتائج المدرسية"), text: tr("الموجّه يُدخل العلامات ومدير المدرسة يعتمدها، ولا تُعدّل بعد الاعتماد.") },
  { icon: "bi-bar-chart-line", title: tr("التقارير والمؤشرات"), text: tr("تقارير شهرية ولوحات مؤشرات لكل مستوى إداري تدعم اتخاذ القرار.") },
  { icon: "bi-shield-lock", title: tr("صلاحيات وسجل تدقيق"), text: tr("كل مستخدم يرى ما ضمن نطاقه فقط، وكل اطلاع أو تعديل مسجّل ولا يُحذف.") },
];

const LEVELS = [
  { icon: "bi-bank", title: tr("الوزارة"), text: tr("مؤشرات مجمّعة لكل المديريات والمدارس") },
  { icon: "bi-diagram-3", title: tr("المديرية"), text: tr("متابعة مدارسها، مراجعة الطلبات، ضبط الإعدادات") },
  { icon: "bi-building", title: tr("المدرسة"), text: tr("الكادر والطلاب والجداول والحضور") },
  { icon: "bi-person-workspace", title: tr("المعلم"), text: tr("جدوله ونصابه وحضوره للاطلاع") },
];

// Public landing page shown before sign-in (user requirement 4, 2026-11-13)
function LandingPage() {
  const { user } = useAuth();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>(".reveal"));
    if (typeof IntersectionObserver === "undefined") {
      targets.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  if (user) return <Navigate to="/" replace />;

  return (
    <div className="landing" dir={isEnglish ? "ltr" : "rtl"} ref={rootRef}>
      <header className="landing-nav">
        <div className="container d-flex align-items-center justify-content-between py-2 gap-2">
          <div className="d-flex align-items-center gap-2 min-w-0">
            <img src="/brand/eagle.png" alt={tr("شعار الجمهورية العربية السورية")} className="topbar-emblem flex-shrink-0" />
            <div className="min-w-0">
              <div className="topbar-title text-truncate">{tr("نظام إدارة ومتابعة المدارس")}</div>
              <div className="topbar-subtitle d-none d-sm-block">{tr("وزارة التربية والتعليم")}</div>
            </div>
          </div>
          <div className="d-flex gap-2 flex-shrink-0">
          <LanguageSwitch />
          {/* on phones the hero's big sign-in button is enough; this one made the header wider than the screen */}
          <Link to="/login" className="btn btn-gold btn-sm px-3 flex-shrink-0 landing-btn-glow d-none d-sm-inline-block">
            <i className="bi bi-box-arrow-in-left ms-1"></i>{tr("تسجيل الدخول")}</Link>
          </div>
        </div>
      </header>

      <section className="landing-hero">
        <div className="container py-5">
          <div className="row align-items-center g-5 py-lg-4">
            <div className="col-lg-7 text-center text-lg-start">
              <div className="hero-kicker mb-3 hero-enter hero-enter-1">{tr("الجمهورية العربية السورية · وزارة التربية والتعليم")}</div>
              <h1 className="display-5 fw-bold mb-3 hero-enter hero-enter-2">{tr("منصة مركزية واحدة")}<br />{tr("للوزارة والمديريات والمدارس")}</h1>
              <p className="lead opacity-75 mb-4 hero-enter hero-enter-3">{tr("نظام لإدارة ومتابعة المدارس ودعم اتخاذ القرار: الحضور، النصاب التدريسي، الطلبات الإدارية، المراسلات، والتقارير — بأرقام دقيقة ومحدّثة في مكان واحد.")}</p>
              <div className="d-flex flex-wrap gap-2 justify-content-center justify-content-lg-start hero-enter hero-enter-4">
                <Link to="/login" className="btn btn-gold btn-lg px-4 landing-btn-glow">
                  <i className="bi bi-box-arrow-in-left ms-2"></i>{tr("الدخول إلى النظام")}</Link>
                <a href="#features" className="btn btn-outline-light btn-lg px-4 landing-btn-outline">{tr("تعرّف على الخدمات")}</a>
              </div>
            </div>
            <div className="col-lg-5 text-center">
              <div className="landing-emblem-stage hero-enter hero-enter-2">
                <img src="/brand/eagle.png" alt={tr("شعار الجمهورية العربية السورية")} className="landing-emblem" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="container py-5" id="levels">
        <div className="text-center mb-4 reveal">
          <h2 className="h3 fw-bold brand-title mb-1">{tr("لكل مستوى إداري ما يخصّه")}</h2>
          <span className="gold-rule"></span>
        </div>
        <div className="row g-3">
          {LEVELS.map((l, idx) => (
            <div className="col-6 col-lg-3" key={l.title}>
              <div className="kpi-card landing-card p-4 text-center h-100 reveal" style={{ transitionDelay: `${idx * 85}ms` }}>
                <span className="service-icon mb-3"><i className={`bi ${l.icon}`}></i></span>
                <h3 className="h6 fw-bold mb-1">{l.title}</h3>
                <p className="small text-secondary mb-0">{l.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="landing-band py-5" id="features">
        <div className="container">
          <div className="text-center mb-4 reveal">
            <h2 className="h3 fw-bold brand-title mb-1">{tr("خدمات النظام")}</h2>
            <span className="gold-rule"></span>
          </div>
          <div className="row g-3">
            {FEATURES.map((f, idx) => (
              <div className="col-md-6 col-lg-4" key={f.title}>
                <div className="card service-card landing-card h-100 shadow-sm rounded-4 reveal" style={{ transitionDelay: `${idx * 75}ms` }}>
                  <div className="card-body p-4 d-flex gap-3">
                    <span className="service-icon flex-shrink-0"><i className={`bi ${f.icon}`}></i></span>
                    <div>
                      <h3 className="h6 fw-bold mb-1">{f.title}</h3>
                      <p className="small text-secondary mb-0">{f.text}</p>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container py-5">
        <div className="landing-cta rounded-4 p-4 p-lg-5 d-flex flex-wrap gap-3 align-items-center justify-content-between reveal">
          <div>
            <h2 className="h4 fw-bold mb-1">{tr("هل لديك حساب في النظام؟")}</h2>
            <p className="mb-0 opacity-75">{tr("الحسابات تُنشأ من قبل المديرية أو إدارة المدرسة فقط.")}</p>
          </div>
          <Link to="/login" className="btn btn-gold btn-lg px-4 landing-btn-glow">{tr("تسجيل الدخول")}</Link>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="container py-4 d-flex flex-wrap gap-2 justify-content-between small">
          <span>© {new Date().getFullYear()} {tr("وزارة التربية والتعليم — الجمهورية العربية السورية")}</span>
          <span>{tr("نسخة تجريبية · مديرية تربية دمشق")}</span>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
