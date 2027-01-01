import {chromium} from '../../daymark/node_modules/playwright-core/index.mjs';
import {fileURLToPath} from 'node:url';
const b=await chromium.launch({headless:true,channel:'chrome'});
try{
  const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:0.3});
  await p.goto(new URL('../wallpaper/index.html',import.meta.url).href);
  await p.evaluate(()=>window.wallpaperPropertyListener.applyUserProperties({light:{value:'night'},motion:{value:false}}));
  await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  await p.screenshot({clip:{x:840,y:0,width:1080,height:1080},path:fileURLToPath(new URL('../wallpaper/preview.png',import.meta.url))});
}finally{await b.close()}
