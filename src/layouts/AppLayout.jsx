import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { clearAuthData, getAuthItem } from "../utils/authStorage";
import { Capacitor } from "@capacitor/core";
import { STUDENT_FORMS_ENABLED } from "../constants/studentFeatures";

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
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    if (mobileOpen) window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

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
    const found = links.find((l) => location.pathname.startsWith(l.to));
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

  const SidebarContent = ({ isMobile = false, collapsed = false }) => (
    <div className="flex h-full flex-col">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-r from-violet-100 via-fuchsia-50 to-sky-100 dark:from-violet-500/10 dark:via-fuchsia-500/5 dark:to-sky-500/10" />

      <div
        className={[
          "relative border-b border-slate-200/80 px-4 pb-4 pt-5 dark:border-slate-800",
          collapsed && !isMobile ? "px-3" : "sm:px-5",
        ].join(" ")}
      >
        <div
          className={[
            "flex gap-3",
            collapsed && !isMobile
              ? "flex-col items-center"
              : "items-center",
          ].join(" ")}
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm dark:bg-violet-600">
            <CapIcon />
          </div>
          {!(collapsed && !isMobile) && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                Course Management
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                {portalBrandName}
              </div>
            </div>
          )}

          {isMobile && (
            <button
              onClick={() => setMobileOpen(false)}
              className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label="Close menu"
              type="button"
            >
              <XIcon />
            </button>
          )}

          {!isMobile && (
            <button
              onClick={() => setCollapsed((v) => !v)}
              className={[
                "hidden h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 md:inline-flex",
                collapsed && !isMobile ? "ml-0" : "ml-auto",
              ].join(" ")}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              type="button"
            >
              <span className="text-lg leading-none">{collapsed ? "»" : "«"}</span>
            </button>
          )}
        </div>
      </div>

      <nav className="relative flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) =>
              [
                "group relative flex rounded-2xl text-sm font-semibold transition-all duration-200",
                collapsed && !isMobile
                  ? "justify-center px-2 py-2.5"
                  : "items-center gap-3 px-3 py-3",
                isActive
                  ? "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300"
                  : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70",
              ].join(" ")
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={[
                    "absolute left-0 top-1/2 h-7 w-1 -translate-y-1/2 rounded-r-full transition",
                    isActive ? "bg-violet-600" : "bg-transparent",
                  ].join(" ")}
                />

                <span
                  className={[
                    "flex h-10 w-10 items-center justify-center rounded-xl border transition",
                    isActive
                      ? "border-violet-200 bg-white text-violet-700 dark:border-violet-500/20 dark:bg-slate-800 dark:text-violet-300"
                      : "border-slate-200 bg-slate-50 text-slate-700 group-hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-slate-700",
                  ].join(" ")}
                >
                  {link.icon}
                </span>

                {!(collapsed && !isMobile) && (
                  <span className="flex-1 truncate">{link.label}</span>
                )}

                {!(collapsed && !isMobile) && (
                  <span
                    className={[
                      "text-slate-400 transition dark:text-slate-500",
                      isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                    ].join(" ")}
                  >
                    <ArrowIcon />
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {role && (
      <div className="relative border-t border-slate-200/80 p-4 dark:border-slate-800">
        <div
          className={[
            "rounded-3xl border border-slate-200 bg-white/90 p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/90",
            collapsed && !isMobile
              ? "flex flex-col items-center rounded-2xl p-2"
              : "",
          ].join(" ")}
        >
          <button
            type="button"
            onClick={() => navigate("/change-password")}
            title="Manage account"
            className={[
              "flex w-full items-center gap-3 rounded-2xl text-left transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-violet-500/20 dark:hover:bg-slate-800/70",
              collapsed && !isMobile ? "p-0" : "p-1",
              collapsed && !isMobile ? "justify-center" : "",
            ].join(" ")}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
              {profileImage ? (
                <img
                  src={profileImage}
                  alt="User"
                  className="h-full w-full shrink-0 object-cover"
                />
              ) : (
                <UserCircleIcon />
              )}
            </div>

            {!(collapsed && !isMobile) && (
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {userName || "User"}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {role === "teacher" ? "Teacher Account" : "Student Account"}
                </div>
              </div>
            )}
          </button>

          <button
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className={`mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-xs font-semibold transition ${role === "student" ? "border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-300" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"}`}
            type="button"
          >
            <LogoutIcon />
            {(isMobile || !collapsed) && <span>Sign out</span>}
          </button>
        </div>
      </div>
      )}

    </div>
  );

  return (
    <div className="h-screen overflow-hidden bg-slate-100 text-slate-900 transition-colors duration-300 dark:bg-[#020617] dark:text-slate-100">
      <div className="flex h-screen overflow-hidden">
        {(role === "teacher" || role === "student") && (
          <aside
            className={[
              "sticky left-0 top-0 hidden h-screen shrink-0 overflow-hidden border-r border-slate-200/80 bg-white/90 backdrop-blur-sm transition-all duration-300 dark:border-slate-800 dark:bg-slate-950/80 md:flex md:flex-col",
              collapsed ? "md:w-20" : "md:w-72",
            ].join(" ")}
          >
            <SidebarContent collapsed={collapsed} />
          </aside>
        )}

        {(role === "teacher" || role === "student") && (
          <div
            className={[
              "fixed inset-0 z-50 md:hidden transition",
              mobileOpen ? "pointer-events-auto" : "pointer-events-none",
            ].join(" ")}
            aria-hidden={!mobileOpen}
          >
            <button
              className={[
                "absolute inset-0 bg-slate-900/50 transition-opacity duration-300",
                mobileOpen ? "opacity-100" : "opacity-0",
              ].join(" ")}
              onClick={() => setMobileOpen(false)}
              aria-label="Close overlay"
              type="button"
            />

            <div
              className={[
                "absolute left-0 top-0 h-full w-[86%] max-w-xs border-r border-slate-200 bg-white shadow-xl transition-transform duration-300 ease-out dark:border-slate-800 dark:bg-slate-950",
                mobileOpen ? "translate-x-0" : "-translate-x-full",
              ].join(" ")}
            >
              <SidebarContent isMobile />
            </div>
          </div>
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
