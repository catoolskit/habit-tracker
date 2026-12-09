/* Premium productivity modules. Additive only: existing habit and Study Time models remain untouched. */
(function(){
  'use strict';
  const $ = id => document.getElementById(id);
  const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let focusInterval=null, focusRemaining=25*60, focusRunning=false, focusPhase='focus', premiumInitialized=false;
  function ensure(){
    if(typeof data==='undefined' || !data || typeof data!=='object') return;
    if(!Array.isArray(data.plannerTasks)) data.plannerTasks=[];
    if(!Array.isArray(data.calendarEvents)) data.calendarEvents=[];
    if(!Array.isArray(data.focusSessions)) data.focusSessions=[];
    if(!Array.isArray(data.breakSessions)) data.breakSessions=[];
    if(!Array.isArray(data.productivityNotifications)) data.productivityNotifications=[];
    if(!data.preferences || typeof data.preferences!=='object') data.preferences={};
    if(!data.preferences.theme) data.preferences.theme=localStorage.getItem('habitTrackerTheme')||'system';
    if(!data.preferences.accentColor) data.preferences.accentColor='#2563eb';
    applyTheme(data.preferences.theme);
  }
  function applyTheme(theme){
    const selected=['dark','light','system'].includes(theme)?theme:'system';
    const systemDark=!!(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);
    const value=selected==='system'?(systemDark?'dark':'light'):selected;
    document.documentElement.dataset.theme=value;
    const accent=(typeof data!=='undefined'&&data.preferences&&/^#[0-9a-f]{6}$/i.test(data.preferences.accentColor||''))?data.preferences.accentColor:'#2563eb';
    document.documentElement.style?.setProperty('--accent',accent);
    const meta=document.querySelector('meta[name="theme-color"]'); if(meta)meta.content=value==='dark'?'#101722':'#f5f7fb';
    const btn=$('themeToggleBtn'); if(btn){btn.textContent=value==='dark'?'☀ Light':'☾ Dark';btn.setAttribute('aria-label',`Switch to ${value==='dark'?'light':'dark'} mode`);}
    if(typeof data!=='undefined'&&data.preferences){data.preferences.theme=selected;localStorage.setItem('habitTrackerTheme',selected);}
    if($('profileThemeSelect'))$('profileThemeSelect').value=selected;
    if($('profileAccentColor'))$('profileAccentColor').value=accent;
  }
  function renderActivityHeatmap(kind){
    const prefix=kind==='study'?'study':'habit',grid=$(prefix+'HeatmapGrid'),months=$(prefix+'HeatmapMonths'),totalEl=$(prefix+'HeatmapTotal');
    if(!grid||!months||!totalEl)return;
    const todayDate=new Date();todayDate.setHours(12,0,0,0);
    const start=new Date(todayDate);start.setDate(start.getDate()-364);start.setDate(start.getDate()-((start.getDay()+6)%7));
    const daily={};
    if(kind==='study'){
      (data.studySessions||[]).forEach(session=>{const key=session.date||'';if(/^\d{4}-\d{2}-\d{2}$/.test(key))daily[key]=(daily[key]||0)+Math.max(0,Number(session.seconds)||0);});
    }else{
      Object.entries(data.dailyEntries||{}).forEach(([key,entry])=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(key))return;let target=0,done=0,activity=false;(entry.tasks||[]).forEach(task=>{const t=Math.max(1,Number(task.target)||1),d=Math.min(t,Math.max(0,Number(task.done)||0));target+=t;done+=d;if(d+(Number(task.missed)||0)>0)activity=true;});daily[key]={pct:target?Math.round(done/target*100):0,activity:activity||!!entry.autoMissed};});
    }
    let html='',monthHtml='',active=0,total=0,lastMonth='';
    for(let i=0;i<371;i++){
      const d=new Date(start);d.setDate(start.getDate()+i);const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      if(d>todayDate)break;
      if(d.getDay()===1){const label=d.toLocaleDateString(undefined,{month:'short'});if(label!==lastMonth){monthHtml+=`<span style="grid-column:${Math.floor(i/7)+1}">${label}</span>`;lastMonth=label;}}
      const value=daily[key]??(kind==='study'?0:{pct:0,activity:false});let level=0,detail='No activity';
      if(kind==='study'){const mins=Math.round(value/60);total+=value;if(value>0){active++;level=mins<30?1:mins<60?2:mins<120?3:4;detail=`${mins} study minutes`;}}
      else{if(value.activity){active++;level=value.pct===0?1:value.pct<40?2:value.pct<75?3:4;detail=`${value.pct}% habit completion`;}}
      html+=`<span class="heatmap-cell heat-level-${level}" tabindex="0" title="${key}: ${detail}" aria-label="${key}: ${detail}"></span>`;
    }
    grid.innerHTML=html;months.innerHTML=monthHtml;
    totalEl.textContent=kind==='study'?`${Math.floor(total/3600)}h ${Math.floor(total%3600/60)}m · ${active} active days`:`${active} active days`;
  }
  function renderAllHeatmaps(){renderActivityHeatmap('habit');renderActivityHeatmap('study');}
  function persist(){ if(typeof saveData==='function')saveData(); }
  function notify(title,body){
    if('Notification' in window && Notification.permission==='granted'){
      try{ if('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r=>r?r.showNotification(title,{body,icon:'/static/icon-192.png',badge:'/static/icon-192.png'}):new Notification(title,{body})); else new Notification(title,{body}); }catch(e){}
    }
    data.productivityNotifications.unshift({id:'notice-'+Date.now(),title,body,date:today(),read:false,createdAt:new Date().toISOString()});
    data.productivityNotifications=data.productivityNotifications.slice(0,60); persist(); renderNotifications();
  }
  function renderTasks(){
    const host=$('premiumTaskList'); if(!host)return;
    const items=data.plannerTasks.slice().sort((a,b)=>(a.done===b.done?String(a.due||'').localeCompare(String(b.due||'')):a.done?1:-1));
    host.innerHTML=items.length?items.map(t=>`<article class="premium-task-row ${t.done?'is-done':''}"><label><input type="checkbox" data-premium-done="${esc(t.id)}" ${t.done?'checked':''}><span><b>${esc(t.title)}</b><small>${esc(t.category||'Personal')} · ${t.due?esc(t.due):'No due date'} · ${esc(t.priority||'Normal')}</small></span></label><button class="btn ghost small" data-premium-edit="${esc(t.id)}" aria-label="Edit task">Edit</button><button class="btn ghost small" data-premium-delete="${esc(t.id)}" aria-label="Delete task">×</button></article>`).join(''):'<div class="empty-state"><strong>No tasks yet</strong>Add your first task to organize work beyond daily habits.</div>';
  }
  function addTask(){
    const title=$('premiumTaskTitle').value.trim(); if(!title){$('premiumTaskTitle').focus();return;}
    data.plannerTasks.push({id:'pt-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),title,due:$('premiumTaskDue').value||'',priority:$('premiumTaskPriority').value,category:$('premiumTaskCategory').value.trim()||'Personal',repeat:$('premiumTaskRepeat').value||'none',done:false,createdAt:new Date().toISOString()});
    $('premiumTaskTitle').value=''; persist(); renderTasks(); renderPlanner();
  }
  function renderPlanner(){
    const host=$('premiumCalendarList'); if(!host)return;
    const date=$('premiumCalendarDate')?.value||today();
    renderMonthCalendar();
    const events=data.calendarEvents.filter(e=>e.date===date).sort((a,b)=>(a.time||'').localeCompare(b.time||''));
    const tasks=data.plannerTasks.filter(t=>t.due===date&&!t.done);
    const entry=(data.dailyEntries||{})[date],habitTasks=entry&&Array.isArray(entry.tasks)?entry.tasks:[];
    const habitDone=habitTasks.reduce((n,t)=>n+Math.min(Math.max(1,Number(t.target)||1),Math.max(0,Number(t.done)||0)),0),habitTarget=habitTasks.reduce((n,t)=>n+Math.max(1,Number(t.target)||1),0);
    const sessions=(data.studySessions||[]).filter(x=>x.date===date&&Number(x.seconds)>0);
    const habitRow=habitTasks.length?[`<div class="premium-event"><span class="event-time">Habits</span><span><b>${habitDone}/${habitTarget} occurrences completed</b><small>${habitTasks.length} daily habits recorded</small></span></div>`]:[];
    const sessionRows=sessions.map(x=>`<div class="premium-event"><span class="event-time">Study</span><span><b>${esc(x.subjectName||'Study session')}</b><small>${Math.floor(Number(x.seconds)/3600)}h ${Math.floor(Number(x.seconds)%3600/60)}m · ${esc(x.source||'session')}</small></span></div>`);
    const rows=[...events.map(e=>`<div class="premium-event"><span class="event-time">${esc(e.time||'All day')}</span><span><b>${esc(e.title)}</b><small>${esc(e.note||'Calendar event')}</small></span><button class="btn ghost small" data-event-delete="${esc(e.id)}">×</button></div>`),...tasks.map(t=>`<div class="premium-event task-event"><span class="event-time">Task</span><span><b>${esc(t.title)}</b><small>${esc(t.priority)} priority</small></span></div>`),...habitRow,...sessionRows];
    host.innerHTML=rows.join('')||'<div class="empty-state"><strong>Nothing scheduled</strong>Your day is open. Add an event or schedule a task.</div>';
  }
  let calendarMonth=today().slice(0,7);
  function renderMonthCalendar(){
    const grid=$('premiumCalendarGrid');if(!grid)return;
    const [year,month]=calendarMonth.split('-').map(Number),first=new Date(year,month-1,1),offset=first.getDay(),days=new Date(year,month,0).getDate();
    $('premiumCalendarMonth').textContent=first.toLocaleDateString(undefined,{month:'long',year:'numeric'});
    const selected=$('premiumCalendarDate')?.value||today(),marked=new Set([...(data.calendarEvents||[]).map(e=>e.date),...(data.plannerTasks||[]).filter(t=>!t.done).map(t=>t.due),...Object.keys(data.dailyEntries||{}),...(data.studySessions||[]).map(x=>x.date)]);
    const labels=['S','M','T','W','T','F','S'];let html=labels.map(x=>`<div class="cal-day-label">${x}</div>`).join('');
    for(let i=0;i<offset;i++)html+='<span></span>';
    for(let d=1;d<=days;d++){const key=`${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;html+=`<button type="button" data-calendar-day="${key}" class="${key===selected?'selected ':''}${key===today()?'today-day ':''}${marked.has(key)?'has-event':''}">${d}</button>`;}
    grid.innerHTML=html;
  }
  function addEvent(){
    const title=$('premiumEventTitle').value.trim(); if(!title){$('premiumEventTitle').focus();return;}
    data.calendarEvents.push({id:'evt-'+Date.now(),title,date:$('premiumCalendarDate').value||today(),time:$('premiumEventTime').value||'',note:$('premiumEventNote').value.trim(),createdAt:new Date().toISOString()});
    $('premiumEventTitle').value='';$('premiumEventNote').value='';persist();renderPlanner();
  }
  function renderReports(){
    const host=$('premiumReportSummary'); if(!host)return;
    const days=Object.values(data.dailyEntries||{}); let done=0,target=0;
    days.forEach(e=>{let dayLogged=!!e.autoMissed;(e.tasks||[]).forEach(t=>{const tg=Math.max(1,Number(t.target)||1);target+=tg;done+=Math.min(tg,Math.max(0,Number(t.done)||0));if((Number(t.done)||0)+(Number(t.missed)||0)>0)dayLogged=true;});if(dayLogged)e.__premiumLogged=true;});
    const logged=days.filter(e=>e.autoMissed||(e.tasks||[]).some(t=>(Number(t.done)||0)+(Number(t.missed)||0)>0)).length;
    const sessions=data.studySessions||[],seconds=sessions.reduce((n,s)=>n+Math.max(0,Number(s.seconds)||0),0),breakMinutes=(data.breakSessions||[]).reduce((n,b)=>n+Math.max(0,Number(b.minutes)||0),0);
    const openTasks=data.plannerTasks.filter(t=>!t.done).length,completedTasks=data.plannerTasks.filter(t=>t.done).length;
    const pct=target?Math.round(done/target*100):0;
    host.innerHTML=`<div class="premium-report-grid"><div class="premium-report-stat"><small>Habit completion</small><strong>${pct}%</strong><span>${done} / ${target} occurrences</span></div><div class="premium-report-stat"><small>Total study time</small><strong>${Math.floor(seconds/3600)}h ${Math.floor(seconds%3600/60)}m</strong><span>${sessions.length} sessions recorded</span></div><div class="premium-report-stat"><small>Tasks completed</small><strong>${completedTasks}</strong><span>${openTasks} still open</span></div><div class="premium-report-stat"><small>Break time logged</small><strong>${Math.floor(breakMinutes/60)}h ${breakMinutes%60}m</strong><span>${(data.breakSessions||[]).length} completed breaks</span></div><div class="premium-report-stat"><small>Active habit days</small><strong>${logged}</strong><span>Days with recorded activity</span></div></div>`;
    const subjectMap={};sessions.forEach(s=>{const k=s.subjectName||'Unassigned';subjectMap[k]=(subjectMap[k]||0)+Math.max(0,Number(s.seconds)||0)});
    const rows=Object.entries(subjectMap).sort((a,b)=>b[1]-a[1]);
    $('premiumSubjectReport').innerHTML=rows.length?rows.map(([name,sec])=>`<div class="premium-bar-row"><span>${esc(name)}</span><div><i style="width:${Math.max(2,sec/Math.max(1,rows[0][1])*100)}%"></i></div><b>${Math.floor(sec/3600)}h ${Math.floor(sec%3600/60)}m</b></div>`).join(''):'<p class="muted">Study subject analytics will appear after sessions are recorded.</p>';
  }
  function fmtFocus(){const m=Math.floor(focusRemaining/60),s=focusRemaining%60;const el=$('premiumFocusClock');if(el)el.textContent=`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;}
  function completeFocus(){const minutes=Math.max(1,Number($('premiumFocusMinutes').value)||25),subjectId=$('premiumFocusSubject').value,subject=(data.studySubjects||[]).find(x=>String(x.id)===String(subjectId));data.focusSessions.push({id:'focus-'+Date.now(),date:today(),minutes,subjectId:subject?subject.id:null,subjectName:subject?subject.name:'',createdAt:new Date().toISOString()});if(subject){data.studySessions.push({id:'study-session-focus-'+Date.now(),subjectId:subject.id,subjectName:subject.name,date:today(),seconds:minutes*60,source:'focus',mode:$('premiumFocusMode').value,createdAt:new Date().toISOString()});}persist();renderReports();notify('Focus session complete',subject?'Recorded '+minutes+' minutes for '+subject.name+'.':'Your focus interval is finished. Take a short break.');}
  function startFocus(){if(focusRunning)return;focusRunning=true;$('premiumFocusStart').textContent=focusPhase==='break'?'Break running…':'Focusing…';$('premiumFocusStart').disabled=true;$('premiumFocusPause').disabled=false;focusInterval=setInterval(()=>{focusRemaining=Math.max(0,focusRemaining-1);fmtFocus();if(focusRemaining===0){pauseFocus();const mode=$('premiumFocusMode').value;if(focusPhase==='focus'){completeFocus();if('vibrate'in navigator)navigator.vibrate([150,80,150]);if(mode==='pomodoro'||mode==='deep'){const breakMinutes=mode==='pomodoro'?5:10;focusPhase='break';$('premiumFocusStart').textContent='Start break';focusRemaining=breakMinutes*60;notify('Break time',`Take a ${breakMinutes}-minute break.`);fmtFocus();}}else{const plannedBreak=$('premiumFocusMode').value==='deep'?10:5;data.breakSessions.push({id:'break-'+Date.now(),date:today(),minutes:plannedBreak,createdAt:new Date().toISOString()});persist();renderReports();focusPhase='focus';$('premiumFocusStart').textContent='Start focus';focusRemaining=Math.max(1,Number($('premiumFocusMinutes').value)||25)*60;notify('Break complete','Ready for another focus interval?');fmtFocus();}}},1000);}
  function pauseFocus(){focusRunning=false;clearInterval(focusInterval);$('premiumFocusStart').disabled=false;$('premiumFocusPause').disabled=true;$('premiumFocusStart').textContent=focusPhase==='break'?'Start break':'Start focus';}
  function resetFocus(){pauseFocus();focusPhase='focus';$('premiumFocusStart').textContent='Start focus';focusRemaining=Math.max(1,Number($('premiumFocusMinutes').value)||25)*60;fmtFocus();}
  async function toggleFocusFullscreen(){const card=document.querySelector('#view-focus .premium-focus');try{if(!document.fullscreenElement&&card?.requestFullscreen)await card.requestFullscreen();else if(document.exitFullscreen)await document.exitFullscreen();}catch(e){toast('Full-screen mode is unavailable on this device.');}}
  function renderFocusSubjects(){const subjectSelect=$('premiumFocusSubject');if(subjectSelect){const current=subjectSelect.value;subjectSelect.innerHTML='<option value="">No linked subject</option>'+(data.studySubjects||[]).map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');subjectSelect.value=current;}}
  function renderNotifications(){const host=$('premiumNotificationList');if(!host)return;const list=data.productivityNotifications||[];host.innerHTML=list.length?list.map(n=>`<div class="premium-notice ${n.read?'read':''}"><span class="notice-dot"></span><span><b>${esc(n.title)}</b><small>${esc(n.body)} · ${esc(n.date||'')}</small></span></div>`).join(''):'<div class="empty-state"><strong>No notifications</strong>Reminders and productivity updates will appear here.</div>';const count=list.filter(n=>!n.read).length;const badge=$('premiumNoticeCount');if(badge)badge.textContent=count?String(count):'';}
  async function enableNotifications(){if(!('Notification'in window)){toast('Notifications are not supported in this browser.');return;}const permission=await Notification.requestPermission();if(permission==='granted'){notify('Notifications enabled','You can now receive reminders while the app is open.');toast('Notification permission enabled.');}else toast('Notification permission was not granted.');}
  function decodeVapidKey(value){const pad='='.repeat((4-value.length%4)%4),base=(value+pad).replace(/-/g,'+').replace(/_/g,'/');const raw=atob(base);return Uint8Array.from(raw,c=>c.charCodeAt(0));}
  async function enablePush(){
    if(!('serviceWorker'in navigator)||!('PushManager'in window)){toast('Push notifications are not supported on this device.');return;}
    if(!('Notification'in window)){toast('Notifications are not supported in this browser.');return;}
    const permission=await Notification.requestPermission();if(permission!=='granted'){toast('Notification permission was not granted.');return;}
    try{const keyResponse=await fetch('/api/notifications/public-key',{cache:'no-store'}),keyData=await keyResponse.json();if(!keyData.publicKey){notify('Notifications enabled','Local notifications are enabled. Configure VAPID keys for background delivery.');toast('Permission enabled; background push needs server VAPID setup.');return;}
      const registration=await navigator.serviceWorker.ready;let subscription=await registration.pushManager.getSubscription();if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeVapidKey(keyData.publicKey)});
      const response=await fetch('/api/notifications/subscribe',{method:'POST',headers:authHeaders(true),body:JSON.stringify(subscription.toJSON())});if(!response.ok)throw new Error('Could not save push subscription.');notify('Notifications enabled','Background reminders are registered for this device.');toast('Push notifications enabled on this device.');
    }catch(error){console.error('Push setup failed:',error);toast(error.message||'Could not enable push notifications.');}
  }
  function exportReportPdf(){
    if(!window.jspdf?.jsPDF){toast('PDF export library unavailable.');return;}
    const {jsPDF}=window.jspdf,doc=new jsPDF();let y=18;doc.setFontSize(18);doc.text('Productivity Report',14,y);y+=8;doc.setFontSize(10);doc.text('Generated '+new Date().toLocaleString(),14,y);y+=10;
    const days=Object.values(data.dailyEntries||{});let done=0,target=0;days.forEach(e=>(e.tasks||[]).forEach(t=>{const tg=Math.max(1,Number(t.target)||1);target+=tg;done+=Math.min(tg,Math.max(0,Number(t.done)||0));}));
    const sessions=data.studySessions||[],seconds=sessions.reduce((n,x)=>n+Math.max(0,Number(x.seconds)||0),0),tasks=data.plannerTasks||[];
    const lines=[`Habit completion: ${target?Math.round(done/target*100):0}% (${done}/${target})`,`Study time: ${Math.floor(seconds/3600)}h ${Math.floor(seconds%3600/60)}m`,`Study sessions: ${sessions.length}`,`Tasks completed: ${tasks.filter(t=>t.done).length}`,`Tasks open: ${tasks.filter(t=>!t.done).length}`,`Break time: ${(data.breakSessions||[]).reduce((n,b)=>n+Math.max(0,Number(b.minutes)||0),0)} minutes`,`Days with activity: ${days.filter(e=>e.autoMissed||(e.tasks||[]).some(t=>(Number(t.done)||0)+(Number(t.missed)||0)>0)).length}`];
    lines.forEach(line=>{doc.text(line,14,y);y+=7;});y+=5;doc.setFontSize(13);doc.text('Study time by subject',14,y);y+=8;doc.setFontSize(10);
    const groups={};sessions.forEach(x=>{const name=x.subjectName||'Unassigned';groups[name]=(groups[name]||0)+Math.max(0,Number(x.seconds)||0);});
    Object.entries(groups).sort((a,b)=>b[1]-a[1]).forEach(([name,sec])=>{if(y>275){doc.addPage();y=18;}doc.text(`${name}: ${Math.floor(sec/3600)}h ${Math.floor(sec%3600/60)}m`,14,y);y+=6;});
    doc.save('habit-tracker-productivity-report.pdf');
  }
  function exportCsv(){const rows=[['Date','Subject','Minutes','Source'],...(data.studySessions||[]).map(s=>[s.date||'',s.subjectName||'',Math.round((Number(s.seconds)||0)/60),s.source||''])];const csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');const a=document.createElement('a'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.href=url;a.download='habit-tracker-study-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function importBackup(file){
    if(!file)return;if(file.size>10*1024*1024){toast('Backup file is larger than 10 MB.');return;}
    try{const imported=JSON.parse(await file.text());if(!imported||typeof imported!=='object'||Array.isArray(imported))throw new Error('Invalid backup format.');
      if(!confirm('Merge this backup into the currently signed-in account? Existing records will not be overwritten.'))return;
      const mapKeys=['dailyEntries','habitDayStates'];mapKeys.forEach(k=>{if(imported[k]&&typeof imported[k]==='object'){if(!data[k]||typeof data[k]!=='object')data[k]={};Object.entries(imported[k]).forEach(([key,value])=>{if(!(key in data[k]))data[k][key]=value;});}});
      const arrayKeys=['tests','goals','habitLibrary','studySubjects','studySessions','plannerTasks','calendarEvents','focusSessions','breakSessions','productivityNotifications'];
      arrayKeys.forEach(k=>{if(!Array.isArray(data[k]))data[k]=[];if(Array.isArray(imported[k])){const ids=new Set(data[k].map(x=>String(x.id||'')));imported[k].forEach(x=>{if(x&&typeof x==='object'&&!ids.has(String(x.id||''))){data[k].push(x);ids.add(String(x.id||''));}});}});
      ['months','monthHabits','dailyTargets'].forEach(k=>{if(imported[k]&&typeof imported[k]==='object'){if(!data[k]||typeof data[k]!=='object')data[k]={};Object.entries(imported[k]).forEach(([key,value])=>{if(!(key in data[k]))data[k][key]=value;});}});
      data.preferences={...(imported.preferences||{}),...(data.preferences||{})};persist();renderTasks();renderPlanner();renderReports();renderNotifications();if(typeof renderToday==='function')renderToday();if(typeof renderStudySubjects==='function')renderStudySubjects();if(typeof renderStudyHistory==='function')renderStudyHistory();if(typeof renderInsights==='function')renderInsights();toast('Backup merged. Existing records were preserved.');
    }catch(error){console.error('Backup import failed:',error);toast(error.message||'Could not import backup.');}
  }
  function init(){
    ensure();
    if(premiumInitialized){applyTheme(data.preferences.theme);if($('premiumReminderEnabled'))$('premiumReminderEnabled').checked=data.preferences.dailyReminderEnabled===true;if($('premiumReminderTime'))$('premiumReminderTime').value=data.preferences.dailyReminderTime||'20:00';renderFocusSubjects();renderTasks();renderPlanner();renderReports();renderNotifications();renderAllHeatmaps();fmtFocus();return;}
    premiumInitialized=true;
    $('themeToggleBtn')?.addEventListener('click',()=>{const current=document.documentElement.dataset.theme==='dark'?'dark':'light';applyTheme(current==='dark'?'light':'dark');persist();});
    $('saveVisualPreferences')?.addEventListener('click',()=>{data.preferences.theme=$('profileThemeSelect')?.value||'system';data.preferences.accentColor=$('profileAccentColor')?.value||'#2563eb';applyTheme(data.preferences.theme);persist();toast('Appearance preferences saved.');});
    if(window.matchMedia){const mq=window.matchMedia('(prefers-color-scheme: dark)');mq.addEventListener?.('change',()=>{if(data?.preferences?.theme==='system')applyTheme('system');});}
    $('premiumTaskAdd')?.addEventListener('click',addTask);
    $('premiumTaskTitle')?.addEventListener('keydown',e=>{if(e.key==='Enter')addTask();});
    $('premiumTaskList')?.addEventListener('change',e=>{const id=e.target.dataset.premiumDone;if(!id)return;const t=data.plannerTasks.find(x=>x.id===id);if(t){t.done=e.target.checked;if(t.done&&t.repeat&&t.repeat!=='none'){const base=t.due?new Date(t.due+'T12:00:00'):new Date();if(t.repeat==='daily')base.setDate(base.getDate()+1);else if(t.repeat==='weekly')base.setDate(base.getDate()+7);else if(t.repeat==='monthly'){const day=base.getDate();base.setDate(1);base.setMonth(base.getMonth()+1);base.setDate(Math.min(day,new Date(base.getFullYear(),base.getMonth()+1,0).getDate()));}const nextDue=`${base.getFullYear()}-${String(base.getMonth()+1).padStart(2,'0')}-${String(base.getDate()).padStart(2,'0')}`;if(!data.plannerTasks.some(x=>x.recurrenceParentId===(t.recurrenceParentId||t.id)&&x.due===nextDue)){data.plannerTasks.push({...t,id:'pt-'+Date.now(),due:nextDue,done:false,recurrenceParentId:t.recurrenceParentId||t.id,createdAt:new Date().toISOString()});}}persist();renderTasks();renderPlanner();}});
    $('premiumTaskList')?.addEventListener('click',e=>{const editId=e.target.closest('[data-premium-edit]')?.dataset.premiumEdit;if(editId){const task=data.plannerTasks.find(x=>x.id===editId);if(!task)return;const title=prompt('Edit task title:',task.title);if(title===null)return;if(!title.trim()){toast('Task title cannot be empty.');return;}task.title=title.trim();persist();renderTasks();renderPlanner();return;}const id=e.target.closest('[data-premium-delete]')?.dataset.premiumDelete;if(!id)return;if(confirm('Delete this task?')){data.plannerTasks=data.plannerTasks.filter(t=>t.id!==id);persist();renderTasks();renderPlanner();}});
    if($('premiumCalendarDate'))$('premiumCalendarDate').value=today();$('premiumCalendarDate')?.addEventListener('change',()=>{calendarMonth=$('premiumCalendarDate').value.slice(0,7);renderPlanner();});$('premiumCalendarGrid')?.addEventListener('click',e=>{const day=e.target.closest('[data-calendar-day]')?.dataset.calendarDay;if(day){$('premiumCalendarDate').value=day;calendarMonth=day.slice(0,7);renderPlanner();}});$('premiumCalendarPrev')?.addEventListener('click',()=>{const d=new Date(calendarMonth+'-01T12:00:00');d.setMonth(d.getMonth()-1);calendarMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;renderPlanner();});$('premiumCalendarNext')?.addEventListener('click',()=>{const d=new Date(calendarMonth+'-01T12:00:00');d.setMonth(d.getMonth()+1);calendarMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;renderPlanner();});$('premiumEventAdd')?.addEventListener('click',addEvent);
    $('premiumCalendarList')?.addEventListener('click',e=>{const id=e.target.closest('[data-event-delete]')?.dataset.eventDelete;if(id){data.calendarEvents=data.calendarEvents.filter(x=>x.id!==id);persist();renderPlanner();}});
    $('premiumFocusStart')?.addEventListener('click',startFocus);$('premiumFocusPause')?.addEventListener('click',pauseFocus);$('premiumFocusReset')?.addEventListener('click',resetFocus);$('premiumFocusFullscreen')?.addEventListener('click',toggleFocusFullscreen);$('premiumFocusMinutes')?.addEventListener('change',resetFocus);$('premiumFocusMode')?.addEventListener('change',()=>{if($('premiumFocusMode').value==='pomodoro')$('premiumFocusMinutes').value=25;else if($('premiumFocusMode').value==='deep')$('premiumFocusMinutes').value=50;resetFocus();});
    renderFocusSubjects();
    $('premiumEnableNotifications')?.addEventListener('click',enablePush);
    $('premiumReminderEnabled').checked=data.preferences.dailyReminderEnabled===true;$('premiumReminderTime').value=data.preferences.dailyReminderTime||'20:00';
    $('premiumSaveReminder')?.addEventListener('click',()=>{data.preferences.dailyReminderEnabled=$('premiumReminderEnabled').checked;data.preferences.dailyReminderTime=$('premiumReminderTime').value||'20:00';data.preferences.timezoneOffsetMinutes=-new Date().getTimezoneOffset();if($('reminderEnabled'))$('reminderEnabled').checked=data.preferences.dailyReminderEnabled;if($('reminderTime'))$('reminderTime').value=data.preferences.dailyReminderTime;localStorage.setItem('habitTrackerReminderEnabled',String(data.preferences.dailyReminderEnabled));localStorage.setItem('habitTrackerReminderTime',data.preferences.dailyReminderTime);persist();toast('Reminder preferences saved.');});$('premiumMarkRead')?.addEventListener('click',()=>{data.productivityNotifications=(data.productivityNotifications||[]).map(n=>({...n,read:true}));persist();renderNotifications();});$('premiumExportCsv')?.addEventListener('click',exportCsv);$('premiumExportPdf')?.addEventListener('click',exportReportPdf);
    $('profileImportBtn')?.addEventListener('click',()=>$('profileImportFile').click());$('profileImportFile')?.addEventListener('change',e=>{const file=e.target.files?.[0];importBackup(file).finally(()=>{e.target.value='';});});
    $('premiumQuickAddTask')?.addEventListener('click',()=>{activateView('tasks');$('premiumTaskTitle')?.focus();});
    if(!data._premiumReminderBound){data._premiumReminderBound=true;}
    renderTasks();renderPlanner();renderReports();renderNotifications();renderAllHeatmaps();fmtFocus();
  }
  window.initPremiumFeatures=init;
  window.stopPremiumFeatures=function(){clearInterval(focusInterval);focusRunning=false;focusPhase='focus';focusRemaining=25*60;};
  window.unsubscribePremiumPush=async function(){try{if(!('serviceWorker'in navigator))return;const headers=authHeaders(true),reg=await navigator.serviceWorker.getRegistration();if(!reg||!reg.pushManager)return;const sub=await reg.pushManager.getSubscription();if(sub){await fetch('/api/notifications/subscribe',{method:'DELETE',headers,body:JSON.stringify({endpoint:sub.endpoint})});}}catch(e){console.warn('Could not detach push subscription:',e);}};
  window.renderPremiumView=function(view){if(view==='tasks')renderTasks();if(view==='planner')renderPlanner();if(view==='focus')renderFocusSubjects();if(view==='reports')renderReports();if(view==='notifications')renderNotifications();if(view==='study'||view==='insights')renderAllHeatmaps();};
  window.premiumCheckReminder=function(){
    if(!data||!data.preferences)return;
    const enabled=data.preferences.dailyReminderEnabled===true,time=data.preferences.dailyReminderTime||'20:00',now=new Date(),key=`${today()}-${time}`,nowMinutes=now.getHours()*60+now.getMinutes(),targetMinutes=Number(time.slice(0,2))*60+Number(time.slice(3,5));
    if(enabled&&nowMinutes>=targetMinutes&&localStorage.getItem('premiumReminderLast')!==key){localStorage.setItem('premiumReminderLast',key);notify('Daily check-in','Take a moment to update your habits and study progress.');}
  };
})();
