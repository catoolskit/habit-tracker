const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'templates', 'index.html'), 'utf8');
const start = html.indexOf('function resetStudyClock(){');
const end = html.indexOf('\nfunction getStudyInsightRange()', start);
if (start < 0 || end < 0) throw new Error('Unified study clock functions were not found');

class Element {
  constructor(value='') {
    this.value=value; this.textContent=''; this.innerHTML=''; this.disabled=false;
    this.options=[]; this.selectedIndex=0; this.attributes={};
    this.classList={add(){},remove(){},toggle(){}};
  }
  querySelectorAll(){ return this.digits || (this.digits=[]); }
  setAttribute(k,v){this.attributes[k]=v;}
  focus(){}
}
const elements = Object.fromEntries([
  'studyClockDuration','studyClockSubject','studyClockDisplay','studyClockLabel',
  'studyFullscreenSubject','studyClockStatus','studyClockStartBtn','studyClockPauseBtn',
  'studyClockResumeBtn','studyClockFinishBtn','studyClockSubject','studyStopwatchMode',
  'studyPomodoroMode','studyDeepMode','studyCountdownMode','studyCountdownSettings'
].map(id=>[id,new Element()]));
elements.studyClockDuration.value='60';
elements.studyClockSubject.value='dt';
elements.studyClockSubject.options=[{textContent:'Direct Tax'}];
const context = {
  console, Date, Math, Number, String, Object, Array, JSON,
  data:{studySubjects:[{id:'dt',name:'Direct Tax'}],studySessions:[],studyActiveTimer:null},
  studyClockMode:'stopwatch',
  $:id=>elements[id]||null,
  localDateString:d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,
  saveData(){}, toast(){}, confirm:()=>true,
  renderStudySubjects(){}, renderStudyClock(){}, renderStudyHistory(){}, renderStudyInsights(){},
  renderActivityHeatmaps(){}, renderDashboard(){}, exitStudyClockFullscreen(){}
};
vm.createContext(context);
vm.runInContext(html.slice(start,end),context);
const updateStart=html.indexOf('function updateStudyClock(){');
const updateEnd=html.indexOf('\nfunction startStudyClockRefresh()',updateStart);
vm.runInContext(html.slice(updateStart,updateEnd),context);

context.studyClockMode='pomodoro';
context.data.studyActiveTimer=null;
context.renderStudyClock();
if(!elements.studyClockDisplay.innerHTML.includes('>2</span>') || !elements.studyClockDisplay.innerHTML.includes('>5</span>') || !elements.studyClockStatus.textContent.includes('25 min focus')) throw new Error('Pomodoro preview must visibly show 25:00 and explain its 5-minute break before starting');
context.studyClockMode='deep';
context.renderStudyClock();
if(!elements.studyClockDisplay.innerHTML.includes('>5</span>') || !elements.studyClockStatus.textContent.includes('50 min focus')) throw new Error('Deep Work preview must visibly show 50:00 and explain its 10-minute break before starting');
context.studyClockMode='pomodoro';
context.startStudyClock();
let timer=context.data.studyActiveTimer;
if(timer.mode!=='pomodoro'||timer.phase!=='study'||timer.targetSeconds!==1500||timer.breakSeconds!==300) throw new Error('Pomodoro did not initialise as a 25/5 interval');
timer.startedAt=Date.now()-1501*1000;
context.updateStudyClock();
if(timer.phase!=='break'||timer.totalStudySeconds!==1500||context.getStudyElapsedSeconds()!==1500) throw new Error('Pomodoro study phase was not recorded before its break');
timer.startedAt=Date.now()-301*1000;
context.updateStudyClock();
if(timer.phase!=='study'||timer.totalStudySeconds!==1500) throw new Error('Pomodoro did not resume the next study block after its break');
timer.status='paused';timer.startedAt=null;timer.elapsedBeforePause=0;
context.finishStudyClock();
if(context.data.studySessions.length!==1||context.data.studySessions[0].seconds!==1500||context.data.studySessions[0].mode!=='pomodoro') throw new Error('Break time leaked into the saved Pomodoro study total');

context.data.studyActiveTimer=null;
context.studyClockMode='pomodoro';
context.startStudyClock();
timer=context.data.studyActiveTimer;
timer.startedAt=Date.now()-1860*1000; // 31 minutes elapsed while the browser was asleep.
context.updateStudyClock();
if(timer.phase!=='study'||timer.totalStudySeconds!==1500||context.getStudyPhaseElapsedSeconds()!==60) throw new Error('Delayed background timer ticks lost elapsed break time');
timer.status='paused';timer.startedAt=null;timer.elapsedBeforePause=60;
context.finishStudyClock();
if(context.data.studySessions[1].seconds!==1560) throw new Error('Elapsed time after a delayed Pomodoro tick was not preserved');

context.data.studyActiveTimer=null;
context.studyClockMode='deep';
context.startStudyClock();
timer=context.data.studyActiveTimer;
if(timer.targetSeconds!==3000||timer.breakSeconds!==600) throw new Error('Deep Work must use 50/10 intervals');
context.resetStudyClock();

context.studyClockMode='custom';
elements.studyClockDuration.value='45';
context.startStudyClock();
timer=context.data.studyActiveTimer;
if(timer.mode!=='custom'||timer.targetSeconds!==2700||timer.phase) throw new Error('Custom timer duration was not applied');
context.resetStudyClock();

context.data.studyActiveTimer={mode:'custom',subjectId:'dt',subjectName:'Direct Tax',date:'2026-12-09',status:'paused',startedAt:null,elapsedBeforePause:5000,targetSeconds:2700};
context.finishStudyClock();
if(context.data.studySessions[2].seconds!==2700) throw new Error('Custom timer saved more time than its configured duration');

console.log('Unified Study Time modes, Pomodoro/Deep Work intervals, and break-excluded session recording passed.');
