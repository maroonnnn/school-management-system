import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { NAV_GROUPS, NAV_ITEMS, canAccess } from "../config/navigation";
import { userRoleLabel } from "../types/auth";
import NotificationBell from "../components/NotificationBell";

import { isEnglish, tr } from "../i18n";
import LanguageSwitch from "../components/LanguageSwitch";
function MainLayout() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = NAV_ITEMS.filter((item) => canAccess(item, user?.role, user?.directorateTitle));

  // Lock background page scroll while mobile drawer is open so finger swipe always scrolls the menu
  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [menuOpen]);

  const links = (
    <nav className="nav flex-column p-2 pb-4" aria-label={tr("القائمة الرئيسية")}>
      {NAV_GROUPS.map((g) => {
        const groupItems = items.filter((i) => i.group === g.id);
        if (groupItems.length === 0) return null;
        return (
          <div key={g.id} className="mb-1">
            {g.label && <div className="sidebar-section">{g.label}</div>}
            {groupItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/"}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => `sidebar-link mb-1 ${isActive ? "active" : ""}`}
              >
                <i className={`bi ${item.icon}`}></i>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="app-shell" dir={isEnglish ? "ltr" : "rtl"}>
      <header className="app-topbar navbar navbar-dark shadow-sm no-print">
        <div className="container-fluid px-2 px-sm-3 flex-nowrap gap-2">
          <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
            <button
              type="button"
              className="btn btn-link text-white d-lg-none p-1 flex-shrink-0"
              aria-label={tr("القائمة")}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <i className="bi bi-list fs-3"></i>
            </button>
            <img src="/brand/eagle.png" alt={tr("شعار الجمهورية العربية السورية")} className="topbar-emblem flex-shrink-0" />
            <div className="min-w-0">
              <div className="topbar-title text-truncate">{tr("نظام إدارة ومتابعة المدارس")}</div>
              <div className="topbar-subtitle d-none d-sm-block text-truncate">{tr("الجمهورية العربية السورية — وزارة التربية والتعليم")}</div>
            </div>
          </div>
          <div className="d-flex align-items-center gap-2 gap-sm-3 flex-shrink-0 topbar-actions">
            {user && !(user.role === "DIRECTORATE_ADMIN" && user.directorateTitle && !["DIRECTOR", "DEPUTY_DIRECTOR"].includes(user.directorateTitle)) && <NotificationBell />}
            <div className="text-end d-none d-md-block topbar-user">
              <div className="fw-semibold">{user?.fullName}</div>
              <small>{user && userRoleLabel(user)}</small>
            </div>
            <LanguageSwitch />
            <button type="button" className="btn btn-sm btn-outline-light topbar-logout" onClick={() => logout()} title={tr("تسجيل الخروج")}>
              <i className="bi bi-box-arrow-left ms-1"></i>
              <span>{tr("خروج")}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="app-body">
        <aside className="app-sidebar d-none d-lg-flex flex-column no-print">
          <div className="flex-grow-1">{links}</div>
          <div className="sidebar-footer">{tr("مديرية تربية دمشق · النسخة التجريبية")} {new Date().getFullYear()}</div>
        </aside>

        {menuOpen && (
          <>
            <div className="sidebar-backdrop d-lg-none" onClick={() => setMenuOpen(false)} />
            <aside className="app-sidebar app-sidebar-mobile d-lg-none" role="dialog" aria-label={tr("القائمة الجانبية")}>
              {links}
              <div className="sidebar-footer">{tr("مديرية تربية دمشق · النسخة التجريبية")} {new Date().getFullYear()}</div>
            </aside>
          </>
        )}

        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default MainLayout;
