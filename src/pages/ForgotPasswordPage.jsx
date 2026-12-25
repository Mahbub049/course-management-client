import { Link } from "react-router-dom";

export default function ForgotPasswordPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-4 dark:bg-[#020617] dark:text-slate-100">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8 2 2-2 2 1 1-3 3-1-1-3 3" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">Reset your password</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">For account security, password resets are handled by your course teacher.</p>
        <ol className="mt-5 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-950">
          <li><strong>1.</strong> Contact a teacher of one of your enrolled courses and verify your identity.</li>
          <li><strong>2.</strong> Ask the teacher to reset your password to your roll number.</li>
          <li><strong>3.</strong> Sign in and set a new personal password immediately.</li>
        </ol>
        <Link to="/login" className="mt-6 flex w-full justify-center rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white hover:bg-violet-700">Back to sign in</Link>
      </section>
    </main>
  );
}
