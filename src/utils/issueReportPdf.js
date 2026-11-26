import { jsPDF } from 'jspdf';
import { attendanceIssueRefs } from './issueAccess';

const INK = '#17253b', MUTED = '#58677c', ACCENT = '#5145a5', LINE = '#dce3ec';
const TYPE = { all: 'All issues', marks: 'Marks', attendance: 'Attendance', general: 'General' };
const STATUS = { all: 'All statuses', open: 'Open', in_review: 'In review', resolved: 'Resolved', rejected: 'Rejected' };
const safe = (v, fallback = 'Not recorded') => String(v ?? '').trim() || fallback;
const date = (v) => {
  if (!v || Number.isNaN(new Date(v).getTime())) return 'Not recorded';
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }).format(new Date(v));
};
const categoryOf = issue => issue.category || 'marks';
const courseLabel = c => `${safe(c?.code)} - ${safe(c?.title)} | Intake ${safe(c?.intake, '-')} / Section ${safe(c?.section, '-')}${c?.shift ? ` / ${c.shift}` : ''}`;
const filenamePart = v => String(v || '').replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '');

// Native PDF text for ASCII; browser shaping for Bangla and other Unicode.
// Only non-ASCII lines are rasterized, so English text stays searchable.
function makeTextTools(doc) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  const scale = 3;
  const ascii = value => /^[\x20-\x7e]*$/.test(value);
  const font = (size, bold) => `${bold ? '600' : '400'} ${size * scale}px Arial, "Noto Sans Bengali", "Nirmala UI", sans-serif`;
  function width(value, size, bold = false) {
    if (ascii(value)) { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); return doc.getTextWidth(value); }
    ctx.font = font(size, bold); return ctx.measureText(value).width / scale;
  }
  function draw(value, x, baseline, size = 10, color = INK, bold = false) {
    if (!value) return;
    if (ascii(value)) {
      doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); doc.text(value, x, baseline); return;
    }
    const w = width(value, size, bold);
    canvas.width = Math.ceil((w + 3) * scale); canvas.height = Math.ceil(size * 2 * scale);
    ctx.font = font(size, bold); ctx.fillStyle = color; ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, scale, size * 1.25 * scale);
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', x - 1, baseline - size * 1.25, canvas.width / scale, canvas.height / scale, undefined, 'FAST');
  }
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const graphemes = s => segmenter ? Array.from(segmenter.segment(s), part => part.segment) : Array.from(s);
  function wrap(value, max, size = 10, bold = false) {
    const lines = [];
    for (const paragraph of String(value ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')) {
      let line = '';
      for (const word of paragraph.trim().split(/\s+/u)) {
        const next = line ? `${line} ${word}` : word;
        if (width(next, size, bold) <= max) { line = next; continue; }
        if (line) lines.push(line);
        line = '';
        if (width(word, size, bold) <= max) { line = word; continue; }
        for (const part of graphemes(word)) {
          if (line && width(line + part, size, bold) > max) { lines.push(line); line = ''; }
          line += part;
        }
      }
      lines.push(line);
    }
    return lines;
  }
  return { draw, wrap, width };
}

export function createIssueReportPdf(report, teacher = {}) {
  const issues = report.issues || [], courses = report.courses || [], filters = report.filters || {};
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait', compress: true });
  doc.setProperties({ title: 'Student Issue Report', subject: 'Student applications and teacher responses', author: safe(teacher.name, 'Course Teacher') });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 38, CW = W - M * 2;
  const { draw, wrap, width } = makeTextTools(doc);
  const term = `${safe(filters.semester, '')} ${safe(filters.year, '')}`.trim();
  const generated = date(report.generatedAt || new Date());
  const isAll = filters.courseId === 'all';
  let y = 0, issueIndex = 0;
  function rule(at) { doc.setDrawColor(LINE); doc.setLineWidth(0.65); doc.line(M, at, W - M, at); }
  function header(first = false) {
    doc.setFillColor('#18263c'); doc.rect(0, 0, W, first ? 113 : 73, 'F');
    doc.setFillColor('#8e8bdf'); doc.rect(M, 24, 4, first ? 64 : 32, 'F');
    draw('BANGLADESH UNIVERSITY OF BUSINESS AND TECHNOLOGY', M + 14, 34, 8.6, '#d7e0ee', true);
    draw('Student Issue Report', M + 14, first ? 65 : 55, first ? 24 : 15, '#ffffff', true);
    if (first) draw('APPLICATIONS  /  REVIEW  /  RESOLUTION', M + 14, 88, 9, '#d7e0ee');
    y = first ? 137 : 95;
  }
  function newPage(continuation = false) {
    doc.addPage(); header();
    if (continuation) { draw(`APPLICATION ${String(issueIndex).padStart(3, '0')}  /  CONTINUED`, M, y, 9, ACCENT, true); y += 22; }
  }
  function ensure(space, continuation = false) { if (y + space > H - 53) newPage(continuation); }
  function textBlock(value, { x = M, max = CW, size = 10, color = INK, bold = false, leading = 16, continued = false } = {}) {
    for (const line of wrap(value, max, size, bold)) { ensure(leading + 3, continued); draw(line, x, y, size, color, bold); y += leading; }
  }
  function field(label, value, continued = false) {
    ensure(44, continued);
    draw(label.toUpperCase(), M + 12, y, 8, MUTED, true); y += 16;
    textBlock(safe(value), { x: M + 12, max: CW - 24, continued }); y += 7;
  }
  header(true);
  textBlock(`${term}  /  ${TYPE[filters.category] || 'All issues'}  /  ${STATUS[filters.status] || 'All statuses'}`, { size: 13, bold: true, leading: 19 });
  textBlock(`Prepared by: ${safe(teacher.name, 'Course Teacher')}${teacher.department ? ` | ${teacher.department}` : ''}`, { size: 10, color: MUTED });
  textBlock(`Generated: ${generated} (Bangladesh time)`, { size: 9, color: MUTED });
  y += 3;
  textBlock(isAll ? `Course scope: All courses in this semester (${courses.length})` : `Course scope: ${courseLabel(courses[0])}`, { size: 10, leading: 16 });
  y += 10;
  const totals = [['TOTAL', issues.length], ['OPEN', issues.filter(i => i.status === 'open').length], ['IN REVIEW', issues.filter(i => i.status === 'in_review').length], ['RESOLVED', issues.filter(i => i.status === 'resolved').length], ['REJECTED', issues.filter(i => i.status === 'rejected').length]];
  ensure(67);
  const tileW = (CW - 4 * 7) / 5;
  totals.forEach(([label, count], index) => {
    const x = M + index * (tileW + 7);
    doc.setFillColor(index === 0 ? '#eae9f7' : '#f2f5f9'); doc.roundedRect(x, y, tileW, 52, 6, 6, 'F');
    draw(label, x + 9, y + 16, 7.5, MUTED, true); draw(String(count), x + 9, y + 39, 19, index === 0 ? ACCENT : INK, true);
  });
  y += 69;
  // The summary uses exactly the same filtered applications as the register.
  const categories = ['attendance', 'marks', 'general'];
  const statuses = ['open', 'in_review', 'resolved', 'rejected'];
  const otherCategory = issues.some(issue => !categories.includes(categoryOf(issue)));
  const otherStatus = issues.some(issue => !statuses.includes(issue.status));
  const rowKeys = [...categories, ...(otherCategory ? ['other'] : [])];
  const statusKeys = [...statuses, ...(otherStatus ? ['other'] : [])];
  const countsFor = records => [
    ...statusKeys.map(key => records.filter(issue => key === 'other'
      ? !statuses.includes(issue.status) : issue.status === key).length),
    records.length,
  ];
  const summaryRows = rowKeys.map(key => ({
    label: TYPE[key] || 'Other',
    counts: countsFor(issues.filter(issue => key === 'other'
      ? !categories.includes(categoryOf(issue)) : categoryOf(issue) === key)),
  }));
  summaryRows.push({ label: 'Grand total', counts: countsFor(issues) });

  function drawSummaryTable() {
    const headers = ['Issue type', ...statusKeys.map(key => STATUS[key] || 'Other'), 'Total'];
    const labelW = otherStatus ? 112 : 135;
    const countW = (CW - labelW) / (headers.length - 1);
    const rowH = 31, headH = 32;
    ensure(45 + headH + summaryRows.length * rowH);
    draw('ISSUE SUMMARY', M, y, 11, ACCENT, true); y += 17;
    draw('Applications by issue type and current status', M, y, 9.5, MUTED); y += 13;
    const top = y;
    doc.setFillColor('#18263c'); doc.rect(M, y, CW, headH, 'F');
    draw(headers[0], M + 12, y + 20, 9, '#ffffff', true);
    headers.slice(1).forEach((label, i) => {
      const cx = M + labelW + countW * (i + 0.5);
      draw(label, cx - width(label, 8.5, true) / 2, y + 20, 8.5, '#ffffff', true);
    });
    y += headH;
    summaryRows.forEach((row, index) => {
      const total = index === summaryRows.length - 1;
      doc.setFillColor(total ? '#eae9f7' : index % 2 === 0 ? '#ffffff' : '#f5f7fa');
      doc.rect(M, y, CW, rowH, 'F');
      if (!total) {
        doc.setFillColor('#f0f1f9'); doc.rect(W - M - countW, y, countW, rowH, 'F');
      }
      draw(row.label, M + 12, y + 19, 10, total ? ACCENT : INK, true);
      row.counts.forEach((count, i) => {
        const label = String(count), emph = total || i === row.counts.length - 1;
        const cx = M + labelW + countW * (i + 0.5);
        draw(label, cx - width(label, 10, emph) / 2, y + 19, 10,
          emph ? ACCENT : count === 0 ? MUTED : INK, emph);
      });
      y += rowH;
      rule(y);
    });
    doc.setDrawColor(LINE); doc.setLineWidth(0.65);
    doc.rect(M, top, CW, y - top, 'S');
    y += 23;
  }
  drawSummaryTable();
  textBlock('COUNTING BASIS', { size: 8.5, color: ACCENT, bold: true, leading: 15 });
  textBlock('Counts reflect the selected semester, course, issue type and status filters. Each application is counted once, including multi-session attendance requests.', { size: 9, color: MUTED, leading: 14 });
  textBlock('Archived course and saved historical applications are included; evidence files are listed by name only.', { size: 9, color: MUTED, leading: 14 });
  y += 10;
  if (issues.length) {
    textBlock('Individual applications and teacher replies begin on the next page.', { size: 9, color: MUTED, leading: 14 });
    newPage();
    textBlock('APPLICATION REGISTER', { size: 10, color: ACCENT, bold: true }); y += 6;
  } else {
    textBlock('No applications match the selected filters.', { color: MUTED });
  }
  issues.forEach((issue, index) => {
    issueIndex = index + 1;
    const c = issue.course, student = issue.student;
    ensure(132);
    doc.setFillColor('#f1f3f8'); doc.roundedRect(M, y - 10, CW, 30, 5, 5, 'F');
    draw(`APPLICATION ${String(issueIndex).padStart(3, '0')}`, M + 12, y + 9, 9, ACCENT, true);
    const badge = `${TYPE[categoryOf(issue)] || categoryOf(issue)}  /  ${STATUS[issue.status] || safe(issue.status)}`;
    draw(badge, W - M - 12 - width(badge, 9, true), y + 9, 9, INK, true);
    y += 36;
    textBlock(`${safe(student?.name, 'Unknown student')} | Roll: ${safe(student?.roll || student?.username)}`, { x: M + 12, max: CW - 24, size: 11, bold: true, leading: 18, continued: true });
    textBlock(courseLabel(c), { x: M + 12, max: CW - 24, size: 9.5, color: MUTED, continued: true });
    textBlock(`Submitted: ${date(issue.createdAt)}  |  Last updated: ${date(issue.updatedAt)}`, { x: M + 12, max: CW - 24, size: 9, color: MUTED, continued: true });
    y += 7;
    if (categoryOf(issue) === 'attendance') {
      const refs = attendanceIssueRefs(issue);
      field(`Attendance sessions (${refs.length})`, refs.map(ref => `${date(ref.date)} / Period ${safe(ref.period, '-')}`).join('  |  ') || 'No session recorded', true);
    } else if (categoryOf(issue) === 'marks') field('Assessment', issue.assessment?.name || 'Whole course / assessment not recorded', true);
    field('Student application', issue.message || 'No message recorded.', true);
    field('Teacher reply', issue.reply || 'No reply recorded.', true);
    if (issue.attachments?.length) field(`Supporting evidence (${issue.attachments.length})`, issue.attachments.map(file => safe(file.name, 'Unnamed attachment')).join('\n'), true);
    y += 3;
    if (y + 8 < H - 53) { rule(y); y += 23; }
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); rule(H - 40);
    draw('MARKS PORTAL  /  CONFIDENTIAL STUDENT RECORD', M, H - 24, 7.5, MUTED, true);
    const page = `Page ${p} of ${pages}`;
    draw(page, W - M - width(page, 8), H - 24, 8, MUTED);
  }
  return doc;
}

export async function downloadIssueReportPdf(report, teacher) {
  // Give the browser's configured fonts a chance to load before shaping text.
  if (document.fonts?.ready) await document.fonts.ready;
  const doc = createIssueReportPdf(report, teacher);
  const filters = report.filters || {};
  const c = filters.courseId !== 'all' ? report.courses?.[0] : null;
  const filename = ['Issue_Report', filters.semester, filters.year, c ? c.code : 'All_Courses', c ? `Intake_${c.intake || 'NA'}_Sec_${c.section || 'NA'}` : '', filters.category, filters.status].map(filenamePart).filter(Boolean).join('_');
  doc.save(`${filename}.pdf`);
}
