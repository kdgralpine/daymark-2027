(function(){
  'use strict';
  const lake=window.lake,icons=window.daymarkIcons,$=id=>document.getElementById(id);
  lake.init();
  const kinds=['schedule','tasks','habits'],titles={schedule:'Schedule',tasks:'Tasks',habits:'Habits'};
  const symbols={read:'BookOpen',water:'Droplet',move:'Dumbbell',mind:'Flower2',sleep:'Bed',run:'Footprints',music:'Music',study:'GraduationCap',heart:'Heart',sun:'Sun',food:'Utensils',art:'Palette'};
  const palette=['jade','orange','violet','blue','rose','lemon','gray'];
  const itemCount=3, pad=n=>String(n).padStart(2,'0');
  const stamp=d=>new Date(d+'T12:00:00Z');
  const plus=(d,i)=>new Date(+stamp(d)+i*86400000).toISOString().slice(0,10);
  const readable=(d,fmt)=>stamp(d).toLocaleDateString('en-US',{...fmt,timeZone:'UTC'});
  const dayLabel=d=>readable(d,{weekday:'long',month:'long',day:'numeric'});
  const dateLabel=d=>readable(d,{weekday:'short',month:'short',day:'numeric'});
  const short=d=>readable(d,{weekday:'short'});
  const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
  const duration=m=>[Math.floor(m/60)?Math.floor(m/60)+'h':'',m%60?m%60+'m':''].filter(Boolean).join(' ')||'0m';
  const twelve=h=>String(h%12||12);
  let prefs={zone:undefined,monday:true,military:false,focus:25,rest:5};
  let plan=null,requested='',kind='schedule',page=0,follow=true,connected='connecting',link=null;
  let version=0,revealUntil=0,hideHandle,refreshHandle,pending=false,saving=false,activeController=null;
  let timeFormatter,zone,minuteKey='',dateKey='',today='',minute=0,toastTimer;
  let timer={type:'focus',state:'idle',span:0,end:0,left:0};
  function military(){return lake.config.hourstyle==='planner'?prefs.military:lake.config.hourstyle==='24';}
  function current(){
    if(!timeFormatter||zone!==prefs.zone){
      zone=prefs.zone;
      const opt={timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
      try{timeFormatter=new Intl.DateTimeFormat('en-US',opt);}
      catch(_){delete opt.timeZone;timeFormatter=new Intl.DateTimeFormat('en-US',opt);}
    }
    const p=Object.fromEntries(timeFormatter.formatToParts(new Date()).map(x=>[x.type,x.value]));
    return {date:[p.year,p.month,p.day].join('-'),hour:Number(p.hour)%24,min:Number(p.minute)};
  }
  function clock(){
    const c=current();
    const key=[c.date,c.hour,c.min,military()].join('/');
    if(key===minuteKey)return;
    minuteKey=key;
    minute=c.hour*60+c.min;
    today=c.date;
    lake.setHour(c.hour);
    $('clockDigits').textContent=(military()?pad(c.hour):twelve(c.hour))+':'+pad(c.min);
    $('meridiem').textContent=military()?'':c.hour<12?'AM':'PM';
    if(dateKey!==today){
      $('longdate').textContent=dayLabel(today);
      $('year').textContent=today.slice(0,4);
      const last=dateKey;dateKey=today;
      if(last && plan && plan.today!==today && !lake.paused){
        selectDate('');return;
      }
    }
    if(plan&&kind==='schedule'&&plan.date===today){
      if(follow)showNext();
      entries();
    }
  }
  function formatTime(total){
    const m=(total%1440+1440)%1440,h=Math.floor(m/60);
    return (military()?pad(h):twelve(h))+':'+pad(m%60)+(military()?'':h<12?' AM':' PM');
  }
  function toast(msg,ms=2900){
    clearTimeout(toastTimer);
    $('toast').textContent=msg;
    $('toast').classList.add('show');
    toastTimer=setTimeout(()=>$('toast').classList.remove('show'),ms);
  }
  function make(tag,cls,parent,text){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!==undefined)node.textContent=String(text);
    if(parent)parent.appendChild(node);
    return node;
  }
  function icon(node,name){
    // Markup comes exclusively from the locally bundled, fixed SVG set.
    const holder=document.createElement('span');
    holder.innerHTML=icons[name]||icons.Circle;
    node.appendChild(holder.firstChild);
  }
  for(const [target,name] of [['back','ChevronLeft'],['forward','ChevronRight'],['older','ChevronLeft'],['newer','ChevronRight'],['reset','RotateCcw']])icon($(target),name);
  function revealActive(){return revealUntil>Date.now()&&!lake.paused&&!document.body.classList.contains('quiet');}
  function strip(){
    revealUntil=0;
    clearTimeout(hideHandle);
    if(plan)for(const group of kinds)for(const item of plan[group])delete item.title;
    $('entries').replaceChildren();
  }
  function hide(immediate=true){
    if(!revealUntil)return;
    ++version;
    if(activeController)activeController.abort();
    pending=false;
    strip();
    render();
    if(immediate)queue(120);
  }
  function reveal(){
    if(revealUntil){hide();return;}
    if(lake.paused||!plan||connected!=='linked'||saving)return;
    revealUntil=Date.now()+lake.config.privacy*1000;
    clearTimeout(hideHandle);
    hideHandle=setTimeout(()=>hide(),lake.config.privacy*1000);
    updatePrivacy();
    pull();
  }
  function updatePrivacy(){
    const b=$('privacy'),on=revealActive();
    const label=on?'Hide '+Math.ceil((revealUntil-Date.now())/1000)+'s':'Reveal';
    if(b.textContent!==label){
      b.replaceChildren();icon(b,on?'EyeOff':'Eye');b.append(label);
      b.classList.toggle('active',on);
      b.setAttribute('aria-label',on?'Hide titles':'Reveal titles for '+lake.config.privacy+' seconds');
    }
    b.disabled=!on&&(connected!=='linked'||!plan||!kinds.some(k=>plan[k].length));
  }
  function calendar(){
    const selected=requested||today;
    const start=plus(selected,-((stamp(selected).getUTCDay()+(prefs.monday?6:0))%7));
    const first=plus(today,-31),last=plus(today,31);
    const days=$('days');days.replaceChildren();
    for(let i=0;i<7;i++){
      const d=plus(start,i);
      const b=make('button','day'+(d===selected?' chosen':'')+(d===today?' current':''),days);
      make('b','',b,short(d));make('strong','',b,Number(d.slice(-2)));
      b.dataset.date=d;
      b.setAttribute('aria-label',dayLabel(d)+' '+d.slice(0,4));
      b.setAttribute('aria-pressed',String(d===selected));
      b.disabled=d<first||d>last;
      b.onclick=()=>selectDate(d);
    }
    for(const [id,inc] of [['back',-7],['forward',7]]){
      $(id).disabled=inc<0?start<=first:plus(start,6)>=last;
      $(id).onclick=()=>{
        let d=plus(selected,inc);
        selectDate(d<first?first:d>last?last:d);
      };
    }
    $('today').hidden=selected===today;
    $('today').replaceChildren();
    icon($('today'),'ArrowLeft');$('today').append('Today');
  }
  function selectDate(d){
    if(saving){toast('Finishing your check-in');return;}
    if(d===today)d='';
    requested=d;
    follow=true;page=0;
    strip();plan=null;pending=true;
    render();pull();
  }
  function nav(){
    const n=$('categories');n.replaceChildren();
    for(const name of kinds){
      const b=make('button',name===kind?'active':'',n,titles[name]);
      b.dataset.category=name;
      b.setAttribute('aria-pressed',String(name===kind));
      if(plan){
        const arr=plan[name],done=arr.filter(e=>e.done).length;
        const total=arr.length>99?'99+':arr.length;
        make('span','',b,name==='schedule'||arr.length>99?total:done+'/'+total);
      }
      b.onclick=()=>{
        if(name===kind&&follow)return;
        kind=name;page=0;follow=true;
        showNext();nav();entries();
      };
    }
    updatePrivacy();
  }
  function showNext(){
    if(!plan||kind!=='schedule'||!follow||plan.date!==today)return;
    const idx=plan.schedule.findIndex(e=>e.time&&mins(e.time)+e.length>minute);
    page=Math.max(0,Math.floor((idx<0?plan.schedule.length-1:idx)/itemCount));
  }
  function setPage(change){
    follow=false;page+=change;entries();
  }
  function displayStatus(){
    const sample=plan&&kinds.some(k=>plan[k].some(item=>item.example));
    const states={connecting:'Connecting',linked:sample?'Sample items':'Synced',pending:'Check PC code',access:'Check access',unlinked:'Link this PC',offline:'Offline',unavailable:'Sync paused',missing:'Start Daymark Link',invalid:'Refresh needed'};
    $('syncText').textContent=saving?'Saving…':states[connected]||'Retry sync';
    $('status').dataset.state=connected;
  }
  function render(){
    displayStatus();calendar();nav();entries();
    $('create').disabled=connected!=='linked';
  }

  function empty(){
    let title,subtitle;
    if(!plan){
      const help={
        missing:['Daymark Link is closed','Start Daymark Link in Windows to see your plan.'],
        offline:['You’re offline','Your plan will return when you reconnect.'],
        pending:['One last step','Match the PC code in Daymark under Connections.'],
        unlinked:['Link this PC','Right-click Daymark Link and choose “Connect this PC.”'],
        access:['Check Daymark Link','Open Manage connection in the tray to review access.'],
        connecting:['Bringing in your day','Connecting to Daymark Link…']
      };
      [title,subtitle]=pending&&connected==='linked'?['Loading your plan',dateLabel(requested||today)]:help[connected]||['Sync paused','Click the status by Daymark to try again.'];
    }else{
      const messages={
        schedule:['A clear calendar','No events scheduled'+(plan.date===today?' for today.':' for '+dateLabel(plan.date)+'.')],
        tasks:['Nothing on your list','No tasks due'+(plan.date===today?' today.':' on '+dateLabel(plan.date)+'.')],
        habits:['A rest day','No habits planned'+(plan.date===today?' for today.':' for '+dateLabel(plan.date)+'.')]
      };
      [title,subtitle]=messages[kind];
    }
    const area=make('div','empty',$('entries'));
    area.innerHTML='<svg viewBox="0 0 120 60" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="77" cy="16" r="10" fill="var(--sun)" stroke="none"/><path d="M6 45h108M16 45l18-24 9 10L57 9l27 36m-6-10 10-10 16 20M32 45l11-14m5-8 7 3 5-5 9 6M20 51h48m13 0h13M46 57h41"/></svg>';
    make('b','',area,title);make('span','',area,subtitle);
  }
  function eventInfo(row,e){
    const when=make('span','timelabel',row);
    if(e.carry)when.textContent='Overnight';
    else if(!e.time)when.textContent='All day';
    else{
      const [time,suffix]=formatTime(mins(e.time)).split(' ');
      when.textContent=time;
      if(suffix)make('small','',when,suffix);
    }
    make('i','',row);
  }
  function detail(row,e){
    if(!e.time)return;
    const start=mins(e.time),end=start+e.length;
    const isToday=plan.date===today,away=e.shift&&e.travel&&start>minute;
    const d=make('span','detail',row);
    if(isToday&&start<=minute&&end>minute){
      d.classList.add('live');d.textContent='Now · '+duration(end-minute)+' left';
    }else if(away&&(isToday||plan.date>today)){
      d.classList.add('travel');
      d.textContent=isToday&&start-e.travel<=minute?'Leave now':'Leave '+formatTime(start-e.travel)+(start<e.travel?' (−1d)':'');
    }else if(isToday&&start>minute&&start-minute<=60){
      d.classList.add('live');d.textContent='In '+duration(start-minute);
    }else if(e.carry||e.shift){
      d.textContent='Until '+formatTime(end)+(end>=1440?' +1':'');
    }else d.textContent=duration(e.length);
  }
  function rowFor(e,idx){
    const visible=revealActive()&&typeof e.title==='string';
    const row=make('div','row'+(visible?'':' private')+(e.done?' done':''),$('entries'));
    const isEvent=kind==='schedule',habit=kind==='habits';
    const tint=palette.includes(e.color)?e.color:habit?'jade':'gray';
    row.style.setProperty('--tint','var(--'+tint+')');
    let label;
    if(isEvent){
      eventInfo(row,e);
      label=e.shift?'Work shift':e.carry?'Overnight event':'Event '+(idx+1);
    }else{
      const check=make('button','check',row);
      icon(check,e.done?'CircleCheck':'Circle');
      const future=habit&&plan.date>today;
      check.disabled=!visible||future||saving||connected!=='linked';
      check.setAttribute('aria-label',future?'Future check-in':!visible?'Reveal titles to check off':e.done?'Mark incomplete':'Mark complete');
      check.setAttribute('aria-pressed',String(!!e.done));
      check.onclick=()=>save(e);
      if(habit)icon(make('span','symbol',row),visible?symbols[e.symbol]||'Leaf':'Leaf');
      else make('i','',row);
      label=(habit?'Habit ':'Task ')+(idx+1);
    }
    const name=make('span','label',row,visible?e.title:label);
    if(isEvent)detail(row,e);
    else if(habit)make('span','detail'+(e.done?' live':''),row,plan.date>today?'Upcoming':e.done?'Done':'Check-in');
    else {
      if(e.priority===2&&!e.done)icon(make('span','symbol',row),'Flag');
      make('span','detail'+(e.done?' live':''),row,e.done?'Done':e.time?formatTime(mins(e.time)):e.length?duration(e.length):'Anytime');
    }
    if(visible&&name.scrollWidth>name.clientWidth)name.classList.add('long');
  }
  function entries(){
    $('entries').replaceChildren();
    const items=plan?plan[kind]:[];
    const pages=Math.max(1,Math.ceil(items.length/itemCount));
    page=Math.max(0,Math.min(page,pages-1));
    if(!items.length)empty();
    else items.slice(page*itemCount,(page+1)*itemCount).forEach((item,i)=>rowFor(item,page*itemCount+i));
    $('pager').hidden=pages<=1;
    $('older').disabled=!page;
    $('newer').disabled=page+1>=pages;
    $('pageNum').textContent=(page+1)+' / '+pages;
    const selected=requested||today;
    let text='';
    if(selected!==today)text=dateLabel(selected)+(today.slice(0,4)!==selected.slice(0,4)?', '+selected.slice(0,4):'');
    if(plan&&items.length){
      let sub;
      if(kind!=='schedule'){
        const left=items.filter(e=>!e.done).length;
        sub=!left?'All done':kind==='habits'&&selected>today?'Future check-ins':!revealActive()?'Reveal to check off':left+' left';
      }else{
        const next=items.find(e=>e.time&&mins(e.time)>minute);
        const live=items.filter(e=>e.time&&mins(e.time)<=minute&&mins(e.time)+e.length>minute);
        const total=items.reduce((n,e)=>n+(e.time?e.length:0),0);
        if(selected===today&&live.length>1)sub='Overlapping events';
        else if(selected===today&&next&&mins(next.time)-minute>60)sub='Next in '+duration(mins(next.time)-minute);
        else if(total)sub=duration(total)+' scheduled';
        else sub=items.length+(items.length===1?' event':' events');
      }
      text+=(text?'  ·  ':'')+sub;
    }
    $('summary').textContent=text;
  }
  // The only data persisted by the page is the local, title-free focus timer.
  const timerKey='daymark.alpine.timer.v1';
  function remember(){
    try{localStorage.setItem(timerKey,JSON.stringify(timer));}catch(_){}
  }
  function recover(){
    try{
      const t=JSON.parse(localStorage.getItem(timerKey));
      if(t&&['focus','rest'].includes(t.type)&&['idle','running','paused','finished'].includes(t.state)&&
         [t.span,t.end,t.left].every(v=>Number.isSafeInteger(v)&&v>=0)&&t.span<=10800000&&t.left<=t.span&&t.end<=Date.now()+10800000)
        timer={type:t.type,state:t.state,span:t.span,end:t.end,left:t.left};
    }catch(_){}
  }
  function startLength(){return (timer.type==='focus'?prefs.focus:prefs.rest)*60000;}
  function timerTick(){
    if(timer.state==='idle')timer.left=timer.span=startLength();
    if(timer.state==='running'){
      timer.left=Math.max(0,Math.min(timer.span,timer.end-Date.now()));
      if(!timer.left){
        timer.state='finished';remember();
        toast(timer.type==='focus'?'Focus complete · Click play for a break':'Break complete · Ready to focus',6500);
      }
    }
    const running=timer.state==='running',finished=timer.state==='finished';
    const label=timer.type==='focus'?'Focus':'Break';
    const seconds=Math.ceil(timer.left/1000);
    const text=pad(Math.floor(seconds/60))+':'+pad(seconds%60);
    if($('remaining').textContent!==text)$('remaining').textContent=text;
    const modeLabel=finished?label+' complete':label;
    if($('modeLabel').textContent!==modeLabel)$('modeLabel').textContent=modeLabel;
    const act=running?'pause':'play';
    if($('play').dataset.mode!==act){
      $('play').innerHTML=icons[running?'Pause':'Play'];$('play').dataset.mode=act;
    }
    const cue=finished?'Start '+(timer.type==='focus'?'break':'focus'):(running?'Pause ':timer.state==='paused'?'Resume ':'Start ')+label.toLowerCase()+' timer';
    $('play').setAttribute('aria-label',cue);
    $('focus').classList.toggle('finished',finished);
    $('timerTrack').firstElementChild.style.transform='scaleX('+(timer.span?1-timer.left/timer.span:0)+')';
  }
  function resetTimer(change){
    if(change)timer.type=timer.type==='focus'?'rest':'focus';
    timer.state='idle';timer.left=timer.span=startLength();timer.end=0;
    remember();timerTick();relayTimer();
  }
  $('play').onclick=()=>{
    timerTick();
    if(timer.state==='finished')resetTimer(true);
    if(timer.state==='running'){
      timer.state='paused';timer.left=Math.max(0,timer.end-Date.now());timer.end=0;
    }else{
      timer.end=Date.now()+timer.left;timer.state='running';
    }
    remember();timerTick();relayTimer();
  };
  $('mode').onclick=()=>{
    if(timer.state==='running'||timer.state==='paused'){toast('Reset the timer before switching');return;}
    resetTimer(true);
  };
  $('reset').onclick=()=>{resetTimer(false);toast(timer.type==='focus'?'Focus timer reset':'Break timer reset');};

  let loadingSession;
  // Only the bridge can open the fixed Daymark editor. The wallpaper never sends
  // a title, URL or free text to Windows. Input happens in the signed-in planner.
  icon($('create'),'ArrowUpRight');
  $('create').onclick=async()=>{
    if(connected!=='linked'||lake.paused)return;
    const date=requested||today;
    hide();
    const response=await send({action:'taskWindow',date},new AbortController().signal);
    if(response.state==='opened'){toast('Opening Daymark · '+dateLabel(date));queue(6000);}
    else if(response.state!=='busy')toast('Use Add a task in the Daymark Link tray menu');
  };
  let lastTimer='',timerChain=Promise.resolve();
  function relayTimer(){
    if(!link)return;
    const end=timer.state==='running'?timer.end:0;
    if(!end&&!lastTimer)return;
    const fingerprint=link.endpoint+'|'+end+'|'+timer.type;
    if(lastTimer===fingerprint)return;
    lastTimer=fingerprint;
    const payload={action:'timer',end,rest:timer.type==='rest'};
    timerChain=timerChain.then(async()=>{
      if(lastTimer!==fingerprint)return;
      const c=new AbortController();
      const t=setTimeout(()=>c.abort(),3500);
      const r=await send(payload,c.signal);
      clearTimeout(t);
      if(lastTimer===fingerprint&&(r.state!=='timer'||!end))lastTimer='';
    });
  }
  function session(){
    if(link)return Promise.resolve(link);
    if(loadingSession)return loadingSession;
    loadingSession=new Promise(resolve=>{
      const file=document.createElement('script');
      let validated=null;
      window.daymarkSession=s=>{
        if(s&&/^http:\/\/127\.0\.0\.1:[1-9]\d{2,4}\/desktop$/.test(s.endpoint)&&/^[a-f0-9]{64}$/i.test(s.proof))
          validated={endpoint:s.endpoint,proof:s.proof};
      };
      file.onload=file.onerror=()=>{
        file.remove();delete window.daymarkSession;
        link=validated;loadingSession=null;resolve(link);
      };
      file.src='session.js?t='+Date.now();
      document.head.appendChild(file);
    });
    return loadingSession;
  }
  function diagnostics(){
    const visible=!!$('entries').querySelector('.row:not(.private)');
    const images=['day','night'].every(id=>$(id).complete&&$(id).naturalWidth>0);
    const ready=images&&document.fonts.status==='loaded'&&$('book').getBoundingClientRect().bottom<=innerHeight;
    return [lake.engine?'we':'web',innerWidth+'x'+innerHeight,document.documentElement.dataset.scene,
      visible?'visible':'hidden',ready?(plan?'loaded':'ready'):'starting',lake.paused?'paused':'live'].join('-');
  }
  async function send(payload,signal){
    const access=await session();
    if(!access||signal.aborted)return {state:'missing'};
    try{
      const resp=await fetch(access.endpoint,{
        method:'POST',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal,
        headers:{'Content-Type':'application/json','X-Daymark-Session':access.proof,'X-Daymark-Display':diagnostics()},
        body:JSON.stringify(payload)
      });
      if(!/application\/json/i.test(resp.headers.get('content-type')||'')){
        if(link===access)link=null;
        return {state:'missing'};
      }
      const data=await resp.json();
      return data&&typeof data.state==='string'?data:{state:'unavailable'};
    }catch(_){
      if(!signal.aborted&&link===access)link=null;
      return {state:'missing'};
    }
  }
  function queue(ms){
    clearTimeout(refreshHandle);
    if(!lake.paused)refreshHandle=setTimeout(()=>pull(),ms);
  }
  function failed(state){
    strip();plan=null;connected=state;render();
    queue(state==='missing'?5200:state==='offline'?18000:32000);
  }
  let firstPaint=true;
  // One title-free sync fills the first frame even if the display starts paused.
  // All subsequent traffic is suspended with Wallpaper Engine.
  async function pull(first=false){
    clearTimeout(refreshHandle);
    if(lake.paused&&!first)return;
    if(saving){queue(950);return;}
    const id=++version;
    if(activeController)activeController.abort();
    const controller=new AbortController();activeController=controller;
    const timeout=setTimeout(()=>controller.abort(),14500);
    const ask=revealActive(),date=requested;
    pending=true;
    const res=await send({action:'view',reveal:ask,...(date?{date}:{})},controller.signal);
    clearTimeout(timeout);
    if(id!==version)return;
    pending=false;activeController=null;
    if(lake.paused&&!first){strip();render();return;}
    if(ask&&!revealActive()){hide();queue(50);return;}
    if(res.state==='invalid'&&date){selectDate('');return;}
    if(res.state!=='linked'||!kinds.every(k=>Array.isArray(res[k]))||!res.date||!res.today){failed(res.state);return;}
    if(date&&res.date!==date){failed('invalid');return;}
    connected='linked';plan=res;
    if(!ask)for(const k of kinds)for(const e of plan[k])delete e.title;
    prefs={zone:res.zone,military:!!res.military,monday:!!res.monday,focus:res.focus||25,rest:res.rest||5};
    clock();timerTick();relayTimer();
    if(id!==version)return;
    if(firstPaint&&kind==='schedule'&&!plan.schedule.length){
      if(plan.tasks.length)kind='tasks';
      else if(plan.habits.length)kind='habits';
    }
    showNext();render();
    const verify=firstPaint;firstPaint=false;
    queue(verify?2400:document.body.classList.contains('quiet')?100000:45000);
  }
  async function save(item){
    if(!plan||saving||!revealActive()||typeof item.title!=='string'||!Number.isSafeInteger(item.rev))return;
    if(kind==='habits'&&plan.date>today)return;
    const payload={action:'check',date:plan.date,rev:item.rev,done:!item.done};
    ++version;
    if(activeController)activeController.abort();
    clearTimeout(refreshHandle);
    saving=true;displayStatus();entries();
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),14500);
    const res=await send(payload,controller.signal);
    clearTimeout(timeout);
    saving=false;
    if(res.state==='saved'){
      item.done=payload.done;
      item.rev=res.rev;
      toast(payload.done?'Checked off in Daymark':'Marked incomplete',1800);
      render();
    }else if(res.state==='changed')toast('Updated elsewhere · Refreshing');
    else{failed(res.state);toast('Couldn’t confirm that change · Check Daymark');return;}
    await pull();
  }
  $('today').onclick=()=>selectDate('');
  $('privacy').onclick=reveal;
  $('older').onclick=()=>setPage(-1);
  $('newer').onclick=()=>setPage(1);
  $('status').onclick=async()=>{
    if(saving)return;
    $('syncText').textContent='Refreshing';
    await pull();
    if(connected==='linked')toast('Up to date',1500);
  };
  window.addEventListener('preferences',()=>{
    hide(false);clock();render();if(!firstPaint)queue(150);
  });
  window.addEventListener('lightchange',e=>{
    if(document.body.classList.contains('quiet'))return;
    toast(({day:'Golden day',night:'Northern lights',auto:'Following the clock'})[e.detail],1800);
  });
  window.addEventListener('quietchange',e=>{
    hide(false);
    if(e.detail){$('toast').classList.remove('show');queue(100000);}
    else queue(80);
  });
  function playback(){
    if(firstPaint&&pending&&!revealUntil){strip();render();return;}
    ++version;
    if(activeController)activeController.abort();
    clearTimeout(refreshHandle);
    pending=false;strip();render();
    if(!lake.paused){clock();timerTick();queue(150);}
  }
  window.addEventListener('playback',playback);
  document.addEventListener('visibilitychange',playback);
  window.addEventListener('pagehide',()=>{strip();++version;});
  window.addEventListener('online',()=>queue(180));
  window.addEventListener('offline',()=>hide());
  let last=Date.now();
  function heartbeat(){
    const now=Date.now();
    if(revealUntil&&(now-last>2500||now<last||!revealActive()))hide();
    if(!lake.paused){
      if(Math.abs(now-last)>60000)queue(200);
      clock();timerTick();
      if(revealUntil)updatePrivacy();
    }
    last=now;
  }
  recover();clock();timerTick();render();
  window.addEventListener('load',()=>document.fonts.ready.then(()=>{
    if(firstPaint&&!pending&&!revealUntil)pull(true);
  }),{once:true});
  setInterval(heartbeat,1000);
})();
