import {chromium} from '../../daymark/node_modules/playwright-core/index.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
// Read-only preflight. No reveal calls and no recording of the returned plan.
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.name+': '+e.message.slice(0,90)));
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().replace(/http[^ ]+/g,'[address]').slice(0,140))});
 let hidden=true,views=0;
 page.on('response',async res=>{
   if(!res.url().endsWith('/desktop')||res.request().method()!=='POST'||!res.ok())return;
   const result=await res.json().catch(()=>null);
   if(result?.state==='linked'){
     views++;
     for(const k of ['tasks','habits','schedule'])for(const e of result[k]){
       for(const p of ['title','location','notes','url','link'])if(p in e)hidden=false;
     }
   }
 });
 await page.goto(pathToFileURL(resolve(process.env.LOCALAPPDATA,'Daymark/Source/Desktop/Wallpaper/index.html')).href);
 await page.locator('#status[data-state="linked"]').waitFor({timeout:12000}).catch(()=>{});
 if(await page.locator('#status').getAttribute('data-state')!=='linked'){
   console.log(errors.slice(0,5), await page.locator('#status').getAttribute('data-state'));
   throw new Error('Desktop did not link');
 }
 await page.waitForFunction(()=>document.fonts.status==='loaded');
 await page.waitForTimeout(3100);
 const result=await page.evaluate(()=>({
   hidden:!document.querySelector('.row:not(.private)'),
   fit:document.querySelector('#book').getBoundingClientRect().bottom < 1020,
   art:[...document.images].every(img=>img.complete&&img.naturalWidth),
   fonts:document.fonts.check('20px DM')&&document.fonts.check('40px News')
 }));
 console.log({views,redacted:hidden,result,errors:errors.slice(0,3)});
 assert(views>0&&hidden&&Object.values(result).every(Boolean)&&!errors.length);
 if(process.argv.includes('--local-layout'))await page.screenshot({path:'work/local-hidden.png'});
}finally{await browser.close()}
