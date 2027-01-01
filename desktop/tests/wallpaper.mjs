import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir, cp, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from '../../daymark/node_modules/playwright-core/index.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const site=resolve(root,'work/fixture');
const proof='a'.repeat(64);
const expectedDate='2027-01-01';
let queue=[], simulatedState='linked',conflict=false, held=null,holdNextReveal=false;
let requests=0,changes=0,protectedViews=0;
const schedule=[
 ['08:00',45,'jade','Meet my coach'],
 ['10:00',90,'orange','Financial accounting'],
 ['13:00',45,'violet','Studio workshop'],
 ['17:00',300,'violet','Evening shift'],
 ['',0,'blue','The all-day event']
].map(([time,length,color,title],i)=>({time,length,color,title,shift:i===3,travel:i===3?30:0,carry:false,example:true,rev:i+1}));
const tasks=['Pick up an order','<img alt="private" src="no.png">','Create a reading plan for the rest of the semester and reserve the quiet study room','Send notes'].map((title,i)=>({title,time:i===0?'09:00':'',done:i===3,example:true,priority:i===0?2:0,length:35,rev:i+10,color:['violet','blue','orange','jade'][i]}));
const habits=['Water','Morning run','Reading','Quiet time'].map((title,i)=>({title,done:i===1||i===2,example:true,symbol:['water','run','read','mind'][i],rev:i+50}));
const server=createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','null');
 res.setHeader('Access-Control-Allow-Headers','content-type,x-daymark-session,x-daymark-display');
 res.setHeader('Access-Control-Allow-Methods','POST');
 res.setHeader('Access-Control-Allow-Private-Network','true');
 res.setHeader('Cache-Control','no-store');
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
 const json=(body,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))};
 if(req.method!=='POST'||req.headers['x-daymark-session']!==proof||req.url!=='/desktop')return json({state:'denied'},403);
 const chunks=[];for await(const part of req)chunks.push(part);
 const msg=JSON.parse(Buffer.concat(chunks));
 queue.push(msg);
 if(simulatedState!=='linked')return json({state:simulatedState},503);
 if(msg.action==='taskWindow'){
  assert.deepEqual(Object.keys(msg).sort(),['action','date']);
  return json({state:'opened'});
 }
 if(msg.action==='timer')return json({state:'timer'});
 if(msg.action==='view'){
  requests++;
  if(!msg.reveal)protectedViews++;
  if(msg.reveal&&holdNextReveal){
    holdNextReveal=false;
    await new Promise(resolve=>{held=resolve});
  }
  const date=msg.date||expectedDate;
  const data=items=>date==='2027-01-03'?[]:items.map(({title,...rest})=>msg.reveal?{...rest,title}:rest);
  return json({state:'linked',date,today:expectedDate,zone:'UTC',monday:true,military:false,focus:25,rest:5,schedule:data(schedule),tasks:data(tasks),habits:data(habits)});
 }
 if(msg.action==='check'){
  assert.deepEqual(Object.keys(msg).sort(),['action','date','done','rev']);
  const item=[...habits,...tasks].find(e=>e.rev===msg.rev);
  if(!item||conflict){conflict=false;return json({state:'changed'},409)}
  changes++;
  item.done=msg.done;
  item.rev+=200;
  return json({state:'saved',rev:item.rev});
 }
 json({state:'invalid'},400);
});
await new Promise((ok,reject)=>server.once('error',reject).listen(0,'127.0.0.1',ok));
const config={proof,endpoint:'http://127.0.0.1:'+server.address().port+'/desktop'};
await mkdir(site,{recursive:true});
await cp(resolve(root,'wallpaper'),site,{recursive:true});
const connect=()=>writeFile(resolve(site,'session.js'),'window.daymarkSession('+JSON.stringify(config)+')');
await connect();
const browser=await chromium.launch({headless:true,channel:'chrome'});
const page=await browser.newPage({viewport:{width:1920,height:1080},timezoneId:'UTC'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
page.setDefaultTimeout(4000);
const q=selector=>page.locator(selector);
const click=sel=>q(sel).click();
const text=sel=>q(sel).innerText();
const until=async fn=>page.waitForFunction(fn,null,{timeout:4000});
const reveal=async()=>{await click('#privacy');await q('.row:not(.private)').first().waitFor()};
const hide=async()=>{await click('#privacy');await q('.row.private').first().waitFor()};
const checkHidden=async()=>{
 assert.equal(await q('.row:not(.private)').count(),0);
 const serialized=await page.evaluate(()=>document.documentElement.outerHTML+JSON.stringify(localStorage)+JSON.stringify(sessionStorage));
 for(const e of [...schedule,...tasks,...habits])assert(!serialized.includes(e.title),'Private item present after hiding');
};
const props=async obj=>page.evaluate(o=>window.wallpaperPropertyListener.applyUserProperties(Object.fromEntries(Object.entries(o).map(([k,v])=>[k,{value:v}]))),obj);
const shot=async name=>page.screenshot({path:resolve(root,'work',name+'.png'),animations:'allow'});
const load=async()=>{await page.goto(pathToFileURL(resolve(site,'index.html')).href);await page.evaluate(()=>document.fonts.ready)};
try{
 await page.clock.install({time:new Date('2027-01-01T07:24:02Z')});
 await load();
 await q('#status[data-state="linked"]').waitFor();
 assert(!queue[0].reveal);
 await checkHidden();
 assert.equal(await text('#longdate'),'Friday, January 1');
 assert.equal(await text('#clockDigits'),'7:24');
 assert.equal(await q('html').getAttribute('data-scene'),'day');
 assert.equal(await q('.row').count(),3);
 await page.waitForTimeout(200);
 const animations=()=>page.evaluate(()=>document.querySelector('#atmosphere').getAnimations({subtree:true}).map(t=>t.currentTime));
 const t1=await animations();
 await page.clock.fastForward(500);
 const t2=await animations();
 assert(t1.length===24&&t2.length===24&&t2[0]>t1[0],"Water lights should move on the shared clock");
 await page.mouse.click(1110,940);
 assert(await q('.wave').count()>0);
 await props({motion:false});
 await shot('mock-day');
 await click('#orb');
 assert.equal(await q('html').getAttribute('data-scene'),'night');
 await page.clock.fastForward(2500);
 await shot('mock-night');
 await props({motion:true});
 await page.clock.fastForward(1000);
 const stars=await animations();
 assert(stars.length>40,"Night sky and fireflies should appear");
 await page.evaluate(()=>window.wallpaperPropertyListener.setPaused(true));
 await page.clock.fastForward(2000);
 assert.deepEqual(await animations(), stars);
 await page.evaluate(()=>window.wallpaperPropertyListener.setPaused(false));
 await page.clock.fastForward(1000);
 assert((await animations())[0]>stars[0]);
 await props({motion:false});
 await click('#newer');
 assert((await text('#entries')).includes('Leave 4:30 PM'));
 await click('#older');
 await click('[data-category="tasks"]');
 assert(await q('.check').first().isDisabled());
 await reveal();
 assert((await text('#entries')).includes('Pick up an order'));
 assert.equal(await q('.row img').count(),0);
 await shot('mock-tasks');
 await q('.check').first().click();
 await until(()=>document.querySelector('.row').classList.contains('done'));
 await until(()=>!document.querySelector('.check').disabled);
 assert.equal(changes,1);assert.equal(tasks[0].done,true);
 conflict=true;
 await q('.check').first().click();
 await until(()=>document.querySelector('#toast').textContent.includes('elsewhere'));
 assert.equal(changes,1);assert.equal(tasks[0].done,true);
 await click('[data-category="habits"]');
 await q('.check').first().click();
 await until(()=>document.querySelector('.row').classList.contains('done'));
 assert.equal(changes,2);assert.equal(habits[0].done,true);
 await hide();
 await checkHidden();
 await click('[data-date="2027-01-02"]');
 await q('.row.private').first().waitFor();
 await click('#create');await until(()=>document.querySelector('#toast').textContent.includes('Opening Daymark'));
 assert.equal(queue.find(r=>r.action==='taskWindow').date,'2027-01-02');
 assert.equal(changes,2);
 await reveal();
 assert(await q('.check').first().isDisabled());
 await click('[data-date="2027-01-03"]');
 await until(()=>document.querySelector('.empty b')?.textContent==='A rest day');
 await checkHidden();
 await shot('mock-empty');
 await click('#forward');assert.equal(await q('.chosen').getAttribute('data-date'),'2027-01-10');
 for(let i=0;i<5;i++){if(!await q('#forward').isDisabled())await click('#forward')}
 assert(await q('#forward').isDisabled());
 assert.equal(await q('.chosen').getAttribute('data-date'),'2027-02-01');
 await click('#today');await click('[data-category="schedule"]');
 await q('.row.private').first().waitFor();
 await reveal();
 await page.clock.fastForward(31000);
 await checkHidden();
 assert.equal(await text('#privacy'),'Reveal');
 await reveal();
 await page.evaluate(()=>window.wallpaperPropertyListener.setPaused(true));
 await checkHidden();
 await page.evaluate(()=>window.wallpaperPropertyListener.setPaused(false));
 await reveal();
 await click('#cabin');
 await q('#restore').waitFor({state:'visible'});
 await checkHidden();
 await click('#restore');
 await props({hourstyle:'24',privacy:5});
 await until(()=>document.querySelector('#clockDigits').textContent.startsWith('07:'));
 await reveal();
 await page.clock.fastForward(5300);
 await checkHidden();
 holdNextReveal=true;
 await click('#privacy');await page.waitForTimeout(250);
 assert(held,'Reveal was expected to be in flight');
 await click('#privacy');held();held=null;
 await q('.row.private').first().waitFor();
 await checkHidden();
 assert.equal(await text('#remaining'),'25:00');
 await click('#play');await page.clock.fastForward(12550);await click('#play');
 const pause=await text('#remaining');assert.match(pause,/^24:4[56789]$/);
 await page.clock.fastForward(5000);assert.equal(await text('#remaining'),pause);
 await page.reload();await q('.row.private').first().waitFor();
 assert.equal(await text('#remaining'),pause);
 await click('#play');await page.clock.fastForward(26*60000);
 assert.equal(await text('#remaining'),'00:00');
 assert.equal(await text('#modeLabel'),'Focus complete');
 await click('#play');assert.equal(await text('#modeLabel'),'Break');
 await click('#reset');assert.equal(await text('#remaining'),'05:00');
 await page.waitForTimeout(100);
 assert(queue.some(q=>q.action==='timer'&&q.end>0&&!q.rest));
 assert(queue.some(q=>q.action==='timer'&&q.end===0));
 await click('#mode');assert.equal(await text('#remaining'),'25:00');
 simulatedState='unlinked';await click('#status');
 await q('#status[data-state=unlinked]').waitFor();await checkHidden();
 simulatedState='linked';await click('#status');
 await q('#status[data-state=linked]').waitFor();
 await props({motion:false});
 for(const [width,height] of [[1920,1080],[1280,720],[1366,768],[2560,1440],[3440,1440],[1080,1920]]){
  await page.setViewportSize({width,height});
  await page.waitForTimeout(80);
  const box=await q('#book').boundingBox();
  assert(box.x>=0&&box.x+box.width<=width&&box.y+box.height<=height*.955,'Overflow '+width+'x'+height);
  if(width===1280)await shot('mock-720');
 }
 await writeFile(resolve(site,'session.js'),'// Offline.');
 await page.reload();
 await q('#status[data-state=missing]').waitFor();
 await connect();
 await page.clock.fastForward(6000);
 await q('#status[data-state=linked]').waitFor();
 await checkHidden();
 assert(!errors.filter(e=>!e.includes('409')&&!e.includes('503')).length,errors.join(' / '));
 console.log({requests,protectedViews,changes,result:'Pass · planner, timer, date navigation, privacy, reconnect, six layouts'});
} catch(e) {
 console.error(errors.slice(0,6));console.error('last action',queue.at(-1));
 await shot('mock-failure').catch(()=>{});
 throw e;
}finally{if(held)held();await browser.close();server.closeAllConnections();server.close()}
