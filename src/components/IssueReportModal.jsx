import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { fetchTeacherCourses } from '../services/courseService';
import { fetchTeacherIssueReport } from '../services/complaintService';
import { getAuthItem } from '../utils/authStorage';

export function ReportDownloadIcon({ className = 'h-4 w-4' }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></svg>;
}
const types = [['all','All issues'], ['attendance','Attendance'], ['marks','Marks'], ['general','General']];
const statuses = [['all','All statuses'], ['open','Open'], ['in_review','In review'], ['resolved','Resolved'], ['rejected','Rejected']];
const seasonRank = { Spring: 1, Summer: 2, Fall: 3 };
const idOf = c => String(c.id || c._id);
const termOf = c => JSON.stringify([String(c.semester), String(c.year)]);
const fieldClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const labelClass = 'text-sm font-semibold text-slate-800 dark:text-slate-200';

export default function IssueReportModal({ onClose }) {
  const [courses, setCourses] = useState([]);
  const [term, setTerm] = useState('');
  const [courseId, setCourseId] = useState('all');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [downloaded, setDownloaded] = useState(null);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    Promise.all([fetchTeacherCourses(), fetchTeacherCourses({ archived: true })]).then(([current, archived]) => {
      if (!active) return;
      const list = [...new Map([...current, ...archived].filter(c => c.semester && /^\d{4}$/.test(String(c.year))).map(c => [idOf(c), c])).values()];
      list.sort((a,b) => Number(b.year)-Number(a.year) || (seasonRank[b.semester]||0)-(seasonRank[a.semester]||0) || String(a.code).localeCompare(String(b.code)));
      setCourses(list); setTerm(list.length ? termOf(list[0]) : ''); setCourseId('all');
    }).catch(err => { if (active) setError(err?.response?.data?.message || 'Could not load courses. Please retry.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const terms = useMemo(() => [...new Map(courses.map(c => [termOf(c), `${c.semester} ${c.year}`])).entries()], [courses]);
  const scoped = courses.filter(c => termOf(c) === term);
  const selected = scoped.find(c => idOf(c) === courseId);
  const change = setter => event => { setter(event.target.value); setDownloaded(null); setError(''); };
  async function download(event) {
    event.preventDefault();
    if (!term || busy || loading) return;
    setBusy(true); setError(''); setDownloaded(null);
    try {
      const [semester, year] = JSON.parse(term);
      const report = await fetchTeacherIssueReport({ semester, year, courseId, category, status });
      const { downloadIssueReportPdf } = await import('../utils/issueReportPdf');
      await downloadIssueReportPdf(report, { name: getAuthItem('marksPortalName'), department: getAuthItem('marksPortalDepartment') });
      setDownloaded(report.issues.length);
    } catch (err) { setError(err?.response?.data?.message || 'Unable to generate the PDF. Please try again.'); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={() => !busy && onClose()} className="relative z-[100]">
    <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[3px]" aria-hidden="true" />
    <div className="fixed inset-0 overflow-y-auto p-4 sm:p-8"><div className="flex min-h-full items-center justify-center">
      <DialogPanel className="w-full max-w-[580px] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start gap-4 border-b border-slate-100 px-6 py-6 dark:border-slate-800 sm:px-7">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"><ReportDownloadIcon className="h-6 w-6" /></div>
          <div className="min-w-0 flex-1"><div className="text-[10px] font-bold uppercase tracking-[.18em] text-indigo-600 dark:text-indigo-300">Issues center / Export</div><DialogTitle className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">Download issue report</DialogTitle><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Create a PDF record of student applications and replies.</p></div>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Close report dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"><svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
        </div>
        <form onSubmit={download}>
          <div className="space-y-5 px-6 py-5 sm:px-7">
            <label className="block"><span className={labelClass}>Semester</span><select required className={fieldClass} disabled={loading || busy || !terms.length} value={term} onChange={e => { change(setTerm)(e); setCourseId('all'); }}><option value="" disabled>{loading ? 'Loading semesters…' : 'Select a semester'}</option>{terms.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className="block"><span className={labelClass}>Course & section</span><select className={fieldClass} disabled={loading || busy || !term} value={courseId} onChange={change(setCourseId)}><option value="all">All courses in this semester ({scoped.length})</option>{scoped.map(c => <option key={idOf(c)} value={idOf(c)}>{c.code} — {c.title} | Intake {c.intake || '—'} · Sec {c.section || '—'} · {c.shift || 'Day'}{c.archived ? ' · Archived' : ''}</option>)}</select></label>
            <fieldset disabled={loading || busy} className="min-w-0"><legend className={labelClass}>Issue type</legend><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{types.map(([value,label]) => <label key={value} className="cursor-pointer"><input className="peer sr-only" type="radio" name="issue-report-category" value={value} checked={category === value} onChange={change(setCategory)} /><span className="block rounded-xl border border-slate-200 px-2 py-3 text-center text-xs font-semibold text-slate-600 transition peer-checked:border-indigo-400 peer-checked:bg-indigo-50 peer-checked:text-indigo-700 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 dark:border-slate-700 dark:text-slate-300 dark:peer-checked:bg-indigo-500/15 dark:peer-checked:text-indigo-200">{label}</span></label>)}</div></fieldset>
            <label className="block"><span className={labelClass}>Issue status <span className="font-normal text-slate-400">(optional)</span></span><select className={fieldClass} disabled={busy || loading} value={status} onChange={change(setStatus)}>{statuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50"><div className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">PDF</div><div><div className="text-sm font-semibold text-slate-800 dark:text-slate-200">{selected ? `${selected.code} · Section ${selected.section || '—'}` : 'Student issue register'}</div><p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">A4 · Summary counts, individual applications, attendance sessions, teacher replies and evidence filenames. Includes archived course history.</p></div></div>
            {!loading && !terms.length && !error && <p className="text-sm text-slate-500">No courses with a semester and year are available.</p>}
            {error && <div role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}{!terms.length && <button type="button" className="ml-2 underline" onClick={() => setReload(v => v+1)}>Retry</button>}</div>}
            {downloaded !== null && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">PDF generated · {downloaded} application{downloaded === 1 ? '' : 's'}{downloaded === 0 ? ' (no matching records)' : ''}.</p>}
          </div>
          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/30 sm:px-7"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">{downloaded !== null ? 'Close' : 'Cancel'}</button><button type="submit" disabled={loading || busy || !term} data-pending-label="Preparing PDF…" className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"><ReportDownloadIcon />{busy ? 'Preparing PDF…' : 'Download PDF'}</button></div>
        </form>
      </DialogPanel>
    </div></div>
  </Dialog>;
}
