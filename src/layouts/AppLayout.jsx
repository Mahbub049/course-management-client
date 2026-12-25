import { NavLink, Outlet, Navigate, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { clearAuthData, getAuthItem } from "../utils/authStorage";
import { Capacitor } from "@capacitor/core";
import { STUDENT_FORMS_ENABLED } from "../constants/studentFeatures";
import { Dialog, DialogPanel, DialogBackdrop, DialogTitle } from "@headlessui/react";
import "./AppLayout.css";

function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isDark, toggleTheme } = useTheme();
  const isNativeApp = Capacitor.isNativePlatform();
  const portalBrandName = isNativeApp ? "BUBT Portal" : "BUBT Marks Portal";

const [role, setRole] = useState(() => getAuthItem("marksPortalRole"));
const [userName, setUserName] = useState(() => getAuthItem("marksPortalName") || "");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    return localStorage.getItem("marksPortalSidebarCollapsed") === "true";
  });

  const [profileImage, setProfileImage] = useState(
  () => getAuthItem("marksPortalProfileImage") || ""
);

  useEffect(() => {
    const r = getAuthItem("marksPortalRole");
    const n = getAuthItem("marksPortalName") || "";
    setRole(r);
    setUserName(n);

    const img = getAuthItem("marksPortalProfileImage") || "";
    setProfileImage(img);

    if (!r) {
      navigate("/login", { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    const syncProfileData = () => {
      const n = getAuthItem("marksPortalName") || "";
      const img = getAuthItem("marksPortalProfileImage") || "";

      setUserName(n);
      setProfileImage(img);
    };

    window.addEventListener("marksPortalProfileUpdated", syncProfileData);

    return () => {
      window.removeEventListener("marksPortalProfileUpdated", syncProfileData);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);


  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = event => { if (event.matches) setMobileOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    localStorage.setItem("marksPortalSidebarCollapsed", String(collapsed));
  }, [collapsed]);

  const handleLogout = () => {
    clearAuthData();
    localStorage.removeItem("marksPortalRememberMe");
    navigate("/login", { replace: true });
  };

  const teacherLinks = [
    { to: "/teacher/dashboard", label: "Dashboard", icon: <DashboardIcon /> },
    { to: "/teacher/courses", label: "Courses", icon: <BookIcon /> },
    { to: "/teacher/notebook", label: "Notebook", icon: <NotebookIcon /> },

    { to: "/teacher/attendance", label: "Attendance", icon: <CalendarIcon /> },
    {
      to: "/teacher/attendance-sheet",
      label: "Attendance Sheet",
      icon: <TableIcon />,
    },
    { to: "/teacher/issues", label: "Issues", icon: <AlertIcon /> },
    { to: "/teacher/routine", label: "Routine", icon: <RoutineIcon /> },
    { to: "/teacher/counselling", label: "Counselling", icon: <CounsellingIcon /> },
    {
      to: "/academic-calendar",
      label: "Academic Calendar",
      icon: <AcademicCalendarIcon />,
    },
    ...(isNativeApp
      ? [{ to: "/notifications", label: "Notifications", icon: <NotificationIcon /> }]
      : []),
    { to: "/teacher/exam-duties", label: "Exam Duties", icon: <CalculatorSidebarIcon /> },
  ];

  const studentLinks = [
    { to: "/student/dashboard", label: "Dashboard", icon: <DashboardIcon /> },
    { to: "/student/marks", label: "Marks", icon: <BookIcon /> },
    { to: "/student/submissions", label: "Submissions", icon: <NotebookIcon /> },
    ...(STUDENT_FORMS_ENABLED ? [{ to: "/student/forms", label: "Forms", icon: <NotebookIcon /> }] : []),
    { to: "/student/attendance", label: "Attendance", icon: <CalendarIcon /> },
    { to: "/student/counselling", label: "Counselling", icon: <CounsellingIcon /> },
    { to: "/student/issues", label: "Issues", icon: <AlertIcon /> },
    {
      to: "/academic-calendar",
      label: "Academic Calendar",
      icon: <AcademicCalendarIcon />,
    },
    ...(isNativeApp
      ? [{ to: "/notifications", label: "Notifications", icon: <NotificationIcon /> }]
      : []),
  ];

  const links = useMemo(() => {
    if (!role) return [];
    return role === "teacher" ? teacherLinks : studentLinks;
  }, [role]);

  const pageTitle = useMemo(() => {
    if (location.pathname.startsWith("/change-password")) return "Account";
    if (role === "student" && location.pathname.startsWith("/student/courses/")) return "Marks";
    const found = links.find((l) => location.pathname === l.to || location.pathname.startsWith(`${l.to}/`));
    return found?.label || portalBrandName;
  }, [location.pathname, links, portalBrandName, role]);

  // Wide duty tables need most of the available workspace. Do not change
  // padding on other pages (including student pages).
  const compactExamDuties = role === "teacher" && location.pathname.startsWith("/teacher/exam-duties");

  const showStudentBack =
    role === "student" && location.pathname !== "/student/dashboard";

  // Keep the same navigation shell on the dashboard and every student detail page.
  // The dashboard is the navigation root, so its Back button remains hidden.
  const showSharedTopbar = role === "teacher" || role === "student";
  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate(role === "student" ? "/student/dashboard" : "/teacher/dashboard", { replace: true });
  };


  if (getAuthItem("marksPortalRole") === "student" && getAuthItem("marksPortalPasswordSetupRequired") === "true") {
    return <Navigate to="/set-password" replace />;
  }

  return (
    <div className="h-screen overflow-hidden bg-slate-100 text-slate-900 transition-colors duration-300 dark:bg-[#020617] dark:text-slate-100">
      <div className="flex h-screen overflow-hidden">
        {(role === "teacher" || role === "student") && (
          <aside
            className={[
              "portal-sidebar-desktop hidden shrink-0 md:flex md:flex-col",
              collapsed ? "is-collapsed" : "",
            ].join(" ")}
          >
            <SidebarContent collapsed={collapsed} links={links} role={role} userName={userName} profileImage={profileImage} portalBrandName={portalBrandName} onToggle={() => setCollapsed(v => !v)} onAccount={() => navigate("/change-password")} onLogout={handleLogout} />
          </aside>
        )}

        {(role === "teacher" || role === "student") && (
          <Dialog open={mobileOpen} onClose={setMobileOpen} className="relative z-50 md:hidden">
            <DialogBackdrop transition className="portal-sidebar-backdrop fixed inset-0" />
            <DialogPanel transition className="portal-sidebar-mobile fixed inset-y-0 left-0">
              <DialogTitle className="sr-only">Navigation menu</DialogTitle>
              <SidebarContent isMobile links={links} role={role} userName={userName} profileImage={profileImage} portalBrandName={portalBrandName} onToggle={() => setMobileOpen(false)} onAccount={() => { setMobileOpen(false); navigate("/change-password"); }} onLogout={handleLogout} onNavigate={() => setMobileOpen(false)} />
            </DialogPanel>
          </Dialog>
        )}

        <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
          {showSharedTopbar && (
          <header className={`z-30 shrink-0 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/75 ${compactExamDuties ? "sm:px-4 md:px-5" : "sm:px-6 md:px-8"}`}>
            <div className="flex h-14 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 md:hidden"
                  aria-label="Open menu"
                ><MenuIcon /></button>
                {showStudentBack && (
                  <button type="button" onClick={goBack} title="Back" aria-label="Go back"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 md:hidden">
                    <BackIcon />
                  </button>
                )}
                <div className="flex min-w-0 items-center gap-2 md:hidden">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm dark:bg-violet-600">
                    <CapIcon />
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {portalBrandName}
                    </div>
                    <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {pageTitle}
                    </div>
                  </div>
                </div>

                <div className="hidden min-w-0 items-center gap-3 md:flex">
                  {showStudentBack ? (
                    <button
                      type="button"
                      onClick={goBack}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      aria-label="Go back"
                      title="Back"
                    >
                      <BackIcon />
                    </button>
                  ) : null}
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Current page
                    </div>
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {pageTitle}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                {userName && (
                  <button
                    type="button"
                    onClick={() => navigate("/change-password")}
                    className="hidden rounded-xl px-2 py-1 text-sm text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:inline"
                    title="Manage account"
                  >
                    Signed in as{" "}
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {userName}
                    </span>
                  </button>
                )}

                {role && (
                  <span className="hidden items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:inline-flex">
                    {role === "teacher" ? "Teacher" : "Student"}
                  </span>
                )}

                <button
                  onClick={toggleTheme}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  type="button"
                  title="Toggle theme"
                >
                  {isDark ? <MoonIcon /> : <SunIcon />}
                  <span className="hidden sm:inline">
                    {isDark ? "Dark" : "Light"}
                  </span>
                </button>

                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  type="button"
                >
                  <LogoutIcon />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            </div>
          </header>

          )}

          <main className={compactExamDuties ? "min-w-0 flex-1 overflow-y-auto px-3 py-4 sm:px-4 sm:py-5 md:px-5" : "min-w-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 md:px-8"}>
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}

export default AppLayout;

/* ---------------- Icons ---------------- */

// Defined outside AppLayout so navigation and collapse never remount the sidebar.
function SidebarContent({ isMobile = false, collapsed = false, links, role, userName, profileImage, portalBrandName, onToggle, onAccount, onLogout, onNavigate }) {
  return (
    <div className={`portal-sidebar ${collapsed ? "is-collapsed" : ""} ${isMobile ? "is-mobile" : ""}`}>
      <div className="portal-sidebar-header">
        <div className="portal-sidebar-brand-icon"><CapIcon /></div>
        <div className="portal-sidebar-brand portal-sidebar-label">
          <strong>Course Management</strong><small>{portalBrandName}</small>
        </div>
        <button type="button" className="portal-sidebar-control portal-sidebar-toggle" onClick={onToggle}
          title={isMobile ? "Close menu" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={isMobile ? "Close menu" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={isMobile ? undefined : !collapsed}>
          {isMobile ? <XIcon /> : <SidebarToggleIcon collapsed={collapsed} />}
        </button>
      </div>
      <nav className="portal-sidebar-nav" aria-label="Main navigation">
        <div className="portal-sidebar-section portal-sidebar-label">Workspace</div>
        {links.map(link => (
          <NavLink key={link.to} to={link.to} onClick={onNavigate} title={collapsed ? link.label : undefined} aria-label={link.label}
            className={({ isActive }) => `portal-sidebar-link${isActive ? " is-active" : ""}`}>
            <span className="portal-sidebar-nav-icon" aria-hidden="true">{link.icon}</span>
            <span className="portal-sidebar-link-label portal-sidebar-label">{link.label}</span>
            <span className="portal-sidebar-arrow portal-sidebar-label" aria-hidden="true"><ArrowIcon /></span>
          </NavLink>
        ))}
      </nav>
      {role && <div className="portal-sidebar-footer">
        <div className="portal-sidebar-account">
          <button type="button" className="portal-sidebar-profile" title="Manage account" aria-label={`Manage account: ${userName || "User"}`} onClick={onAccount}>
            <span className="portal-sidebar-avatar">{profileImage ? <img src={profileImage} alt="" /> : <UserCircleIcon />}</span>
            <span className="portal-sidebar-profile-text portal-sidebar-label"><strong>{userName || "User"}</strong><small>{role === "teacher" ? "Teacher" : "Student"} account</small></span>
          </button>
          <button type="button" className="portal-sidebar-control portal-sidebar-logout" onClick={onLogout} title="Sign out" aria-label="Sign out"><LogoutIcon /></button>
        </div>
      </div>}
    </div>
  );
}

function SidebarToggleIcon({ collapsed }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path d={collapsed ? "m13 9 3 3-3 3" : "m16 9-3 3 3 3"}/></svg>;
}

function ArrowIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function CapIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M22 10L12 4 2 10l10 6 10-6z" />
      <path d="M6 12v5c0 1 3 3 6 3s6-2 6-3v-5" />
    </svg>
  );
}

function DashboardIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 13h6V4H4v9zM14 20h6v-7h-6v7zM14 11h6V4h-6v7zM4 20h6v-5H4v5z" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 19a2 2 0 0 0 2 2h14V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z" />
      <path d="M4 7h16" />
    </svg>
  );
}


function NotebookIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M8 7h8" />
      <path d="M8 11h8" />
      <path d="M8 15h5" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
      <path d="M10.3 3.5h3.4L22 20H2z" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M8 2v3M16 2v3" />
      <path d="M3 9h18" />
      <path d="M5 5h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
      <path d="M8 13h4M8 17h6" />
    </svg>
  );
}

function TableIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M3 5h18v14H3z" />
      <path d="M3 10h18" />
      <path d="M8 5v14" />
      <path d="M14 5v14" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 21a8 8 0 0 0-16 0" />
      <path d="M12 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4z" />
    </svg>
  );
}

function UserCircleIcon() {
  return (
    <svg
      className="h-6 w-6 text-slate-700 dark:text-slate-200"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 21a8 8 0 0 0-16 0" />
      <path d="M12 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4z" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
      <path d="M12 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h7" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8z" />
    </svg>
  );
}

function RoutineIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 4h16v16H4z" />
      <path d="M4 9h16M4 14h16" />
      <path d="M9 4v16M15 4v16" />
    </svg>
  );
}

function CounsellingIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 5h16v10H7l-3 3z" />
      <path d="M9 9h6" />
      <path d="M9 12h4" />
    </svg>
  );
}

function AcademicCalendarIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="17" rx="3" />
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <path d="M3 10h18" />
      <path d="M8 14h.01" />
      <path d="M12 14h.01" />
      <path d="M16 14h.01" />
      <path d="M8 18h.01" />
      <path d="M12 18h.01" />
    </svg>
  );
}
function CalculatorSidebarIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="5" y="2.5" width="14" height="19" rx="3" />
      <path d="M8 6.5h8v3H8z" />
      <path d="M8 13h1M12 13h1M16 13h1M8 17h1M12 17h1M16 17h1" />
    </svg>
  );
}

function NotificationIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" />
      <path strokeLinecap="round" d="M10 21h4" />
    </svg>
  );
}
