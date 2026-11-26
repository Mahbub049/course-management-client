import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import {
  assignFormTopics, createTeacherForm, deleteFormNotice, deleteFormSubmission, deleteTeacherForm,
  getCourseFormRoster, getTeacherForm, listTeacherForms, postFormNotice, resolveFormDispute,
  updateGroupMembers, updateTeacherForm,
} from '../../services/portalFormService';

const fieldTypes = [
  ['short_text', 'Short answer'], ['long_text', 'Paragraph'], ['email', 'Email address'],
  ['number', 'Number'], ['date', 'Date picker'], ['select', 'Dropdown'],
  ['radio', 'Multiple choice · one answer'], ['multi_select', 'Checkboxes · multiple answers'],
  ['checkbox', 'Confirmation checkbox'], ['file', 'File upload'],
];
const choiceTypes = ['select', 'radio', 'multi_select'];
const uid = () => `field_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
const newField = (type = 'short_text', label = '') => ({ key: uid(), label, type, required: false, hint: '', options: choiceTypes.includes(type) ? ['Option 1', 'Option 2'] : [] });
const makeForm = (type = 'group', count = 0) => {
  const plan = recommendedGroups(count, 4);
  return { title: '', description: '', type, status: 'draft', dueAt: '', groupNameEnabled: true,
    groupRules: { regularSize: 4, regularLimit: plan?.regular ?? null, specialSize: 5, specialLimit: plan?.exceptions ?? 0 },
    fields: type === 'submission' ? [newField('short_text', 'Submission title'), { ...newField('file', 'Upload your work'), required: true }] : [],
  };
};
function recommendedGroups(students, size, special = size + 1) {
  if (!Number.isInteger(students) || students < 1 || size < 2 || special < 2 || special === size) return null;
  for (let exceptions = 0; exceptions <= Math.ceil(students / special); exceptions += 1) {
    const remainder = students - exceptions * special;
    if (remainder >= 0 && remainder % size === 0) return { regular: remainder / size, exceptions, special };
  }
  return null;
}
const input = 'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const btn = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:hover:text-indigo-300';
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50';
const formatDate = (value) => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'No deadline';
const errorMessage = (e) => e?.response?.data?.message || e?.message || 'Could not complete this request.';
const idOf = (item) => String(item?._id || item?.id || item || '');
const displayUser = (user) => user ? `${user.username || user.roll || ''} · ${user.name || ''}` : 'Unknown student';
const displayAnswer = (value) => Array.isArray(value) ? value.join(', ') : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value ?? '—');
const emptyTopics = () => ({ groupOn: true, individualOn: false, groups: [], students: [], targetGroup: null, groupTitle: '', groupValue: '', groupMessage: '', individualTitle: '', individualValue: '', individualMessage: '', individualRows: {}, search: '' });

export default function TabForms({ course }) {
  const [forms, setForms] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [details, setDetails] = useState(null);
  const [editing, setEditing] = useState(null);
  const [rosterCount, setRosterCount] = useState(null);
  const [templatePicker, setTemplatePicker] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState({ audience: 'all', targetId: '', message: '' });
  const [rosterSearch, setRosterSearch] = useState('');
  const [subTab, setSubTab] = useState('responses');
  const [memberEditor, setMemberEditor] = useState(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [topics, setTopics] = useState(null);
  const [dragIndex, setDragIndex] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const fieldsRef = useRef(null);
  const previousPositions = useRef(null);

  const reloadList = useCallback(async () => {
    const data = await listTeacherForms(course._id);
    setForms(Array.isArray(data) ? data : []);
  }, [course._id]);
  const reloadDetail = useCallback(async (id) => setDetails(await getTeacherForm(id)), []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([listTeacherForms(course._id), getCourseFormRoster(course._id)]).then(([list, roster]) => {
      if (active) { setForms(Array.isArray(list) ? list : []); setRosterCount(roster.studentCount); }
    }).catch((e) => { if (active) setMessage(errorMessage(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [course._id]);

  const handleError = (e) => setMessage(errorMessage(e));
  const reset = () => { setSelectedId(''); setEditing(null); setDetails(null); setTemplatePicker(false); setMessage(''); };
  const openDetails = async (id) => {
    setMessage(''); setEditing(null); setTemplatePicker(false); setSelectedId(id); setDetails(null); setSubTab('responses');
    try { await reloadDetail(id); } catch (e) { handleError(e); }
  };
  const openEdit = (form) => {
    setSelectedId(''); setDetails(null); setTemplatePicker(false); setMessage('');
    setEditing({ ...form,
      groupNameEnabled: form.groupNameEnabled !== false,
      dueAt: form.dueAt ? new Date(new Date(form.dueAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '',
      groupRules: { regularSize: 4, regularLimit: null, specialSize: 5, specialLimit: 0, ...(form.groupRules || {}) },
      fields: (form.fields || []).map((f) => ({ ...f, options: [...(f.options || [])] })),
    });
  };
  const createFromTemplate = (type) => openEdit(makeForm(type, rosterCount));
  const saveForm = async (event) => {
    event.preventDefault(); setWorking(true); setMessage('');
    try {
      const data = { ...editing, dueAt: editing.dueAt ? new Date(editing.dueAt).toISOString() : null };
      const saved = editing._id ? await updateTeacherForm(editing._id, data) : await createTeacherForm(course._id, data);
      await reloadList(); await openDetails(saved._id);
    } catch (e) { handleError(e); } finally { setWorking(false); }
  };
  const changeField = (idx, patch) => setEditing((form) => ({ ...form, fields: form.fields.map((field, i) => i === idx ? { ...field, ...patch } : field) }));
  const removeField = (idx) => setEditing((form) => ({ ...form, fields: form.fields.filter((_, i) => i !== idx) }));
  const capturePositions = () => { if (fieldsRef.current) previousPositions.current = new Map(Array.from(fieldsRef.current.querySelectorAll('[data-field-key]')).map((element) => [element.dataset.fieldKey, element.getBoundingClientRect().top])); };
  const moveField = (start, destination) => {
    if (destination < 0 || destination >= editing.fields.length || start === destination) return;
    capturePositions();
    setEditing((form) => {
      const fields = [...form.fields];
      const [item] = fields.splice(start, 1);
      fields.splice(destination, 0, item);
      return { ...form, fields };
    });
  };
  useLayoutEffect(() => {
    if (!fieldsRef.current || !previousPositions.current) return;
    fieldsRef.current.querySelectorAll('[data-field-key]').forEach((element) => {
      const old = previousPositions.current.get(element.dataset.fieldKey);
      if (old === undefined) return;
      const diff = old - element.getBoundingClientRect().top;
      if (Math.abs(diff) > 1 && element.animate) element.animate([
        { transform: `translateY(${diff}px)` }, { transform: 'translateY(0)' },
      ], { duration: 230, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    });
    previousPositions.current = null;
  }, [editing?.fields]);
  const dropQuestion = (event) => {
    event.preventDefault();
    if (dragIndex !== null && dropTarget) {
      let target = dropTarget.index + (dropTarget.after ? 1 : 0);
      if (target > dragIndex) target -= 1;
      moveField(dragIndex, target);
    }
    setDragIndex(null); setDropTarget(null);
  };
  const deleteForm = async (form) => {
    const result = await Swal.fire({ title: 'Delete this form?', text: 'Only forms without submissions can be deleted.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Delete', confirmButtonColor: '#dc2626' });
    if (!result.isConfirmed) return;
    setWorking(true); setMessage('');
    try { await deleteTeacherForm(form._id); reset(); await reloadList(); }
    catch (e) { handleError(e); } finally { setWorking(false); }
  };
  const changeStatus = async (status) => {
    setWorking(true); setMessage('');
    try { await updateTeacherForm(details.form._id, { ...details.form, status }); await Promise.all([reloadList(), reloadDetail(details.form._id)]); }
    catch (e) { handleError(e); } finally { setWorking(false); }
  };
  const addInstruction = async (event) => {
    event.preventDefault(); setWorking(true); setMessage('');
    try { await postFormNotice(details.form._id, notice); setNotice({ audience: 'all', targetId: '', message: '' }); await reloadDetail(details.form._id); }
    catch (e) { handleError(e); } finally { setWorking(false); }
  };
  const removeInstruction = async (id) => {
    try { await deleteFormNotice(details.form._id, id); await reloadDetail(details.form._id); }
    catch (e) { handleError(e); }
  };
  const removeSubmission = async (response) => {
    const result = await Swal.fire({ icon: 'warning', title: 'Remove this response?', text: 'For groups, this releases every member and removes the uploaded files.', showCancelButton: true, confirmButtonText: 'Remove response', confirmButtonColor: '#dc2626' });
    if (!result.isConfirmed) return;
    try { await deleteFormSubmission(details.form._id, response._id); await Promise.all([reloadDetail(details.form._id), reloadList()]); }
    catch (e) { handleError(e); }
  };
  const updateMembership = async (submissionId, memberIds, groupName) => {
    setWorking(true); setMessage('');
    try { await updateGroupMembers(details.form._id, submissionId, memberIds, groupName); setMemberEditor(null); await Promise.all([reloadDetail(details.form._id), reloadList()]); }
    catch (e) { handleError(e); } finally { setWorking(false); }
  };
  const removeOneMember = async (response, member) => {
    const result = await Swal.fire({ icon: 'warning', title: `Remove ${member.name || member.username}?`, text: 'This student will become available to other groups immediately. The group may remain incomplete.', showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'Remove member' });
    if (result.isConfirmed) updateMembership(response._id, response.members.filter((m) => idOf(m) !== idOf(member)).map(idOf));
  };
  const openGroupTopics = (submission) => {
    setMessage('');
    setTopics({ ...emptyTopics(), targetGroup: submission._id, groups: [submission._id],
      individualRows: Object.fromEntries((submission.members || []).map((member) =>
        [idOf(member), { title: '', value: '', message: '' }])) });
  };
  const saveTopics = async (event) => {
    event.preventDefault(); setWorking(true); setMessage('');
    try {
      const groupTopics = topics.groupOn && details.form.type === 'group'
        ? topics.groups.map((targetId) => ({ targetId, title: topics.groupTitle, value: topics.groupValue, message: topics.groupMessage })) : [];
      const individualTopics = topics.targetGroup
        ? (topics.individualOn ? Object.entries(topics.individualRows).map(([targetId, fields]) => ({ targetId, ...fields })) : [])
        : ((topics.individualOn || details.form.type !== 'group')
          ? topics.students.map((targetId) => ({ targetId, title: topics.individualTitle, value: topics.individualValue, message: topics.individualMessage })) : []);
      await assignFormTopics(details.form._id, { groupTopics, individualTopics });
      setTopics(null); setSubTab('instructions'); await reloadDetail(details.form._id);
    } catch (e) { handleError(e); } finally { setWorking(false); }
  };

  const students = useMemo(() => (details?.students || []).filter((s) => `${s.roll} ${s.name}`.toLowerCase().includes(rosterSearch.toLowerCase())), [details, rosterSearch]);
  const count = forms.reduce((sum, form) => sum + (form.responseCount || 0), 0);
  const remainingSpecial = details?.form?.type === 'group' ? Math.max(0, details.form.groupRules.specialLimit - details.form.specialTaken) : 0;
  const answerColumns = details?.form?.fields?.filter((f) => f.type !== 'file') || [];
  const existingResponses = (editing?._id && forms.find((f) => f._id === editing._id)?.responseCount) || 0;
  const plan = editing?.type === 'group' && rosterCount !== null ? recommendedGroups(rosterCount, editing.groupRules.regularSize, editing.groupRules.specialSize) : null;
  const manuallyCovered = editing?.type === 'group' && editing.groupRules.regularLimit != null ? editing.groupRules.regularLimit * editing.groupRules.regularSize + editing.groupRules.specialLimit * editing.groupRules.specialSize : null;
  const manualFits = manuallyCovered !== null && manuallyCovered === rosterCount;

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-200">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div><h2 className="text-lg font-bold tracking-tight">Forms & tasks</h2><p className="mt-1 text-sm text-slate-500">Group registration, custom questions, uploaded work, and targeted topics.</p></div>
        <div className="flex items-center gap-2">{(editing || selectedId) && <button type="button" className={btn} onClick={reset}>All forms</button>}
          <button type="button" className={primary} onClick={() => setTemplatePicker(true)}>+ New form</button></div>
      </header>
      {message && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300">{message}</div>}

      {editing ? <form onSubmit={saveForm} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <label className="space-y-1.5 text-sm font-bold">Form title<input className={input} maxLength={160} required placeholder="e.g. Presentation group formation" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })}/></label>
          <label className="space-y-1.5 text-sm font-bold">Template<select className={input} value={editing.type} disabled={!!existingResponses} onChange={(e) => setEditing({ ...editing, type: e.target.value })}><option value="group">Group formation</option><option value="general">General form</option><option value="submission">Submission form</option></select></label>
        </div>
        <label className="block space-y-1.5 text-sm font-bold">Instructions<textarea className={input} rows={2} maxLength={3000} placeholder="Briefly describe what students need to do" value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })}/></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1.5 text-sm font-bold">Deadline (optional)<input className={input} type="datetime-local" value={editing.dueAt || ''} onChange={(e) => setEditing({ ...editing, dueAt: e.target.value })}/></label>
          <label className="space-y-1.5 text-sm font-bold">Visibility<select className={input} value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}><option value="draft">Draft · Only teachers</option><option value="published">Published · Accepting responses</option><option value="closed">Closed · Read only</option></select></label></div>
        {editing.type === 'group' && <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-500/25 dark:bg-indigo-500/5">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold">Group formation rules</h3><p className="mt-1 text-sm text-slate-500">Based on {rosterCount ?? '…'} currently enrolled students. You can override the suggestion.</p></div>
            {plan && !existingResponses && <button className={btn} type="button" onClick={() => setEditing({ ...editing, groupRules: { regularSize: editing.groupRules.regularSize, regularLimit: plan.regular, specialSize: editing.groupRules.specialSize, specialLimit: plan.exceptions } })}>Use recommendation</button>}</div>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">{[['regularSize', 'Members per group'], ['regularLimit', 'Regular group quota'], ['specialSize', 'Exception group size'], ['specialLimit', 'Exception groups']].map(([key, label]) => <label className="space-y-1 text-sm font-semibold" key={key}>{label}<input className={input} type="number" disabled={!!existingResponses && key !== 'regularLimit'} min={key.endsWith('Limit') ? 0 : 2} max={key.endsWith('Limit') ? 100 : 30} placeholder={key === 'regularLimit' ? 'Unlimited' : ''} value={editing.groupRules[key] ?? ''} onChange={(e) => { const value = key === 'regularLimit' && e.target.value === '' ? null : Number(e.target.value); setEditing((f) => { const groupRules = { ...f.groupRules, [key]: value }; if (key === 'regularSize') { groupRules.specialSize = Math.min(30, value + 1); const suggested = recommendedGroups(rosterCount, value); groupRules.regularLimit = suggested?.regular ?? null; groupRules.specialLimit = suggested?.exceptions ?? 0; } return { ...f, groupRules }; }); }}/></label>)}</div>
          <p className={`mt-3 text-sm font-semibold ${manualFits ? 'text-indigo-700 dark:text-indigo-300' : 'text-amber-700 dark:text-amber-300'}`}>{rosterCount === null ? 'Reading course enrollment…' : manualFits ? `${editing.groupRules.regularLimit} groups of ${editing.groupRules.regularSize} + ${editing.groupRules.specialLimit} groups of ${editing.groupRules.specialSize} = ${rosterCount} students. Both quotas are enforced.` : editing.groupRules.regularLimit === null ? 'Regular group quota is unrestricted on this form. Set a quota to reserve capacity for exception groups.' : `Your limits cover ${manuallyCovered} of ${rosterCount} students. Suggested: ${plan ? `${plan.regular} regular and ${plan.exceptions} exceptional groups` : 'no exact split with these sizes'}.`}</p>
          <label className="mt-4 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={editing.groupNameEnabled !== false} onChange={(e) => setEditing({ ...editing, groupNameEnabled: e.target.checked })}/> Ask students for a group name <span className="font-normal text-slate-500">(optional; members still register without one)</span></label>
          {!!existingResponses && <p className="mt-2 text-sm text-slate-500">Existing group sizes and exceptional quotas are locked. You can set the regular quota (not below the number already formed), or edit memberships under Responses.</p>}
        </section>}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold">Questions <span className="font-normal text-slate-500">· {editing.fields.length}</span></h3><p className="mt-0.5 text-sm text-slate-500">Drag the handle to reorder. Use arrows for keyboard or touch devices.</p></div><button className={btn} type="button" disabled={!!existingResponses} onClick={() => setEditing((f) => ({ ...f, fields: [...f.fields, newField()] }))}>+ Add question</button></div>
          <div ref={fieldsRef} className="space-y-2" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropTarget(null); }}>
            {editing.fields.map((field, idx) => <div key={field.key} data-field-key={field.key} className={`relative rounded-2xl border bg-white p-3 transition-colors duration-150 dark:bg-slate-900 ${dragIndex === idx ? 'border-indigo-400 opacity-45 dark:border-indigo-400' : 'border-slate-200 dark:border-slate-700'}`} onDragOver={(e) => { if (dragIndex === null) return; e.preventDefault(); const rect = e.currentTarget.getBoundingClientRect(); setDropTarget({ index: idx, after: e.clientY > rect.top + rect.height / 2 }); }} onDrop={dropQuestion}>
              {dropTarget?.index === idx && dragIndex !== idx && <div className={`pointer-events-none absolute inset-x-2 z-10 h-1 rounded-full bg-indigo-500 shadow-[0_0_0_3px_rgba(99,102,241,0.13)] ${dropTarget.after ? '-bottom-1' : '-top-1'}`}/>}
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-500">
                <span draggable={!existingResponses} onDragStart={(e) => { capturePositions(); setDragIndex(idx); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', field.key); }} onDragEnd={() => { setDragIndex(null); setDropTarget(null); }} title="Drag question to reorder" role="button" tabIndex={0} aria-label={`Drag question ${idx + 1}`} className={`rounded-lg px-2 py-1 text-base leading-none ${existingResponses ? 'opacity-40' : 'cursor-grab hover:bg-indigo-50 active:cursor-grabbing dark:hover:bg-indigo-500/10'}`}>⠿</span>
                <span className="flex-1">Question {idx + 1}</span>
                <button aria-label="Move question up" type="button" disabled={!!existingResponses || idx === 0} onClick={() => moveField(idx, idx - 1)} className="rounded-lg px-2 py-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800">↑</button>
                <button aria-label="Move question down" type="button" disabled={!!existingResponses || idx === editing.fields.length - 1} onClick={() => moveField(idx, idx + 1)} className="rounded-lg px-2 py-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800">↓</button>
                <button type="button" disabled={!!existingResponses} className="ml-1 text-rose-600 disabled:opacity-30" onClick={() => removeField(idx)}>Remove</button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_240px]"><input required disabled={!!existingResponses} className={input} placeholder="Write your question…" maxLength={180} value={field.label} onChange={(e) => changeField(idx, { label: e.target.value })}/>
                <select disabled={!!existingResponses} className={input} value={field.type} onChange={(e) => { const type = e.target.value; changeField(idx, { type, options: choiceTypes.includes(type) ? (field.options?.length ? field.options : ['Option 1', 'Option 2']) : [] }); }}>{fieldTypes.map(([value, title]) => <option value={value} key={value}>{title}</option>)}</select></div>
              <div className="mt-2 flex flex-wrap items-center gap-3"><label className="flex items-center gap-1.5 text-sm"><input type="checkbox" disabled={!!existingResponses} checked={!!field.required} onChange={(e) => changeField(idx, { required: e.target.checked })}/> Required</label><input disabled={!!existingResponses} className={`${input} flex-1`} placeholder="Description or help text (optional)" maxLength={250} value={field.hint || ''} onChange={(e) => changeField(idx, { hint: e.target.value })}/></div>
              {choiceTypes.includes(field.type) && <div className="mt-3 rounded-xl border border-slate-100 p-3 dark:border-slate-800"><p className="mb-2 text-sm font-bold text-slate-500">Answer choices · {field.type === 'select' ? 'dropdown' : field.type === 'radio' ? 'select one' : 'select many'}</p><div className="space-y-1.5">{(field.options || []).map((option, n) => <div className="flex items-center gap-2" key={n}><span className="w-5 text-center text-sm text-slate-400">{field.type === 'radio' ? '◯' : field.type === 'multi_select' ? '□' : `${n + 1}.`}</span><input className={input} disabled={!!existingResponses} required value={option} onChange={(e) => changeField(idx, { options: field.options.map((o, i) => i === n ? e.target.value : o) })} placeholder={`Option ${n + 1}`}/><button title="Remove option" aria-label={`Remove option ${n + 1}`} type="button" disabled={!!existingResponses || field.options.length <= 1} onClick={() => changeField(idx, { options: field.options.filter((_, i) => i !== n) })} className="rounded-lg px-2 py-1.5 text-rose-500 disabled:opacity-30">×</button></div>)}</div><button type="button" disabled={!!existingResponses || field.options.length >= 30} onClick={() => changeField(idx, { options: [...field.options, `Option ${field.options.length + 1}`] })} className="mt-3 text-sm font-semibold text-indigo-600 disabled:opacity-30 dark:text-indigo-300">+ Add another option</button></div>}
              {field.type === 'file' && <p className="mt-2 text-sm text-slate-500">Students see a file picker. Documents and archives up to 20 MB are supported; no choices needed.</p>}
              {!existingResponses && <div className="mt-3 border-t border-slate-100 pt-2 dark:border-slate-800"><p className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-400">Student preview</p><QuestionPreview field={field}/></div>}
            </div>)}
          </div>
          {!editing.fields.length && <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-slate-700">No questions yet. Add a question or use a simple group registration with member selection only.</p>}
        </section>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"><button className={btn} type="button" onClick={reset}>Cancel</button><button className={primary} type="submit" disabled={working}>{working ? 'Saving…' : editing._id ? 'Save changes' : 'Create form'}</button></div>
      </form> : selectedId ? !details ? <Empty text="Loading form…" /> : <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-bold">{details.form.title}</h3><Status status={details.form.status}/></div><p className="mt-1 whitespace-pre-wrap text-sm text-slate-500">{details.form.description || 'No additional instructions.'}</p><p className="mt-2 text-sm text-slate-500">{formatDate(details.form.dueAt)} · {details.submissions.length} responses{details.form.type === 'group' ? ` · ${remainingSpecial} exceptional slot(s) left` : ''}</p></div>
          <div className="flex flex-wrap gap-2"><button className={primary} type="button" onClick={() => { setMessage(''); setTopics({ ...emptyTopics(), groupOn: details.form.type === 'group' && details.submissions.length > 0, individualOn: details.form.type !== 'group' }); }}>+ Assign topics</button><button className={btn} type="button" onClick={() => openEdit(details.form)}>Edit form</button>{details.form.status !== 'published' && <button className={btn} type="button" disabled={working} onClick={() => changeStatus('published')}>Publish</button>}{details.form.status === 'published' && <button className={btn} type="button" disabled={working} onClick={() => changeStatus('closed')}>Close form</button>}</div></div>
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-700">{[['responses', `Responses · ${details.submissions.length}`], ['instructions', `Topics & instructions · ${details.notices.length}`], ['issues', `Membership issues · ${details.disputes.filter((d) => d.status === 'open').length}`], ['students', `Students · ${details.students.length}`]].map(([id, name]) => <button key={id} className={`rounded-lg px-3 py-2 text-sm font-semibold ${subTab === id ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`} onClick={() => setSubTab(id)} type="button">{name}</button>)}</div>
        {subTab === 'responses' && <div className="space-y-3">{!details.submissions.length ? <Empty text="No responses yet. Students' groups and uploads will appear here."/> : details.submissions.map((s, idx) => <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700" key={s._id}>
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="flex items-center gap-2 text-base font-bold">{details.form.type === 'group' ? s.groupName || `Group ${idx + 1}` : displayUser(s.submittedBy)}{s.isSpecialGroup && <span className="rounded-md bg-amber-100 px-2 py-1 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">Exception group</span>}{details.form.type === 'group' && s.members?.length !== (s.isSpecialGroup ? details.form.groupRules.specialSize : details.form.groupRules.regularSize) && <span className="rounded-md bg-rose-100 px-2 py-1 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">Incomplete · {s.members?.length} members</span>}</p><p className="mt-1 text-sm text-slate-500">Created by {displayUser(s.createdByStudent || s.submittedBy)} · {formatDate(s.createdAt)}</p></div>
            <div className="flex flex-wrap items-center gap-2">{details.form.type === 'group' && <><button type="button" className={`${primary} !px-3.5`} onClick={() => openGroupTopics(s)}>+ Assign topics</button><button type="button" className={btn} onClick={() => { setMemberSearch(''); setMemberEditor({ submission: s, ids: (s.members || []).map(idOf), groupName: s.groupName || '' }); }}>Edit members</button></>}<button type="button" className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/70 dark:text-rose-400 dark:hover:bg-rose-950/30" onClick={() => removeSubmission(s)}><svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16m-10 4v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>Remove</button></div></div>
          {details.form.type === 'group' && <div className="mt-3 flex flex-wrap gap-1.5">{(s.members || []).map((member) => <span key={member._id} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium dark:bg-slate-800">{displayUser(member)}<button type="button" aria-label={`Remove ${member.name || member.username}`} title="Remove this member" className="ml-1 rounded px-1 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950" onClick={() => removeOneMember(s, member)}>×</button></span>)}</div>}
          {(answerColumns.length > 0 || s.attachments?.length > 0) && <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 text-sm dark:border-slate-800 sm:grid-cols-2">{answerColumns.filter((f) => s.answers?.[f.key] !== undefined).map((f) => <div key={f.key}><span className="text-slate-500">{f.label}:</span> <span className="font-semibold">{displayAnswer(s.answers[f.key])}</span></div>)}{(s.attachments || []).map((f, j) => <a className="font-semibold text-indigo-600 underline dark:text-indigo-300" href={f.url || '#'} key={j} rel="noreferrer" target="_blank">{f.filename} · View file</a>)}</div>}
        </section>)}</div>}
        {subTab === 'instructions' && <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-bold">Assigned topics and instructions</h4><p className="mt-1 text-sm text-slate-500">Each student sees only their group and individual assignments.</p></div><button type="button" className={primary} onClick={() => { setMessage(''); setTopics({ ...emptyTopics(), groupOn: details.form.type === 'group' && details.submissions.length > 0, individualOn: details.form.type !== 'group' }); }}>Assign topics</button></div>
          <form onSubmit={addInstruction} className="grid gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700"><h4 className="text-sm font-bold">Quick instruction (no topic title)</h4><div className="grid gap-2 sm:grid-cols-2"><select className={input} value={notice.audience} onChange={(e) => setNotice({ ...notice, audience: e.target.value, targetId: '' })}><option value="all">Everyone in course</option>{details.form.type === 'group' && <option value="group">One group</option>}<option value="student">One student</option></select>{notice.audience !== 'all' && <select required className={input} value={notice.targetId} onChange={(e) => setNotice({ ...notice, targetId: e.target.value })}><option value="">Choose {notice.audience}</option>{(notice.audience === 'student' ? details.students : details.submissions).map((item) => <option key={item._id || item.id} value={item._id || item.id}>{notice.audience === 'student' ? `${item.roll} · ${item.name}` : `${item.groupName || 'Unnamed group'} · ${item.members?.length} members`}</option>)}</select>}</div><textarea required className={input} maxLength={3000} rows={2} placeholder="Write a note or instruction…" value={notice.message} onChange={(e) => setNotice({ ...notice, message: e.target.value })}/><div className="flex justify-end"><button className={btn} disabled={working} type="submit">Send instruction</button></div></form>
          {(details.notices || []).map((n) => <div key={n._id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"><div><span className="text-sm font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">{n.kind === 'topic' ? 'Assigned topic' : 'Instruction'} · {n.audience === 'all' ? 'Everyone' : n.audience === 'group' ? `Group: ${details.submissions.find((s) => idOf(s) === idOf(n.targetId))?.groupName || 'Group'}` : `Student: ${details.students.find((s) => idOf(s) === idOf(n.targetId))?.name || 'Student'}`}</span>{n.title && <p className="mt-1 text-sm font-semibold">{n.title}</p>}{n.value && <p className="mt-1 text-base font-bold">{n.value}</p>}{n.message && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{n.message}</p>}</div><button className="shrink-0 text-sm text-rose-600" type="button" onClick={() => removeInstruction(n._id)}>Remove</button></div>)}
        </div>}
        {subTab === 'issues' && <div className="space-y-3">{!details.disputes.length ? <Empty text="No membership disputes."/> : details.disputes.map((d) => <div className="rounded-xl border border-rose-200 p-4 dark:border-rose-900/30" key={d._id}><div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-bold">{displayUser(d.reportedBy)}</p><Status status={d.status}/></div><p className="mt-2 whitespace-pre-wrap text-sm">{d.message}</p>{d.teacherReply && <p className="mt-2 text-sm text-slate-500">Teacher response: {d.teacherReply}</p>}{d.status === 'open' && <button className={`${btn} mt-3`} type="button" onClick={async () => { const response = await Swal.fire({ title: 'Resolve membership issue', input: 'textarea', inputLabel: 'Reply to student', showCancelButton: true, confirmButtonText: 'Mark resolved' }); if (!response.isConfirmed) return; try { await resolveFormDispute(details.form._id, d._id, response.value || 'Reviewed by teacher.'); await reloadDetail(details.form._id); } catch (e) { handleError(e); } }}>Reply & resolve</button>}</div>)}</div>}
        {subTab === 'students' && <div className="space-y-3"><input className={input} placeholder="Search roll or name" value={rosterSearch} onChange={(e) => setRosterSearch(e.target.value)}/><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{students.map((s) => <div key={s.id} className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"><b>{s.roll}</b> · {s.name}</div>)}</div></div>}
      </div> : <div className="space-y-3"><div className="flex gap-4 border-b border-slate-100 pb-3 text-sm text-slate-500 dark:border-slate-800"><span><b className="text-slate-800 dark:text-slate-100">{forms.length}</b> forms</span><span><b className="text-slate-800 dark:text-slate-100">{count}</b> responses</span><span>{rosterCount ?? '…'} enrolled students</span></div>
        {loading ? <Empty text="Loading forms…"/> : !forms.length ? <Empty text="No forms yet. Create a group registration, file submission, or general questionnaire."/> : forms.map((form) => <div key={form._id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-4 dark:border-slate-800"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold">{form.title}</h3><Status status={form.status}/><span className="rounded-md border border-slate-200 px-2 py-0.5 text-sm capitalize dark:border-slate-700">{form.type === 'group' ? 'Group formation' : form.type === 'submission' ? 'Submission' : 'General'}</span></div><p className="mt-1 text-sm text-slate-500">{form.responseCount || 0} responses · {formatDate(form.dueAt)}</p></div><div className="flex gap-2"><button type="button" className={primary} onClick={() => openDetails(form._id)}>Manage</button><button type="button" className={btn} onClick={() => openEdit(form)}>Edit</button>{!form.responseCount && <button type="button" disabled={working} className={`${btn} text-rose-600`} onClick={() => deleteForm(form)}>Delete</button>}</div></div>)}
      </div>}

      {templatePicker && <Modal title="Choose a form template" subtitle="Start with the structure you need. Every template can be customized." onClose={() => setTemplatePicker(false)}><div className="grid gap-2 sm:grid-cols-3">{[
        ['group', 'Group formation', 'Students pick available members. Automatic quotas, optional name, one response per group.', '♧'],
        ['general', 'General form', 'Surveys, feedback, applications, polls and custom questions for each student.', '▤'],
        ['submission', 'Submission form', 'Collect individual work, files and supporting information with a deadline.', '⇧'],
      ].map(([type, title, text, symbol]) => <button type="button" key={type} onClick={() => createFromTemplate(type)} className="rounded-2xl border border-slate-200 p-4 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:hover:bg-indigo-500/10"><span className="text-xl text-indigo-600">{symbol}</span><p className="mt-2 text-sm font-bold">{title}</p><p className="mt-1 text-sm leading-relaxed text-slate-500">{text}</p></button>)}</div></Modal>}

      {memberEditor && details && <Modal title={`Edit ${memberEditor.submission.groupName || 'group'} members`} subtitle="Changes take effect immediately for every student. Incomplete groups can be repaired later." onClose={() => setMemberEditor(null)}><div className="space-y-3">{message && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-2 text-sm text-rose-700 dark:border-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{message}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{memberEditor.ids.length} members selected</p><span className="text-sm text-slate-500">Regular: {details.form.groupRules.regularSize} · Exception: {details.form.groupRules.specialSize}</span></div>
        {details.form.groupNameEnabled !== false && <label className="block space-y-1 text-sm font-semibold">Group name<input maxLength={100} className={input} value={memberEditor.groupName} onChange={(e) => setMemberEditor((old) => ({ ...old, groupName: e.target.value }))}/></label>}
        <input value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} className={input} placeholder="Find by student name or roll"/>
        <div className="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">{details.students.filter((student) => `${student.roll} ${student.name}`.toLowerCase().includes(memberSearch.toLowerCase()) &&
          !details.submissions.some((s) => idOf(s) !== idOf(memberEditor.submission) && s.members.some((m) => idOf(m) === idOf(student)))).map((student) => { const selected = memberEditor.ids.includes(idOf(student)); const inOther = false; return <label key={student.id} className={`flex items-center gap-2 rounded-xl border p-2.5 text-sm ${inOther ? 'cursor-not-allowed border-slate-100 opacity-45 dark:border-slate-800' : selected ? 'border-indigo-300 bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-500/10' : 'border-slate-200 dark:border-slate-700'}`}><input type="checkbox" disabled={inOther} checked={selected} onChange={(e) => setMemberEditor((old) => ({ ...old, ids: e.target.checked ? [...old.ids, idOf(student)] : old.ids.filter((id) => id !== idOf(student)) }))}/><span className="min-w-0 flex-1"><b>{student.roll}</b> · {student.name}</span>{inOther && <span>Assigned</span>}</label>; })}</div>
        {memberEditor.ids.length && memberEditor.ids.length !== details.form.groupRules.regularSize && memberEditor.ids.length !== details.form.groupRules.specialSize && <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">This group will be marked incomplete until its membership is corrected.</p>}
        {!memberEditor.ids.length && <p className="text-sm font-semibold text-rose-600">Saving an empty group will dissolve it and release all members.</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800"><button type="button" className={btn} onClick={() => setMemberEditor(null)}>Cancel</button><button disabled={working} type="button" className={primary} onClick={() => updateMembership(memberEditor.submission._id, memberEditor.ids, memberEditor.groupName)}>{working ? 'Saving…' : 'Save membership'}</button></div>
      </div></Modal>}

      {topics && details && <TopicAssignmentModal
        details={details} topics={topics} setTopics={setTopics} message={message}
        onClose={() => setTopics(null)} onSubmit={saveTopics} working={working}
      />}

    </div>
  );
}

function TopicAssignmentModal({ details, topics, setTopics, message, onClose, onSubmit, working }) {
  const isGroup = details.form.type === 'group';
  const focusedGroup = topics.targetGroup ? details.submissions.find((s) => idOf(s) === topics.targetGroup) : null;
  const canSubmit = (topics.groupOn && topics.groups.length) || ((topics.individualOn || !isGroup) && (focusedGroup ? focusedGroup.members?.length : topics.students.length));
  const change = (patch) => setTopics((current) => ({ ...current, ...patch }));
  const setIndividualRow = (userId, patch) => setTopics((current) => ({ ...current,
    individualRows: { ...current.individualRows, [userId]: { ...current.individualRows[userId], ...patch } },
  }));
  return <Modal title={focusedGroup ? `Topics for ${focusedGroup.groupName || 'Group'}` : 'Assign presentation or assignment topics'}
    subtitle={focusedGroup ? 'Assign a shared group topic and optionally a different topic for each member.' : 'Choose groups or students and send their topics together.'}
    onClose={onClose} wide>
    <form className="space-y-5" onSubmit={onSubmit}>
      {message && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{message}</p>}
      {isGroup && <section className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700 sm:p-5">
        <label className="flex items-center gap-3 text-base font-bold"><input className="h-4 w-4 accent-indigo-600" type="checkbox" checked={topics.groupOn} onChange={(e) => change({ groupOn: e.target.checked })}/>Group topic</label>
        {topics.groupOn && <>
          {!focusedGroup && <div><p className="mb-2 text-sm font-medium">Choose registered groups</p><div className="flex max-h-40 flex-wrap gap-2 overflow-auto">{details.submissions.map((s, i) => <label key={s._id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${topics.groups.includes(s._id) ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-500/10' : 'border-slate-200 dark:border-slate-700'}`}><input type="checkbox" checked={topics.groups.includes(s._id)} onChange={(e) => setTopics((t) => ({ ...t, groups: e.target.checked ? [...t.groups, s._id] : t.groups.filter((id) => id !== s._id) }))}/>{s.groupName || `Group ${i + 1}`} · {s.members.length} members</label>)}</div></div>}
          {focusedGroup && <p className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-sm dark:border-indigo-500/30 dark:bg-indigo-500/10">Sharing this assignment with all {focusedGroup.members.length} members of <b>{focusedGroup.groupName || 'the selected group'}</b>.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-semibold">Heading<input className={input} required maxLength={160} placeholder="Group Presentation Topic" value={topics.groupTitle} onChange={(e) => change({ groupTitle: e.target.value })}/></label>
            <label className="space-y-1.5 text-sm font-semibold">Topic / value<input className={input} required maxLength={500} placeholder="Amplitude Modulation" value={topics.groupValue} onChange={(e) => change({ groupValue: e.target.value })}/></label>
          </div>
          <label className="block space-y-1.5 text-sm font-semibold">Detailed instructions <span className="font-normal text-slate-500">(optional)</span><textarea className={input} rows={3} maxLength={3000} placeholder="Requirements, reference materials, or presentation guidelines…" value={topics.groupMessage} onChange={(e) => change({ groupMessage: e.target.value })}/></label>
        </>}
      </section>}
      <section className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700 sm:p-5">
        <label className="flex items-center gap-3 text-base font-bold"><input className="h-4 w-4 accent-indigo-600" type="checkbox" checked={topics.individualOn || !isGroup} disabled={!isGroup} onChange={(e) => change({ individualOn: e.target.checked })}/>Assign individual topics</label>
        {(topics.individualOn || !isGroup) && (focusedGroup ? <div className="space-y-4">
          <p className="text-sm text-slate-500">Give each group member a separate heading, topic and optional instructions. All fields are independent.</p>
          {focusedGroup.members.map((student, index) => {
            const studentId = idOf(student);
            const row = topics.individualRows[studentId] || { title: '', value: '', message: '' };
            return <div key={studentId} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-700 dark:bg-slate-950/30">
              <div className="mb-3 flex items-center gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">{index + 1}</span><p className="text-sm font-bold">{displayUser(student)}</p></div>
              <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1.5 text-sm font-semibold">Heading<input className={input} required maxLength={160} placeholder="Individual Presentation Topic" value={row.title} onChange={(e) => setIndividualRow(studentId, { title: e.target.value })}/></label><label className="space-y-1.5 text-sm font-semibold">Topic / value<input className={input} required maxLength={500} placeholder="Frequency Modulation" value={row.value} onChange={(e) => setIndividualRow(studentId, { value: e.target.value })}/></label></div>
              <label className="mt-3 block space-y-1.5 text-sm font-semibold">Detailed instructions <span className="font-normal text-slate-500">(optional)</span><textarea rows={2} className={input} maxLength={3000} placeholder="Personal instructions, if needed…" value={row.message} onChange={(e) => setIndividualRow(studentId, { message: e.target.value })}/></label>
            </div>;
          })}
        </div> : <>
          <p className="text-sm text-slate-500">Selected students receive the same individual topic. For different topics per member, use Assign topics on an individual group.</p>
          <input className={input} placeholder="Search students by name or roll" value={topics.search} onChange={(e) => change({ search: e.target.value })}/>
          <div className="grid max-h-40 gap-2 overflow-y-auto sm:grid-cols-2">{details.students.filter((s) => `${s.roll} ${s.name}`.toLowerCase().includes(topics.search.toLowerCase())).map((student) => <label key={idOf(student)} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"><input type="checkbox" checked={topics.students.includes(idOf(student))} onChange={(e) => setTopics((t) => ({ ...t, students: e.target.checked ? [...t.students, idOf(student)] : t.students.filter((id) => id !== idOf(student)) }))}/><span className="truncate">{displayUser(student)}</span></label>)}</div>
          <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1.5 text-sm font-semibold">Heading<input className={input} required maxLength={160} placeholder="Individual Presentation Topic" value={topics.individualTitle} onChange={(e) => change({ individualTitle: e.target.value })}/></label><label className="space-y-1.5 text-sm font-semibold">Topic / value<input className={input} required maxLength={500} placeholder="Amplitude Modulation" value={topics.individualValue} onChange={(e) => change({ individualValue: e.target.value })}/></label></div>
          <label className="block space-y-1.5 text-sm font-semibold">Detailed instructions <span className="font-normal text-slate-500">(optional)</span><textarea className={input} rows={3} maxLength={3000} placeholder="Optional instructions" value={topics.individualMessage} onChange={(e) => change({ individualMessage: e.target.value })}/></label>
        </>)}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700"><p className="max-w-lg text-sm text-slate-500">Students receive a one-time dashboard notification. Topics remain visible in their Forms workspace.</p><div className="flex gap-2"><button type="button" className={btn} onClick={onClose}>Cancel</button><button type="submit" className={primary} disabled={working || !canSubmit}>{working ? 'Assigning…' : 'Assign topics'}</button></div></div>
    </form>
  </Modal>;
}

function QuestionPreview({ field }) {
  if (field.type === 'file') return <input className={input} type="file" disabled/>;
  if (field.type === 'long_text') return <textarea className={input} rows={2} disabled placeholder="Student types a paragraph here"/>;
  if (field.type === 'checkbox') return <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled/> I confirm</label>;
  if (field.type === 'multi_select' || field.type === 'radio') return <div className="flex flex-wrap gap-3">{(field.options || []).filter(Boolean).map((value, i) => <label className="flex items-center gap-1.5 text-sm" key={i}><input type={field.type === 'radio' ? 'radio' : 'checkbox'} name={`preview-${field.key}`} disabled/>{value}</label>)}</div>;
  if (field.type === 'select') return <select disabled className={input}><option>Choose an option</option>{(field.options || []).filter(Boolean).map((option, i) => <option key={i}>{option}</option>)}</select>;
  return <input disabled className={input} type={{ date: 'date', email: 'email', number: 'number' }[field.type] || 'text'} placeholder={field.type === 'email' ? 'name@example.com' : 'Student answer'}/>;
}
function Modal({ title, subtitle, onClose, children, wide = false }) {
  return <div role="presentation" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? 'max-w-5xl' : 'max-w-3xl'} max-h-[min(90vh,900px)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:p-5`}><div className="mb-4 flex items-start justify-between gap-3"><div><h3 className="text-base font-bold">{title}</h3>{subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}</div><button aria-label="Close" type="button" className={btn} onClick={onClose}>✕</button></div>{children}</div></div>;
}
function Status({ status }) { const variant = status === 'published' ? 'border-emerald-200 text-emerald-700 dark:border-emerald-600 dark:text-emerald-300' : status === 'open' ? 'border-rose-200 text-rose-600' : 'border-slate-200 text-slate-500 dark:border-slate-700'; return <span className={`rounded-full border px-2 py-0.5 text-sm font-semibold capitalize ${variant}`}>{status}</span>; }
function Empty({ text }) { return <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700">{text}</p>; }
