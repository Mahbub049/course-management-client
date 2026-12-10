import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dhakaDashboardTime, getTodayClassSlots } from '../src/utils/teacherDashboardData.js';
const at = value => new Date(value);
const entry = code => ({ type: 'CLASS', courseCode: code, intake: '54', section: '3', room: 'B2-101' });
const routine = { workingDays: ['Thu','Fri'], entries: {
  Thu: { day_0815_0945: entry('CSE-207'), day_0945_1115: entry('CSE-208'), eve_0800_0915: entry('INVALID'), eve_1745_1900: entry('CSE-431'), day_1115_1245: {type:'CH'} },
  Fri: { eve_0800_0915: entry('CSE-207'), eve_0915_1030: entry('CSE-208'), day_0815_0945: entry('INVALID') }
}};
test('Bangladesh midnight and weekday work regardless of device timezone', () => {
  const result = dhakaDashboardTime(at('2026-12-09T18:00:00Z'));
  assert.equal(result.date, '2026-12-10'); assert.equal(result.day,'Thu'); assert.equal(result.minutes,0); assert.equal(result.calendarDate.getDate(),10); assert.equal(result.greeting,'Good morning');
});
test('Dhaka afternoon and evening greetings', () => {
  assert.equal(dhakaDashboardTime(at('2026-12-10T06:00:00Z')).greeting,'Good afternoon');
  assert.equal(dhakaDashboardTime(at('2026-12-10T12:00:00Z')).greeting,'Good evening');
});
test('regular timetable includes day and late evening classes only, sorted by time', () => {
  const classes = getTodayClassSlots(routine,at('2026-12-10T02:30:00Z'));
  assert.deepEqual(classes.map(s=>s.courseCode),['CSE-207','CSE-208','CSE-431']);
  assert.deepEqual(classes.map(s=>s.status),['In progress','Upcoming','Upcoming']);
});
test('at an exact end boundary the prior class elapsed and next class begins', () => {
  const classes=getTodayClassSlots(routine,at('2026-12-10T03:45:00Z'));
  assert.deepEqual(classes.map(s=>s.status),['Elapsed','In progress','Upcoming']);
});
test('Friday uses its own evening timetable and excludes regular day slots', () => {
  const classes=getTodayClassSlots(routine,at('2026-12-11T02:00:00Z'));
  assert.deepEqual(classes.map(s=>s.courseCode),['CSE-207','CSE-208']);
  assert.equal(classes[0].status,'In progress');
});
test('missing routine or day off returns no class slots', () => {
  assert.deepEqual(getTodayClassSlots(null,at('2026-12-10T03:00:00Z')),[]);
  assert.deepEqual(getTodayClassSlots(routine,at('2026-12-12T03:00:00Z')),[]);
});
test('elapsed class is not represented as attendance completed', () => {
  const classes=getTodayClassSlots(routine,at('2026-12-10T16:00:00Z'));
  assert.ok(classes.every(s=>s.status==='Elapsed'));
});
