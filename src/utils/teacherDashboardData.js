import { BUBT_TIME_SLOTS } from '../data/bubtRoutineData.js';

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
export function dhakaDashboardTime(now = new Date()) {
  const p = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]));
  const hour = Number(p.hour), minute = Number(p.minute);
  return { day: p.weekday, date: `${p.year}-${p.month}-${p.day}`, minutes: hour * 60 + minute,
    // Existing calendar utilities operate on local date fields. Supply Dhaka wall-clock fields.
    calendarDate: new Date(Number(p.year), Number(p.month) - 1, Number(p.day), hour, minute),
    greeting: hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening' };
}
function timeMinutes(value) {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value);
  return match ? (Number(match[1]) % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(match[2]) : NaN;
}
export function getTodayClassSlots(routine, now = new Date()) {
  const { day, minutes } = dhakaDashboardTime(now);
  if (!routine?.workingDays?.includes(day)) return [];
  return BUBT_TIME_SLOTS.filter(slot => day === 'Fri' ? slot.shift === 'Evening' : slot.shift !== 'Evening' || Number(slot.sequenceOrder) >= 7)
    .flatMap(slot => {
      const entry = routine.entries?.[day]?.[slot.id];
      if (entry?.type !== 'CLASS') return [];
      const start = timeMinutes(slot.start), end = timeMinutes(slot.end);
      return [{ ...entry, id: slot.id, start, end, time: slot.label, status: minutes >= end ? 'Elapsed' : minutes >= start ? 'In progress' : 'Upcoming' }];
    }).sort((a, b) => a.start - b.start);
}
