import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import {
  getStudentForm, listStudentForms, reportFormMembership, submitStudentForm, updateStudentGroupMembers,
} from '../services/portalFormService';

const control = 'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const secondary = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-indigo-400 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800';
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40';
const panel = 'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';
const formatDate = (date) => date ? new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'No deadline';
const getError = (error) => error?.response?.data?.message || error?.message || 'Something went wrong. Please try again.';
const displayStudent = (student) => `${student?.username || student?.roll || ''} · ${student?.name || ''}`;
const idOf = (student) => String(student?._id || student?.id || student || '');

export default function StudentFormsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const formId = params.get('form');
  const [forms, setForms] = useState([]);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [groupName, setGroupName] = useState('');
  const [members, setMembers] = useState([]);
  const [editingMembers, setEditingMembers] = useState(false);
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState({});

  const refresh = useCallback(async () => setForms(await listStudentForms()), []);
  const refreshDetail = useCallback(async (id) => {
    const result = await getStudentForm(id);
    setDetail(result);
    return result;
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    refresh().catch((error) => { if (active) setMessage(getError(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);
  useEffect(() => {
    if (!formId) { setDetail(null); setEditingMembers(false); return; }
    let active = true;
    setLoading(true); setDetail(null); setMessage(''); setAnswers({}); setFiles({});
    setGroupName(''); setMemberSearch(''); setMembers([]); setEditingMembers(false);
    getStudentForm(formId).then((data) => {
      if (!active) return;
      setDetail(data);
      setMembers(data.selfId ? [String(data.selfId)] : []);
    }).catch((error) => { if (active) setMessage(getError(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [formId]);

  const open = (id) => setParams(id ? { form: id } : {});
  const form = detail?.form;
  const my = detail?.mySubmission;
  const selfId = String(detail?.selfId || '');
  const me = detail?.students?.find((student) => idOf(student) === selfId);
  const regularSize = form?.groupRules?.regularSize || 4;
  const specialSize = form?.groupRules?.specialSize || 5;
  const ownsRegularSlot = Boolean(my && !my.isSpecialGroup);
  const ownsSpecialSlot = Boolean(my?.isSpecialGroup);
  const specialAvailable = (detail?.specialRemaining || 0) > 0 || ownsSpecialSlot;
  const regularAvailable = detail?.regularRemaining == null || detail.regularRemaining > 0 || ownsRegularSlot;
  const maxSize = Math.max(regularAvailable ? regularSize : 0, specialAvailable ? specialSize : 0, editingMembers ? my?.members?.length || 0 : 0);
  const validGroupSize = (regularAvailable && members.length === regularSize) || (specialAvailable && members.length === specialSize);
  const isClosed = form?.status !== 'published' || (form?.dueAt && Date.now() >= new Date(form.dueAt).getTime());
  const visibleStudents = useMemo(() => (detail?.students || []).filter((student) =>
    `${student.roll} ${student.name}`.toLowerCase().includes(memberSearch.toLowerCase())), [detail, memberSearch]);
  const filteredForms = forms.filter((item) => `${item.title} ${item.course?.code || ''} ${item.course?.title || ''}`.toLowerCase().includes(search.toLowerCase()));

  const beginEdit = () => {
    setMessage(''); setMemberSearch(''); setEditingMembers(true);
    setMembers((my?.members || []).map(idOf)); setGroupName(my?.groupName || '');
  };
  const toggleMember = (id) => setMembers((current) => {
    const key = String(id);
    if (!editingMembers && key === selfId) return current;
    if (current.includes(key)) return current.filter((value) => value !== key);
    return current.length < maxSize ? [...current, key] : current;
  });
  const reload = async () => Promise.all([refresh(), refreshDetail(formId)]);
  const submit = async (event) => {
    event.preventDefault(); setMessage('');
    if (form.type === 'group' && (!validGroupSize || !members.includes(selfId))) {
      setMessage(`Select ${regularSize}${specialAvailable ? ` or ${specialSize}` : ''} members including yourself.`); return;
    }
    setBusy(true);
    try {
      await submitStudentForm(formId, { answers, members: form.type === 'group' ? members : [], groupName }, files);
      await reload();
      await Swal.fire({ icon: 'success', title: 'Submitted successfully', text: form.type === 'group' ? 'Your group is registered. Other members do not need to submit.' : 'Your response is recorded.' });
    } catch (error) { setMessage(getError(error)); }
    finally { setBusy(false); }
  };
  const saveMembers = async (nextMembers = members, nextName = groupName, alreadyConfirmed = false) => {
    if (!nextMembers.length && !alreadyConfirmed) {
      const confirmation = await Swal.fire({ icon: 'warning', title: 'Dissolve the entire group?', text: 'All members will be released and the group registration will be deleted.', showCancelButton: true, confirmButtonText: 'Dissolve group', confirmButtonColor: '#dc2626' });
      if (!confirmation.isConfirmed) return;
    }
    setBusy(true); setMessage('');
    try {
      await updateStudentGroupMembers(formId, my._id, nextMembers, nextName);
      await reload();
      setEditingMembers(false);
      await Swal.fire({ icon: 'success', title: nextMembers.includes(selfId) ? 'Group updated' : 'Membership updated', text: nextMembers.includes(selfId) ? 'Every group member can see the changes.' : 'You are no longer in this group and can join another available group.' });
    } catch (error) { setMessage(getError(error)); }
    finally { setBusy(false); }
  };
  const leaveGroup = async () => {
    const result = await Swal.fire({ icon: 'warning', title: 'Leave this group?', text: 'You will be released to join another group. Your former group will need to replace you.', showCancelButton: true, confirmButtonText: 'Leave group', confirmButtonColor: '#d97706' });
    if (result.isConfirmed) await saveMembers((my.members || []).map(idOf).filter((id) => id !== selfId), my.groupName || '', true);
  };
  const reportIssue = async () => {
    const result = await Swal.fire({ title: 'Report incorrect group membership', input: 'textarea', inputLabel: 'Explain what happened', inputPlaceholder: 'I did not agree to join this group…', inputValidator: (value) => !value || value.trim().length < 10 ? 'Please provide at least 10 characters.' : undefined, showCancelButton: true, confirmButtonText: 'Submit issue', confirmButtonColor: '#4f46e5' });
    if (!result.isConfirmed) return;
    try { await reportFormMembership(formId, result.value); await refreshDetail(formId); await Swal.fire({ icon: 'success', title: 'Issue sent', text: 'Your teacher can now review your group membership.' }); }
    catch (error) { setMessage(getError(error)); }
  };

  const groupNotices = (detail?.notices || []).filter((n) => n.audience === 'group');
  const individualNotices = (detail?.notices || []).filter((n) => n.audience === 'student');
  const classNotices = (detail?.notices || []).filter((n) => n.audience === 'all');

  const roster = (editing) => <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-lg font-bold">{editing ? 'Edit your group members' : 'Choose your group'}</h3>
        <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          {editing ? 'Any current group member can update the roster before the deadline. Students already in other groups do not appear.' : `Your account is included automatically. Select ${regularSize - 1}${specialAvailable ? ` or ${specialSize - 1}` : ''} classmates.`}
        </p>
      </div>
      <span className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">{members.length} selected</span>
    </div>
    <div className="flex flex-wrap gap-2 text-sm"><span className="rounded-lg bg-slate-100 px-3 py-2 dark:bg-slate-800">Regular group · {regularSize} members</span>{form.groupRules.specialLimit > 0 && <span className="rounded-lg bg-amber-50 px-3 py-2 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300">Exception · {specialSize} members</span>}</div>
    {!editing && <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-sm dark:border-indigo-500/25 dark:bg-indigo-500/5"><span className="font-semibold">Included automatically:</span> {me ? displayStudent(me) : 'Your account'}</div>}
    {form.groupNameEnabled !== false && <label className="block space-y-2 text-sm font-semibold">Group name<input className={control} maxLength={100} placeholder="e.g. Group Alpha" required value={groupName} onChange={(event) => setGroupName(event.target.value)} /></label>}
    <label className="block space-y-2 text-sm font-semibold">Find available students<input className={control} placeholder="Search by roll or name" value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} /></label>
    <div className="grid max-h-96 grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2 xl:grid-cols-3">
      {visibleStudents.filter((student) => editing || idOf(student) !== selfId).map((student) => {
        const selected = members.includes(idOf(student));
        const locked = !editing && idOf(student) === selfId;
        const disabled = locked || (!selected && members.length >= maxSize);
        return <label key={idOf(student)} className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-3 text-sm transition ${disabled && !selected ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'} ${selected ? 'border-indigo-400 bg-indigo-50/70 dark:border-indigo-500/50 dark:bg-indigo-500/10' : 'border-slate-200 hover:border-indigo-300 dark:border-slate-700'}`}>
          <input className="h-4 w-4 shrink-0 accent-indigo-600" type="checkbox" checked={selected} disabled={disabled} onChange={() => toggleMember(idOf(student))}/>
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{student.name}</span><span className="block text-xs text-slate-500">{student.roll}</span></span>
          {idOf(student) === selfId && <span className="text-xs text-indigo-600 dark:text-indigo-300">You</span>}
        </label>;
      })}
      {visibleStudents.filter((student) => editing || idOf(student) !== selfId).length === 0 && <p className="col-span-full py-6 text-center text-sm text-slate-500">No available students match your search.</p>}
    </div>
    <p className={`text-sm ${validGroupSize ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
      {validGroupSize ? 'Group size matches the configured quota.' : `Complete a ${regularSize}-member group${specialAvailable ? ` or a ${specialSize}-member exception` : ''}. You can save an incomplete group while editing, but it must be completed before the deadline.`}
    </p>
  </div>;

  return <div className="w-full min-w-0 space-y-5 text-slate-800 dark:text-slate-100">
    <header className={`${panel} flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-7`}>
      <div><p className="text-xs font-bold uppercase tracking-[0.13em] text-indigo-600 dark:text-indigo-300">Student workspace</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Forms & tasks</h1><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Group formation, submissions and assigned topics for your courses.</p></div>
      <button type="button" className={secondary} onClick={() => formId ? open('') : navigate('/student/dashboard')}>← {formId ? 'All forms' : 'Dashboard'}</button>
    </header>
    {message && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300">{message}</div>}
    {!formId ? <section className={`${panel} p-5 sm:p-6`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Your course forms</h2><p className="text-sm text-slate-500">{forms.length} forms available</p></div><input className={`${control} sm:w-80`} placeholder="Search course or form…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {loading ? <Empty text="Loading forms…" /> : !filteredForms.length ? <Empty text="No published forms found for your courses." /> : <div className="space-y-3">{filteredForms.map((item) => <div key={item._id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/40 px-4 py-4 transition hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-950/30 dark:hover:border-indigo-500/40">
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold">{item.title}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.mySubmission ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/10 dark:text-indigo-300'}`}>{item.mySubmission ? item.type === 'group' ? 'Group registered' : 'Completed' : item.status === 'published' && (!item.dueAt || new Date(item.dueAt).getTime() > Date.now()) ? 'Open' : 'Closed'}</span></div><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{item.course?.code} · {item.course?.title} <span className="mx-1">·</span> {formatDate(item.dueAt)}</p></div>
        <button type="button" className={secondary} onClick={() => open(item._id)}>{item.mySubmission ? 'View details' : 'Open form'} →</button>
      </div>)}</div>}
    </section> : loading ? <Empty text="Loading form…" /> : detail ? <div className="space-y-5">
      <section className={`${panel} px-5 py-5 sm:px-7`}><div className="flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400"><span>{form.type === 'group' ? 'Group formation' : form.type === 'submission' ? 'Work submission' : 'General form'}</span><span>·</span><span>{formatDate(form.dueAt)}</span><span>·</span><span>{isClosed ? 'Closed' : 'Open'}</span></div><h2 className="mt-2 text-2xl font-bold tracking-tight">{form.title}</h2>{form.description && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">{form.description}</p>}</section>
      {detail.notices?.length > 0 && <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-bold">Your topics & instructions</h3><p className="text-sm text-slate-500 dark:text-slate-400">Your group and personal assignments, clearly separated.</p></div><span className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">{detail.notices.length} updates</span></div>
        {(groupNotices.length > 0 || individualNotices.length > 0) && <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2"><TopicColumn title="Group topics" caption="Shared with every member of your group" notices={groupNotices} accent="group" /><TopicColumn title="Individual topics" caption="Only you can see these assignments" notices={individualNotices} accent="individual" /></div>}
        {classNotices.length > 0 && <div className={`${panel} px-5 py-4`}><h4 className="mb-3 text-base font-bold">Class instructions</h4><div className="space-y-3">{classNotices.map((item) => <TopicCard key={item._id} notice={item} accent="class" />)}</div></div>}
      </section>}
      {my && !editingMembers ? <section className={`${panel} space-y-5 p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">✓</span><div><h3 className="text-lg font-bold">{form.type === 'group' ? 'Your group is registered' : 'Submission received'}</h3><p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Registered by {displayStudent(my.createdByStudent || my.submittedBy)}. No duplicate submission needed.</p></div></div>
          {form.type === 'group' && !isClosed && <div className="flex flex-wrap gap-2"><button type="button" className={primary} onClick={beginEdit}>Edit group</button><button type="button" className={secondary} onClick={leaveGroup} disabled={busy}>Leave group</button></div>}
        </div>
        {form.type === 'group' && <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-4 dark:border-slate-700 dark:bg-slate-950/30"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-base font-bold">{my.groupName || 'Your registered group'}</h4><span className="text-sm text-slate-500">{my.members?.length || 0} members</span></div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{my.members?.map((member) => <div key={idOf(member)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium dark:border-slate-700 dark:bg-slate-900">{displayStudent(member)}{idOf(member) === selfId && <span className="ml-1 text-xs text-indigo-500">(You)</span>}</div>)}</div></div>}
        {form.fields?.filter((field) => field.type !== 'file' && my.answers?.[field.key] !== undefined).map((field) => <p key={field.key} className="text-sm"><span className="text-slate-500">{field.label}: </span><b>{Array.isArray(my.answers[field.key]) ? my.answers[field.key].join(', ') : String(my.answers[field.key])}</b></p>)}
        {my.attachments?.map((file, index) => <a key={index} className="block text-sm font-semibold text-indigo-600 underline dark:text-indigo-300" rel="noreferrer" target="_blank" href={file.url || '#'}>View uploaded file: {file.filename}</a>)}
        {form.type === 'group' && my.members?.length !== (my.isSpecialGroup ? specialSize : regularSize) && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300">Your group has {my.members?.length} members. Please complete its membership before the deadline.</p>}
        {form.type === 'group' && <div className="border-t border-slate-200 pt-4 dark:border-slate-700"><p className="mb-2 text-sm text-slate-500">{isClosed ? 'The edit deadline has passed. Need a correction?' : 'Incorrectly added to a group or found a wrong member?'}</p><button type="button" className={`${secondary} border-rose-200 text-rose-600 dark:border-rose-800 dark:text-rose-300`} onClick={reportIssue}>Report membership issue</button>{detail.disputes?.map((issue) => <p key={issue._id} className="mt-3 text-sm text-slate-500">Issue: {issue.status}{issue.teacherReply ? ` · ${issue.teacherReply}` : ' · Awaiting review'}</p>)}</div>}
      </section> : my && editingMembers ? <section className={`${panel} p-5 sm:p-6`}>
        {roster(true)}
        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700"><button type="button" className={secondary} onClick={() => { setEditingMembers(false); setMessage(''); }}>Cancel</button><button type="button" className={primary} disabled={busy || (form.groupNameEnabled !== false && !!members.length && !groupName.trim())} onClick={() => saveMembers()}>{busy ? 'Saving…' : 'Save group changes'}</button></div>
      </section> : isClosed ? <Empty text="This form is no longer accepting new submissions. If you have a group issue, contact your teacher." /> : <form onSubmit={submit} className={`${panel} space-y-5 p-5 sm:p-6`}>
        {form.type === 'group' && roster(false)}
        {form.fields?.length > 0 && <div className="space-y-5 border-t border-slate-200 pt-5 dark:border-slate-700"><h3 className="text-lg font-bold">Questions</h3>{form.fields.map((field) => <StudentField key={field.key} field={field} value={answers[field.key]} onChange={(value) => setAnswers((current) => ({ ...current, [field.key]: value }))} file={files[field.key]} onFile={(value) => setFiles((current) => ({ ...current, [field.key]: value }))}/>)}</div>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-700"><p className="text-sm text-slate-500">One submission registers the whole group. Members can edit until the deadline.</p><button type="submit" disabled={busy || (form.type === 'group' && !validGroupSize)} className={primary}>{busy ? 'Submitting…' : form.type === 'group' ? 'Register group' : 'Submit form'}</button></div>
      </form>}
    </div> : null}
  </div>;
}

function TopicCard({ notice, accent }) {
  // Earlier assignments stored the same text as heading and instructions.
  // Display those once rather than repeating the same topic on two lines.
  const legacyDuplicate = !notice.value && notice.kind === 'topic' &&
    notice.title?.trim() && notice.title.trim() === notice.message?.trim();
  const headline = legacyDuplicate ? 'Assigned topic' : (notice.title || 'Teacher instruction');
  const topicValue = notice.value || (legacyDuplicate ? notice.title : '');
  const instructions = legacyDuplicate ? '' : notice.message;
  return <article className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-4 dark:border-slate-700 dark:bg-slate-950/35">
    <p className={`text-xs font-semibold uppercase tracking-wide ${accent === 'group' ? 'text-indigo-600 dark:text-indigo-300' : accent === 'individual' ? 'text-sky-600 dark:text-sky-300' : 'text-slate-500'}`}>{headline}</p>
    {topicValue ? <p className="mt-2 text-lg font-bold leading-snug">{topicValue}</p> : null}
    {instructions && <p className={`whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300 ${topicValue ? 'mt-2' : 'mt-1'}`}>{instructions}</p>}
    <p className="mt-3 text-xs text-slate-500">Assigned {formatDate(notice.createdAt)}</p>
  </article>;
}
function TopicColumn({ title, caption, notices, accent }) {
  return <section className={`${panel} overflow-hidden`}>
    <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${accent === 'group' ? 'bg-indigo-500' : 'bg-sky-500'}`}/><div className="min-w-0 flex-1"><h4 className="text-base font-bold">{title}</h4><p className="text-sm text-slate-500">{caption}</p></div><span className="rounded-lg bg-slate-100 px-2.5 py-1 text-sm font-bold dark:bg-slate-800">{notices.length}</span></div>
    <div className="space-y-3 p-4">{notices.length ? notices.map((item) => <TopicCard key={item._id} notice={item} accent={accent}/>) : <p className="px-2 py-6 text-center text-sm text-slate-500">No {accent} topics assigned yet.</p>}</div>
  </section>;
}
function StudentField({ field, value, onChange, file, onFile }) {
  return <div className="space-y-2"><label htmlFor={`form-answer-${field.key}`} className="block text-sm font-semibold">{field.label} {field.required && <span className="text-rose-600">*</span>}</label>{field.hint && <p className="text-sm text-slate-500">{field.hint}</p>}
    {['short_text', 'email', 'number', 'date'].includes(field.type) && <input id={`form-answer-${field.key}`} className={control} type={{ short_text: 'text', email: 'email', number: 'number', date: 'date' }[field.type]} required={field.required} value={value ?? ''} onChange={(event) => onChange(event.target.value)}/>}
    {field.type === 'long_text' && <textarea id={`form-answer-${field.key}`} className={control} rows={4} required={field.required} value={value ?? ''} onChange={(event) => onChange(event.target.value)}/>}
    {field.type === 'select' && <select id={`form-answer-${field.key}`} className={control} required={field.required} value={value ?? ''} onChange={(event) => onChange(event.target.value)}><option value="">Choose an option</option>{field.options?.map((option) => <option key={option}>{option}</option>)}</select>}
    {field.type === 'radio' && <div className="grid gap-2 sm:grid-cols-2">{field.options?.map((option) => <label key={option} className="flex items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm dark:border-slate-700"><input type="radio" name={`question-${field.key}`} required={field.required} checked={value === option} onChange={() => onChange(option)}/>{option}</label>)}</div>}
    {field.type === 'multi_select' && <div className="grid gap-2 sm:grid-cols-2">{field.options?.map((option) => <label key={option} className="flex items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm dark:border-slate-700"><input type="checkbox" checked={(value || []).includes(option)} onChange={(event) => onChange(event.target.checked ? [...(value || []), option] : (value || []).filter((item) => item !== option))}/>{option}</label>)}</div>}
    {field.type === 'checkbox' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!value} required={field.required} onChange={(event) => onChange(event.target.checked)}/> I confirm</label>}
    {field.type === 'file' && <><input id={`form-answer-${field.key}`} className={control} type="file" required={field.required} onChange={(event) => onFile(event.target.files?.[0] || null)}/><p className="text-sm text-slate-500">{file ? `${file.name} · ${(file.size / 1048576).toFixed(1)} MB` : 'Maximum 20 MB per file.'}</p></>}
  </div>;
}
function Empty({ text }) { return <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">{text}</p>; }
