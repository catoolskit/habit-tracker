const fs = require('fs');
const vm = require('vm');
const source = fs.readFileSync(require('path').join(__dirname, '..', 'static', 'premium.js'), 'utf8');

class Element {
  constructor(id) { this.id=id; this.value=''; this.checked=false; this.disabled=false; this.innerHTML=''; this.textContent=''; this.dataset={}; this.listeners={}; this.classList={add(){},remove(){},toggle(){}}; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  setAttribute() {}
  click(event={}) { for (const fn of this.listeners.click || []) fn(event); }
  change(event={}) { for (const fn of this.listeners.change || []) fn(event); }
  keydown(event={}) { for (const fn of this.listeners.keydown || []) fn(event); }
}
const ids = ['themeToggleBtn','premiumTaskAdd','premiumTaskTitle','premiumTaskDue','premiumTaskRepeat','premiumTaskPriority','premiumTaskCategory','premiumTaskList','premiumCalendarDate','premiumCalendarMonth','premiumCalendarGrid','premiumCalendarPrev','premiumCalendarNext','premiumCalendarList','premiumEventTitle','premiumEventTime','premiumEventNote','premiumEventAdd','premiumFocusClock','premiumFocusMinutes','premiumFocusMode','premiumFocusSubject','premiumFocusStart','premiumFocusPause','premiumFocusReset','premiumFocusFullscreen','premiumEnableNotifications','premiumReminderEnabled','premiumReminderTime','premiumSaveReminder','premiumMarkRead','premiumExportCsv','premiumTaskQuickAdd','premiumTaskList','premiumReportSummary','premiumSubjectReport','premiumNotificationList','premiumNoticeCount','profileImportBtn','profileImportFile','premiumQuickAddTask','habitHeatmapGrid','habitHeatmapMonths','habitHeatmapTotal','studyHeatmapGrid','studyHeatmapMonths','studyHeatmapTotal','profileThemeSelect','profileAccentColor','saveVisualPreferences'];
const elements = Object.fromEntries([...new Set(ids)].map(id => [id,new Element(id)]));
const document = {getElementById:id=>elements[id]||null,querySelector:()=>({content:''}),documentElement:{dataset:{},style:{setProperty(){}}}};
const localStorage = {values:{},getItem(k){return this.values[k]??null;},setItem(k,v){this.values[k]=String(v);},removeItem(k){delete this.values[k];}};
const intervalCallbacks=[];
const context = {console,Date,Math,Number,String,Object,Array,JSON,Set,Map,Uint8Array,atob:s=>Buffer.from(s,'base64').toString('binary'),document,localStorage,navigator:{},confirm:()=>true,prompt:(_,v)=>v,toast:()=>{},saveData:()=>{},authHeaders:()=>({}),activateView:()=>{},renderToday:()=>{},renderStudySubjects:()=>{},renderStudyHistory:()=>{},renderInsights:()=>{},setInterval:fn=>{intervalCallbacks.push(fn);return intervalCallbacks.length;},clearInterval:()=>{}};
context.window=context;
context.data={dailyEntries:{'2026-12-09':{tasks:[{target:2,done:2,missed:0}]}},studySubjects:[{id:'fr',name:'Financial Reporting'}],studySessions:[{id:'old-study',date:'2026-12-09',seconds:3600,subjectName:'Financial Reporting'}],plannerTasks:[],calendarEvents:[],focusSessions:[],productivityNotifications:[],preferences:{theme:'light'}};
vm.createContext(context);
vm.runInContext(source,context,{filename:'premium.js'});
context.initPremiumFeatures();

// Heatmaps summarize the existing habit and study records without mutating them.
if(!elements.habitHeatmapGrid.innerHTML.includes('2026-12-09')) throw new Error('Habit heatmap did not render the activity date');
if(!elements.studyHeatmapGrid.innerHTML.includes('2026-12-09')) throw new Error('Study heatmap did not render the study date');
if(!elements.studyHeatmapTotal.textContent.includes('1h')) throw new Error('Study heatmap total is incorrect');
// Theme initialization and toggle.
if(document.documentElement.dataset.theme!=='light') throw new Error('Default theme was not applied');
elements.themeToggleBtn.click();
if(document.documentElement.dataset.theme!=='dark') throw new Error('Theme toggle did not switch to dark');

// Task creation and recurring generation.
elements.premiumTaskTitle.value='Revise AFM';
elements.premiumTaskDue.value='2026-12-09';
elements.premiumTaskRepeat.value='daily';
elements.premiumTaskPriority.value='High';
elements.premiumTaskAdd.click();
if(context.data.plannerTasks.length!==1 || context.data.plannerTasks[0].title!=='Revise AFM') throw new Error('Task creation failed');
elements.premiumTaskList.change({target:{dataset:{premiumDone:context.data.plannerTasks[0].id},checked:true}});
if(context.data.plannerTasks.length!==2 || context.data.plannerTasks[1].due!=='2026-12-10') throw new Error('Recurring task generation failed');
context.data.plannerTasks.push({id:'month-end',title:'Monthly close',due:'2027-01-31',repeat:'monthly',done:false});
elements.premiumTaskList.change({target:{dataset:{premiumDone:'month-end'},checked:true}});
if(!context.data.plannerTasks.some(t=>t.recurrenceParentId==='month-end'&&t.due==='2027-02-28')) throw new Error('Monthly recurrence did not clamp to the final day of February');

// Calendar event creation and agenda rendering.
elements.premiumEventTitle.value='Mock test';
elements.premiumEventTime.value='10:00';
elements.premiumEventNote.value='Chapter 2';
elements.premiumEventAdd.click();
if(context.data.calendarEvents.length!==1 || context.data.calendarEvents[0].title!=='Mock test') throw new Error('Calendar event creation failed');
// A completed focus interval is recorded against the selected Study Time subject.
elements.premiumFocusMinutes.value='1';elements.premiumFocusMinutes.change();elements.premiumFocusMode.value='custom';elements.premiumFocusSubject.value='fr';elements.premiumFocusStart.click();
for(let i=0;i<60;i++) intervalCallbacks[intervalCallbacks.length-1]();
const focusSession=context.data.studySessions.find(x=>x.source==='focus');
if(!focusSession || focusSession.subjectId!=='fr' || focusSession.seconds!==60) throw new Error('Focus session was not linked to the selected Study Time subject');
context.renderPremiumView('reports');
context.renderPremiumView('notifications');
console.log('Premium module initialization, themes, recurring tasks, calendar events, focus logging and reports passed.');
