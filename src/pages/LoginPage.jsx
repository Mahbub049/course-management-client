import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { fetchStudentAttendanceAlerts } from "../services/attendanceService";
import {
  loginRequest,
  validateSessionRequest,
  warmUpApi,
} from "../services/authService";
import {
  clearAuthData,
  getAuthItem,
  saveAuthData,
  setAuthItem,
} from "../utils/authStorage";

function LoginPage() {
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingLogin, setCheckingLogin] = useState(true);
  const [error, setError] = useState("");
  const [rememberMe, setRememberMe] = useState(false);

  const goToDashboard = (role, firstLogin = false) => {
    if (role === "student" && firstLogin) {
      setAuthItem("marksPortalPasswordSetupRequired", "true");
      navigate("/set-password", { replace: true });
      return;
    }
    setAuthItem("marksPortalPasswordSetupRequired", null);
    if (role === "teacher") {
      navigate("/teacher/dashboard", { replace: true });
    } else if (role === "student") {
      // Start the lightweight warning request before mounting the dashboard.
      // The dashboard shares this request instead of making a duplicate call.
      fetchStudentAttendanceAlerts().catch(() => {});
      navigate("/student/dashboard", { replace: true });
    } else {
      navigate("/login", { replace: true });
    }
  };

  useEffect(() => {
    let cancelled = false;

    const initialiseLogin = async () => {
      const notice = sessionStorage.getItem("marksPortalLoginNotice");
      if (notice) {
        sessionStorage.removeItem("marksPortalLoginNotice");
        setError(notice);
      }

      const token = getAuthItem("marksPortalToken");
      const storedRole = getAuthItem("marksPortalRole");

      if (!token || !storedRole) {
        if (!cancelled) setCheckingLogin(false);

        // Start waking the API while the user enters credentials. Failure here
        // is intentionally silent because login will show the real result.
        warmUpApi().catch(() => {});
        return;
      }

      try {
        await warmUpApi();
        const profile = await validateSessionRequest();
        if (cancelled) return;

        goToDashboard(profile?.role || storedRole, profile?.firstLogin === true);
      } catch (err) {
        console.error("Stored session validation failed", err);
        clearAuthData();

        if (!cancelled) {
          if (!err?.response) {
            setError(
              "The server is taking longer than usual to respond. Please wait a moment and log in again."
            );
          } else if (Number(err.response.status) === 401) {
            setError("Your session expired. Please log in again.");
          } else {
            setError(
              err?.response?.data?.message ||
                "Your previous session could not be verified. Please log in again."
            );
          }

          setCheckingLogin(false);
        }
      }
    };

    initialiseLogin();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await loginRequest(username.trim(), password, rememberMe);

      saveAuthData(data, rememberMe);

      goToDashboard(data.role, data.firstLogin === true);
    } catch (err) {
      console.error(err);

      const status = Number(err?.response?.status || 0);

      if (!err?.response) {
        setError(
          "The server could not be reached. It may still be starting; please wait a few seconds and try again."
        );
      } else if ([502, 503, 504].includes(status)) {
        setError(
          "The server is starting or temporarily unavailable. Please wait a few seconds and try again."
        );
      } else {
        setError(err?.response?.data?.message || "Invalid username or password");
      }
    } finally {
      setLoading(false);
    }
  };

  if (checkingLogin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-medium text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <SpinnerIcon />
          Checking login...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="relative min-h-screen overflow-hidden">
        {/* Background */}
        <div className="absolute inset-0">
          <div className="absolute left-[-80px] top-[-80px] h-72 w-72 rounded-full bg-indigo-200/40 blur-3xl dark:bg-indigo-600/20" />
          <div className="absolute bottom-[-120px] right-[-80px] h-80 w-80 rounded-full bg-sky-200/40 blur-3xl dark:bg-sky-600/20" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.10),transparent_35%)] dark:bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.16),transparent_35%)]" />
        </div>

        <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl items-center justify-center px-3 py-3 sm:px-6 sm:py-8 lg:px-8">
          <div className="grid w-full max-w-[380px] overflow-hidden rounded-[22px] border border-slate-200 bg-white/90 shadow-xl backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 sm:max-w-6xl sm:rounded-3xl sm:shadow-2xl lg:grid-cols-2">
            {/* Left side branding */}
            <div className="relative hidden bg-gradient-to-br from-indigo-600 via-indigo-700 to-sky-600 p-10 text-white lg:flex lg:flex-col lg:items-center lg:justify-center">
              <div className="text-center">
                <div className="mb-6 flex justify-center">
                  <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/30 bg-white/20 backdrop-blur">
                    <img
                      className="h-12 w-12 object-contain"
                      src="/logo.png"
                      alt="BUBT"
                    />
                  </div>
                </div>

                <h2 className="text-2xl font-bold">
                  Course Management System
                </h2>

                <p className="mt-2 text-sm text-white/80">
                  Secure academic portal
                </p>
              </div>
            </div>

            {/* Right side form */}
            <div className="flex items-center justify-center p-4 sm:p-8 lg:p-10">
              <div className="w-full max-w-md">
                {/* Mobile logo/brand */}
                <div className="mb-4 text-center sm:mb-8 lg:hidden">
                  <div className="mb-3 flex justify-center sm:mb-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:h-20 sm:w-20 sm:rounded-3xl">
                      <img
                        className="h-8 w-8 object-contain sm:h-12 sm:w-12"
                        src="/logo.png"
                        alt="BUBT"
                      />
                    </div>
                  </div>

                  <h1 className="mx-auto max-w-[250px] text-xl font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white sm:max-w-none sm:text-3xl">
                    Course Management System
                  </h1>
                  <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400 sm:mt-2 sm:text-sm">
                    Sign in with your roll or teacher ID.
                  </p>
                </div>

                <div className="mb-6 hidden lg:block">
                  <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <ShieldIcon />
                    Secure Login
                  </div>

                  <h2 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Welcome!
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
                    Enter your credentials to access your dashboard.
                  </p>
                </div>

                {error && (
                  <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <div className="font-semibold">Login failed</div>
                    <div className="mt-0.5">{error}</div>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
                  <Field
                    label="Username"
                    
                  >
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 sm:left-4 text-slate-400 dark:text-slate-500">
                        <UserIcon />
                      </span>

                      <input
                        type="text"
                        inputMode="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        placeholder="Enter your username"
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900 sm:h-12 sm:rounded-2xl sm:pl-11"
                      />
                    </div>
                  </Field>

                  <Field label="Password">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 sm:left-4 text-slate-400 dark:text-slate-500">
                        <LockIcon />
                      </span>

                      <input
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        placeholder="Enter your password"
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-11 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900 sm:h-12 sm:rounded-2xl sm:pl-11 sm:pr-12"
                      />

                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                      >
                        {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </Field>

                  <div className="flex items-center justify-between gap-3">
                    <label className="inline-flex min-w-0 cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 sm:text-sm">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-900"
                      />
                      <span className="leading-4">Keep me logged in</span>
                    </label>

                    <Link
                      to="/forgot-password"
                      className="shrink-0 whitespace-nowrap text-xs font-semibold text-indigo-600 transition hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 sm:text-sm"
                    >
                      Forgot password?
                    </Link>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99] sm:h-12 sm:rounded-2xl"
                  >
                    {loading ? (
                      <>
                        <SpinnerIcon />
                        Logging in...
                      </>
                    ) : (
                      <>
                        <ArrowRightIcon />
                        Login to Dashboard
                      </>
                    )}
                  </button>

                  <p className="rounded-xl border border-violet-100 bg-violet-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-violet-500/20 dark:bg-violet-500/5 dark:text-slate-300">
                    <strong className="text-violet-700 dark:text-violet-300">New students:</strong> use your roll number as username and initial password. You will be asked to set your personal password.
                  </p>
                </form>

                <p className="mt-4 text-center text-[11px] leading-5 text-slate-400 dark:text-slate-500 sm:mt-6 sm:text-[14px]">
                  Developed By:{" "}
                  <a
                    href="https://mahbub-sarwar.vercel.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-indigo-600 underline-offset-4 transition hover:text-indigo-700 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
                  >
                    Mahbub Sarwar (Lecturer in CSE, BUBT)
                  </a>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LoginPage;

/* ---------------- Small UI Components ---------------- */

function Field({ label, hint, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200 sm:text-sm">
        {label}
      </label>

      {children}

      {hint ? (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------- Icons ---------------- */

function ShieldIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg
      className="h-4 w-4"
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

function LockIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M7 11V8a5 5 0 0 1 10 0v3" />
      <path d="M5 11h14v10H5z" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.77 21.77 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-3.17 4.19" />
      <path d="M1 1l22 22" />
      <path d="M10.58 10.58a2 2 0 1 0 2.83 2.83" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M5 12h14" />
      <path d="M13 5l7 7-7 7" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z"
      />
    </svg>
  );
}