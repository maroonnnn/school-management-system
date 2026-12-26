import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

import { isEnglish, tr } from "../i18n";
import LanguageSwitch from "../components/LanguageSwitch";
function LoginPage() {
  const { user, login, logoutReason } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (user) return <Navigate to="/" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await login(username, password);
      const from = (location.state as { from?: string } | null)?.from ?? "/";
      navigate(from, { replace: true });
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : tr("حدث خطأ أثناء الاتصال بالخادم"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-split" dir={isEnglish ? "ltr" : "rtl"}>
      <section className="login-brand">
        <div>
          <img src="/brand/eagle.png" alt={tr("شعار الجمهورية العربية السورية")} className="emblem mb-4" />
          <div className="hero-kicker mb-1">{tr("الجمهورية العربية السورية · وزارة التربية والتعليم")}</div>
          <h1 className="h2 mb-3">{tr("نظام إدارة ومتابعة المدارس")}</h1>
          <p className="opacity-75 mb-0" style={{ maxWidth: 460 }}>{tr("منصة مركزية تربط الوزارة والمديريات والمدارس: الحضور، النصاب، الطلبات، والتقارير في مكان واحد.")}</p>
        </div>
        <div className="features d-flex flex-column gap-2 mt-4">
          <div className="feature"><i className="bi bi-person-check"></i>{tr("متابعة حضور الكادر والنصاب التدريسي")}</div>
          <div className="feature"><i className="bi bi-inbox"></i>{tr("طلبات المدارس ومتابعتها مع المديرية")}</div>
          <div className="feature"><i className="bi bi-bar-chart-line"></i>{tr("تقارير ومؤشرات تدعم اتخاذ القرار")}</div>
        </div>
      </section>

      <section className="login-form-side">
        <div className="login-card-new">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <Link to="/welcome" className="small text-decoration-none"><i className="bi bi-arrow-right back-icon ms-1"></i>{tr("الصفحة الرئيسية")}</Link>
            <LanguageSwitch className="btn btn-sm btn-outline-secondary" />
          </div>
          <h2 className="h4 fw-bold brand-title mb-1">{tr("تسجيل الدخول")}</h2>
          <span className="gold-rule mb-3"></span>
          <p className="text-secondary mb-4">{tr("أدخل بيانات حسابك للمتابعة.")}</p>

          {logoutReason && !error && (
            <div className="alert alert-warning" role="status">
              <i className="bi bi-clock-history ms-2"></i>
              {logoutReason}
            </div>
          )}
          {error && (
            <div className="alert alert-danger" role="alert">
              <i className="bi bi-exclamation-circle ms-2"></i>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="card border-0 shadow-sm rounded-4 p-4">
            <div className="mb-3">
              <label htmlFor="username" className="form-label fw-semibold">{tr("اسم المستخدم")}</label>
              <div className="input-group">
                <span className="input-group-text bg-white"><i className="bi bi-person"></i></span>
                <input id="username" name="username" type="text" dir="ltr" className="form-control form-control-lg"
                  value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required autoFocus />
              </div>
            </div>
            <div className="mb-4">
              <label htmlFor="password" className="form-label fw-semibold">{tr("كلمة المرور")}</label>
              <div className="input-group">
                <span className="input-group-text bg-white"><i className="bi bi-lock"></i></span>
                <input id="password" name="password" type="password" dir="ltr" className="form-control form-control-lg"
                  value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-lg w-100" disabled={loading}>
              {loading ? (<><span className="spinner-border spinner-border-sm ms-2"></span>{tr("جارٍ تسجيل الدخول...")}</>) : (isEnglish ? tr("تسجيل الدخول") : tr("دخول"))}
            </button>
          </form>
          <p className="small text-secondary text-center mt-4 mb-0">
            <i className="bi bi-shield-lock ms-1"></i>{tr("الاستخدام مخصّص للموظفين المخوّلين، وكل العمليات مسجّلة.")}</p>
        </div>
      </section>
    </main>
  );
}

export default LoginPage;
