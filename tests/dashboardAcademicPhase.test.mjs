import test from 'node:test';
import assert from 'node:assert/strict';
import {getAcademicDashboardPhase, parseExamPeriodRange, getDashboardDuties} from '../src/utils/dashboardExamMode.js';
const event = (title,dateText,category="Other") => ({title,dateText,category});
const calendar = {published:true,semester:"Fall 2026",academicYear:"2026",events:[
  event("Orientation and commencement of classes","05 September 2026","Class"),
  event("Last day of classes before Midterm Examination","18 October 2026","Class"),
  event("Preparatory Leave for Midterm Examination","19 October 2026","Exam"),
  event("Midterm Examination","20 – 28 October 2026","Exam"),
  event("Classes resume after Midterm Examination","29 October 2026","Class"),
  event("Last day of classes before Final Examination","15 December 2026","Class"),
  event("Preparatory Leave for Final Examination","16 December 2026","Exam"),
  event("Final Examination","17 – 24 December 2026","Exam"),
  event("Holiday (Christmas Day)","25 December 2026","Holiday"),
  event("Last date of Grade sheet Submission (Theory Courses)","27 December 2026","Result"),
  event("Deadline of submission of Final Grade","27 December 2026","Result"),
  event("Final Results publication","28 December 2026","Result"),
  event("Semester break","29 December 2026 – 02 January 2027","Holiday"),
  event("Orientation and commencement of classes of Spring 2027","03 January 2027","Class"),
  event("Supplementary Final Examination","07 – 09 January 2027","Exam")
]};
const mode = (day, source=calendar) => getAcademicDashboardPhase(source,day).mode;
test("calendar switches teaching, leave, exam, closeout, break and new term", ()=>{
  assert.equal(mode("2026-10-10"),"teaching");
  assert.equal(mode("2026-10-19"),"preparation");
  assert.equal(mode("2026-10-20"),"exam");
  assert.equal(mode("2026-10-28"),"exam");
  assert.equal(mode("2026-10-29"),"teaching");
  assert.equal(mode("2026-12-16"),"preparation");
  assert.equal(mode("2026-12-24"),"exam");
  assert.equal(mode("2026-12-25"),"closeout");
  const phase=getAcademicDashboardPhase(calendar,"2026-12-25");
  assert.equal(phase.holiday.title,"Holiday (Christmas Day)");
  assert.equal(phase.deadline.endDate,"2026-12-27");
  assert.equal(phase.result.startDate,"2026-12-28");
  assert.equal(mode("2026-12-28"),"closeout");
  assert.equal(mode("2026-12-29"),"break");
  assert.equal(mode("2027-01-02"),"break");
  assert.equal(mode("2027-01-03"),"teaching");
  assert.equal(mode("2027-01-08"),"exam");
});
test("the old routine stays suppressed after result date without next start",()=>{
  const source={...calendar,events:calendar.events.filter(row=>!/(Semester break|Spring 2027|Supplementary Final)/.test(row.title))};
  assert.equal(mode("2027-01-15",source),"between");
});
test("upcoming commencement, holiday during classes, and unavailable calendar",()=>{
  const source={...calendar,events:[event("Orientation and commencement of classes","05 January 2027","Class"),event("Holiday","10 January 2027","Holiday")]};
  assert.equal(mode("2027-01-01",source),"between");
  assert.equal(mode("2027-01-10",source),"holiday");
  assert.equal(mode("2027-01-11",source),"teaching");
  assert.equal(mode("2027-01-11",null),"unknown");
});
test("summary final dates and invalid date ranges",()=>{
  const source={academicYear:"2026",events:[event("Final Results publication","28 December 2026","Result")],summaries:[{type:"Exam",title:"Final Examination",dateText:"17 – 24 December 2026"}]};
  assert.equal(mode("2026-12-24",source),"exam");
  assert.equal(mode("2026-12-25",source),"closeout");
  assert.equal(parseExamPeriodRange("31 February 2026","2026"),null);
  assert.deepEqual(parseExamPeriodRange("29 December – 02 January","2026"),{startDate:"2026-12-29",endDate:"2027-01-02"});
});
test("exam duty selection excludes transferred-out and completed next duties",()=>{
  const duties=getDashboardDuties([
    {_id:"done",date:"2026-12-24",startTime:"09:00",endTime:"11:00"},
    {_id:"removed",date:"2026-12-24",startTime:"15:00",endTime:"16:00",assignment:"transferred_out"},
    {_id:"next",date:"2026-12-24",startTime:"16:00",endTime:"18:00"}
  ],{date:"2026-12-24",minutes:720});
  assert.equal(duties.today.length,2);assert.equal(duties.next._id,"next");
});
