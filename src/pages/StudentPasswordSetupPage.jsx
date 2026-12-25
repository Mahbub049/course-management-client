import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { changePasswordRequest, validateSessionRequest } from "../services/authService";
import { clearAuthData, getAuthItem, setAuthItem } from "../utils/authStorage";

export default function StudentPasswordSetupPage() {
  const navigate = useNavigate();
  const roll = getAuthItem("marksPortalUsername");
  const student = getAuthItem("marksPortalRole") === "student" && Boolean(getAuthItem("marksPortalToken"));
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [authorized, setAuthorized] = useState(false);

  const signOut = () => {
    clearAuthData();
    navigate("/login", { replace: true });
  };
  useEffect(() => {
    if (!student) return;
    let active = true;
    validateSessionRequest().then(profile => {
      if (!active) return;
      if (profile.role !== "student") { signOut(); return; }
      if (!profile.firstLogin) {
        setAuthItem("marksPortalPasswordSetupRequired", null);
        navigate("/student/dashboard", { replace: true });
        return;
      }
      setAuthItem("marksPortalPasswordSetupRequired", "true");
      setAuthorized(true);
      setChecking(false);
    }).catch(err => {
      if (!active) return;
      if (err?.response?.status === 401) { signOut(); return; }
      setError("We could not verify your session. Sign in again to continue.");
      setChecking(false);
    });
    return () => { active = false; };
  }, [student]);

  const submit = async event => {
    event.preventDefault();
    setError("");
    if (password.length < 8 || new TextEncoder().encode(password).length > 72 ||
        password === roll || password === current || !password.trim()) {
      setError("Choose at least 8 characters, different from your roll and current password (maximum 72 bytes).");
      return;
    }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      const result = await changePasswordRequest(current, password);
      if (!result.token) { signOut(); return; }
      setAuthItem("marksPortalToken", result.token);
      const profile = result.profile || {};
      for (const [key, field] of Object.entries({ marksPortalName: "name", marksPortalEmail: "email", marksPortalPhone: "phone", marksPortalProfileImage: "profileImage", marksPortalUsername: "username" })) {
        if (Object.hasOwn(profile, field)) setAuthItem(key, profile[field]);
      }
      setAuthItem("marksPortalPasswordSetupRequired", null);
      navigate("/student/dashboard", { replace: true });
    } catch (err) {
      if (err?.response?.status === 401) {
        signOut();
        return;
      }
      setError(err?.response?.data?.message || "Password could not be changed. Please try again.");
    } finally { setBusy(false); }
  };

  if (!student) return <Navigate to="/login" replace />;
  const inputClass = "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-500/10 dark:border-slate-700 dark:bg-slate-950";
  return (
    <main className="min-h-screen grid place-items-center bg-slate-50 p-4 dark:bg-[#020617] dark:text-slate-100">
      <section className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-violet-100 bg-gradient-to-br from-violet-50 to-white p-7 dark:border-slate-800 dark:from-violet-950/45 dark:to-slate-900">
          <span className="inline-grid h-12 w-12 place-items-center rounded-2xl bg-violet-600 text-white shadow-lg shadow-violet-500/20">
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 018 0v3m-4 4v3" strokeLinecap="round"/></svg>
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Set your personal password</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">This step is required before accessing your courses and marks.</p>
          {roll && <p className="mt-3 text-xs font-semibold text-violet-700 dark:text-violet-300">Student ID · {roll}</p>}
        </div>
        <div className="p-6 sm:p-7">
          {error && <div role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}
          {checking ? <p role="status" className="text-sm text-slate-500">Checking session…</p> : authorized && (
            <form onSubmit={submit} className="space-y-4">
              <label className="block text-sm font-semibold">Current password
                <input className={inputClass+" mt-1.5"} type={visible?"text":"password"} autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} required />
                <span className="mt-1.5 block text-xs font-normal text-slate-500 dark:text-slate-400">For a new or teacher-reset account, enter your roll number.</span>
              </label>
              <label className="block text-sm font-semibold">New password
                <input className={inputClass+" mt-1.5"} type={visible?"text":"password"} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} />
                <span className="mt-1.5 block text-xs font-normal text-slate-500 dark:text-slate-400">Use at least 8 characters. Do not use your roll number.</span>
              </label>
              <label className="block text-sm font-semibold">Confirm password
                <input className={inputClass+" mt-1.5"} type={visible?"text":"password"} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)} /> Show passwords</label>
              <button disabled={busy} className="w-full rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50">{busy?"Saving…":"Set password & continue"}</button>
            </form>
          )}
          <button type="button" onClick={signOut} className="mt-4 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Sign out</button>
        </div>
      </section>
    </main>
  );
}
