// Academic calendar drives the dashboard mode; a personal exam or an
// administrative "Exam" category does not suspend the normal class workspace.
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const pad = value => String(value).padStart(2,'0');

function validIso(year, month, day) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100 ||
      !Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? `${year}-${pad(month)}-${pad(day)}` : null;
}

function parsePart(text) {
  const iso = String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return {year:+iso[1],month:+iso[2],day:+iso[3]};
  const match = String(text).trim().match(/^(\d{1,2})(?:\s+([a-z]+))?(?:\s*,?\s*(\d{4}))?$/i);
  if (!match) return null;
  const month = match[2] ? MONTHS.indexOf(match[2].toLowerCase().slice(0,3)) + 1 : null;
  if (month === 0) return null;
  return {day:+match[1],month,year:match[3] ? +match[3] : null};
}

// Supports the published calendar format (e.g. 17 – 24 December 2026),
// cross-month/year ranges, single dates and ISO dates. Never normalizes an
// impossible date into the next month.
export function parseExamPeriodRange(text, academicYear) {
  const value = String(text || '').trim().replace(/\s+/g,' ');
  if (!value) return null;
  const isoPair = value.match(/^(\d{4}-\d{2}-\d{2})\s*(?:[-–—]|\bto\b)\s*(\d{4}-\d{2}-\d{2})$/i);
  const parts = isoPair ? isoPair.slice(1) : /^\d{4}-\d{2}-\d{2}$/.test(value) ? [value] : value.split(/\s*(?:[–—-]|\bto\b)\s*/i);
  if (parts.length < 1 || parts.length > 2) return null;
  const first = parsePart(parts[0]), last = parts.length === 2 ? parsePart(parts[1]) : first;
  if (!first || !last) return null;
  const fallbackYear = /^\d{4}$/.test(String(academicYear || '')) ? Number(academicYear) : null;
  const startMonth = first.month ?? last.month, endMonth = last.month ?? first.month;
  let startYear = first.year ?? last.year ?? fallbackYear, endYear = last.year ?? first.year ?? fallbackYear;
  if (!first.year && last.year && startMonth > endMonth) startYear -= 1;
  else if (!last.year && first.year && endMonth < startMonth) endYear += 1;
  const startDate = validIso(startYear,startMonth,first.day);
  const endDate = validIso(endYear,endMonth,last.day);
  return startDate && endDate && startDate <= endDate ? {startDate,endDate} : null;
}

export function getExamPeriodKind(event = {}) {
  const title = String(event.title || '').toLowerCase().replace(/[–—-]/g,' ').replace(/\s+/g,' ').trim();
  const category = String(event.category || event.type || '').toLowerCase();
  // These activities can be categorized as Exam by the calendar importer,
  // but are not examination periods.
  if (/\b(?:preparatory|preparation|leave|deadline|submission|submit|application|payment|fees?|installment|result|results|grade|publication|publish|announcement|moderation|question paper|schedule|routine|registration|attendance|classes?|lab|practical|viva|makeup|make up|class test|quiz|ct)\b/.test(title)) return null;
  const isExam = /\b(?:exam(?:ination)?s?)\b/.test(title) || category === 'exam';
  if (!isExam) return null;
  const supplementary = /\bsupplementary\b/.test(title);
  if (/\bmid\s*term\b|\bmidterm\b|\bmid\b/.test(title)) return supplementary ? 'Supplementary Midterm' : 'Midterm';
  if (/\bfinal\b/.test(title)) return supplementary ? 'Supplementary Final' : 'Final';
  return null;
}

export function getActiveExamPeriod(calendar, date) {
  if (!calendar || calendar.published === false || !date) return null;
  const toPeriods = list => (Array.isArray(list) ? list : []).flatMap(event => {
    const kind = getExamPeriodKind(event);
    const range = kind && parseExamPeriodRange(event.dateText,calendar.academicYear);
    return range ? [{ ...range, kind, title: event.title || kind + ' Examination' }] : [];
  });
  const events = toPeriods(calendar.events);
  // Detailed official dates win over potentially stale summary copies.
  const kinds = new Set(events.map(event => event.kind));
  const periods = [...events,...toPeriods(calendar.summaries).filter(event => !kinds.has(event.kind))];
  return periods.filter(period => period.startDate <= date && date <= period.endDate)
    .sort((a,b) => b.startDate.localeCompare(a.startDate) || a.endDate.localeCompare(b.endDate))[0] || null;
}

function dutyMinutes(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match || Number(match[2]) > 59) return null;
  const hour = +match[1], minute = +match[2], meridiem = match[3]?.toUpperCase();
  if (meridiem ? (hour < 1 || hour > 12) : hour > 23) return null;
  return (meridiem ? hour % 12 + (meridiem === 'PM' ? 12 : 0) : hour) * 60 + minute;
}

function isoTomorrow(date) {
  const tomorrow = new Date(`${date}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  return tomorrow.toISOString().slice(0,10);
}

// Only actual assigned rows count. A transferred-out or exchanged-out
// historical record must never be shown as the faculty's next duty.
export function getDashboardDuties(rows, clock) {
  const ordered = (Array.isArray(rows) ? rows : []).flatMap(row => {
    if (!row || ['exchanged_out','transferred_out'].includes(row.assignment) || row.changeSide === 'outgoing') return [];
    const match = String(row.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match || !validIso(+match[1],+match[2],+match[3]) || row.date < clock.date) return [];
    const start = dutyMinutes(row.startTime), end = dutyMinutes(row.endTime);
    if (start === null || end === null || end <= start) return [];
    const status = row.date > clock.date || start > clock.minutes ? 'Upcoming' : end <= clock.minutes ? 'Completed' : 'In progress';
    return [{...row,start,end,status}];
  }).sort((a,b) => a.date.localeCompare(b.date) || a.start-b.start || String(a.room || '').localeCompare(String(b.room || '')));
  const today = ordered.filter(row => row.date === clock.date);
  const tomorrow = ordered.filter(row => row.date === isoTomorrow(clock.date));
  const upcoming = ordered.filter(row => row.status !== 'Completed');
  return {today,tomorrow,upcoming,next:upcoming[0] || null};
}
