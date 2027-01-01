(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const config={light:'auto',motion:true,emphasis:100,inset:8,privacy:30,hourstyle:'planner'};
  let ready=false, engine=false, paused=false, lastHour=new Date().getHours(), temporary='',world;
  let motionTick=0,maxFPS=10;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=(num,a,b)=>Math.max(a,Math.min(b,num));
  const light=()=>temporary || config.light;
  function refreshScene(hour=lastHour){
    lastHour=hour;
    const scheme=light()==='auto'?(hour>=7&&hour<18?'day':'night'):light();
    document.documentElement.dataset.scene=scheme;
    if(!ready)return;
    const next=light()==='auto'?(scheme==='day'?'night':'day'):light()==='night'?'day':'auto';
    const theme=$('theme');
    theme.innerHTML=window.daymarkIcons[light()==='day'?'Sun':light()==='night'?'Moon':'SunMoon'];
    theme.setAttribute('aria-label','Lake light, '+light()+'. Switch to '+next);
    theme.title=theme.getAttribute('aria-label');
    document.body.classList.toggle('still',!config.motion||reduced.matches);
    size();
    scheduleMotion();
  }
  // Align slow environmental effects to a single, low-frequency update. Updating
  // every twinkle on a separate compositor clock keeps the full monitor busy.
  function scheduleMotion(){
    clearInterval(motionTick);
    const area=$('atmosphere');
    if(!ready||!area||typeof area.getAnimations!=='function'||!config.motion||reduced.matches||paused||document.hidden)return;
    const tracks=area.getAnimations({subtree:true}).filter(track=>track.animationName!=='wave');
    if(!tracks.length)return;
    for(const track of tracks)track.pause();
    const tick=()=>{
      if(paused||document.hidden)return;
      const at=performance.now();
      for(const track of tracks)track.currentTime=at;
    };
    tick();
    motionTick=setInterval(tick,Math.ceil(1000/maxFPS));
  }
  function switchLight(){
    temporary=light()==='auto'?(document.documentElement.dataset.scene==='day'?'night':'day'):light()==='night'?'day':'auto';
    refreshScene();
    window.dispatchEvent(new CustomEvent('lightchange',{detail:light()}));
  }
  function size(){
    const w=innerWidth||1920,h=innerHeight||1080;
    const bg=Math.max(w/1672,h/941);
    world={width:1672*bg,height:941*bg,x:(w-1672*bg)*.5,y:(h-941*bg)*.5};
    Object.assign($('atmosphere').style,{left:world.x+'px',top:world.y+'px',width:world.width+'px',height:world.height+'px'});
    const scale=Math.min(h/1080,w/(w/h<1.36?1020:1640))*config.emphasis/100;
    const offset=Math.max(20*scale,Math.min(w*config.inset/100,w-695*scale));
    const top=Math.max(h*.03,(h-934*scale)/2);
    Object.assign($('stage').style,{left:offset+'px',top:top+'px',transform:'scale('+scale+')'});
    Object.assign($('restore').style,{left:offset+'px',top:top+'px',width:52*scale+'px',height:52*scale+'px'});
    function spot(name,x,y,r) {
      Object.assign($(name).style,{left:(world.x+(x-r)*bg)+'px',top:(world.y+(y-r)*bg)+'px',
        width:(2*r*bg)+'px',height:(2*r*bg)+'px'});
    }
    spot('orb',document.documentElement.dataset.scene==='day'?1031:1046,250,51);
    spot('cabin',1375,650,49);
  }
  function motion(){
    const area=$('atmosphere');
    function speck(kind,x,y,speed,delay,style={}){
      const span=document.createElement('span');
      span.className=kind;
      Object.assign(span.style,{left:x+'%',top:y+'%',animationDuration:speed+'s',animationDelay:-delay+'s'},style);
      area.appendChild(span);
      return span;
    }
    let seed=20;
    const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
    for(let i=0;i<22;i++){
      const x=37+rnd()*49,y=1+rnd()*(x>74?10:18),r=1+rnd()*2;
      speck('frost nocturnal',x,y,3.6+6*rnd(),10*rnd(),{width:r+'px',height:r+'px'});
    }
    for(let i=0;i<24;i++){
      const x=i<11?58.3+rnd()*3.7:i<16?81+rnd()*2.1:46+rnd()*23;
      const y=i<11?69+rnd()*25:i<16?78+rnd()*9:76+rnd()*16;
      speck('glint',x,y,4+5*rnd(),10*rnd(),{width:(.45+1.7*rnd())+'%'});
    }
    for(let i=0;i<7;i++){
      speck('fairy nocturnal',74+18*rnd(),70+4*rnd(),7+10*rnd(),14*rnd());
    }
    for(const kind of ['window nocturnal','startrail nocturnal']){
      const s=document.createElement('span');s.className=kind;area.appendChild(s);
    }
    window.addEventListener('click',e=>{
      if(!config.motion||reduced.matches||paused||e.target!==document.body&&e.target!==document.documentElement)return;
      const x=(e.clientX-world.x)/world.width*100,y=(e.clientY-world.y)/world.height*100;
      if(y<75||x>87||area.getElementsByClassName('wave').length>=12)return;
      for(const delay of [0,.38]){
        const wave=speck('wave',x,y,1.9,-delay,{margin:'-13px 0 0 -60px'});
        wave.addEventListener('animationend',()=>wave.remove(),{once:true});
        setTimeout(()=>wave.remove(),3200);
      }
    });
  }
  function init(){
    ready=true;
    $('theme').onclick=$('orb').onclick=switchLight;
    $('cabin').onclick=$('zen').onclick=$('restore').onclick=()=>{
      const quiet=document.body.classList.toggle('quiet');
      $('stage').setAttribute('aria-hidden',String(quiet));
      window.dispatchEvent(new CustomEvent('quietchange',{detail:quiet}));
    };
    $('zen').innerHTML=window.daymarkIcons.Maximize;
    $('restore').innerHTML=window.daymarkIcons.Minimize;
    motion();
    refreshScene();
    window.addEventListener('resize',size);
    document.addEventListener('visibilitychange',scheduleMotion);
    if(reduced.addEventListener)reduced.addEventListener('change',()=>refreshScene());
  }
  // Wallpaper Engine sends property changes and playback notifications here.
  window.wallpaperPropertyListener={
    applyUserProperties(properties){
      engine=true;
      if(!properties)return;
      const pick=(k,choices)=>{
        if(properties[k]&&choices.includes(properties[k].value)){config[k]=properties[k].value;return true;}
        return false;
      };
      if(pick('light',['auto','night','day']))temporary='';
      pick('motion',[true,false]);
      pick('hourstyle',['planner','12','24']);
      for(const [key,min,max] of [['privacy',5,30],['emphasis',75,105],['inset',0,30]]){
        const val=properties[key]&&Number(properties[key].value);
        if(Number.isFinite(val))config[key]=Math.round(clamp(val,min,max));
      }
      refreshScene();
      if(ready)window.dispatchEvent(new Event('preferences'));
    },
    applyGeneralProperties(p){
      engine=true;
      if(p&&Number.isFinite(Number(p.fps))&&Number(p.fps)>0){
        maxFPS=clamp(Number(p.fps),1,10);scheduleMotion();
      }
    },
    setPaused(value){
      engine=true;paused=!!value;
      if(ready){
        document.body.classList.toggle('suspended',paused);
        scheduleMotion();
        window.dispatchEvent(new Event('playback'));
      }
    }
  };
  window.lake={config,init,setHour(hour){if(hour!==lastHour)refreshScene(hour);},
    get engine(){return engine||typeof window.wallpaperRegisterAudioListener==='function';},
    get paused(){return paused||document.hidden;}
  };
  refreshScene();
})();
