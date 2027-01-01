import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, protocol, safeStorage, session, shell, Tray } from "electron";
import fs from "node:fs";
import path from "node:path";
import { internalRequest } from "./api.mjs";
import { openDatabase } from "./database.mjs";
import { createWallpaper } from "./wallpaper.mjs";
import { googleLogin } from "./login.mjs";
const googleClient = typeof __DAYMARK_DESKTOP_CLIENT__ === "undefined" ? "" : __DAYMARK_DESKTOP_CLIENT__;

const appID="com.kdgralpine.daymark2027";
const url="daymark://planner/";
const types={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".woff2":"font/woff2",".webp":"image/webp",".webmanifest":"application/manifest+json",".png":"image/png",".svg":"image/svg+xml",".ico":"image/x-icon",".txt":"text/plain"};
const isApp=(address)=>{
  try{
    const u=new URL(address);
    return u.protocol==="daymark:" && u.host==="planner" && !u.username && !u.password;
  }catch{return false;}
};

protocol.registerSchemesAsPrivileged([{scheme:"daymark",privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
app.setAppUserModelId(appID);
let main,tray,wallpaper,database;
let quitting=false;
let firstTrayHint=true;
const resources=app.getAppPath();
const icon=path.join(resources,"daymark.ico");
const startupArgs=["--tray"];
function display(){
  if(!main || main.isDestroyed())return;
  if(main.isMinimized())main.restore();
  main.show();main.focus();
}
function addTask(date){
  display();
  main?.webContents.send("new-task",date);
}
function alarm(rest){
  if(!Notification.isSupported())return;
  const notice=new Notification({title:"Daymark · "+(rest?"Break complete":"Focus complete"),body:rest?"Ready to focus?":"Time for a breather.",icon});
  notice.on("click",display);
  notice.show();
}
function quit(){
  quitting=true;
  app.quit();
}
function menu(){
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:"Open Daymark",click:display},
    {label:"New task",click:()=>{
      const now=new Date();
      addTask(new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10));
    }},
    ...(wallpaper.enabled?[{label:"Show wallpaper project",click:()=>shell.showItemInFolder(wallpaper.project)}]:[]),
    {type:"separator"},
    {label:"Quit Daymark",click:quit},
  ]));
}
async function manage(action){
  if(action==="enable")await wallpaper.enable();
  if(action==="disable")wallpaper.disable();
  if(action==="folder" && wallpaper.enabled)shell.showItemInFolder(wallpaper.project);
  if(action==="startup-on" || action==="startup-off"){
    if(!app.isPackaged)throw Error("Startup is available in the installed application.");
    app.setLoginItemSettings({openAtLogin:action==="startup-on",args:startupArgs,name:"Daymark2027"});
  }
  if(action!=="status")menu();
  return {
    enabled:wallpaper.enabled,
    project:wallpaper.enabled?wallpaper.project:undefined,
    startup:app.getLoginItemSettings({args:startupArgs,name:"Daymark2027"}).openAtLogin,
  };
}
async function route(request){
  try{
    if(!isApp(request.url))return new Response(null,{status:403});
    const u=new URL(request.url);
    if(u.pathname.startsWith("/api/"))return await internalRequest(request,u,manage);
    if(!["GET","HEAD"].includes(request.method))return new Response(null,{status:405});
    const file=u.pathname==="/"?"index.html":u.pathname.slice(1);
    const mime=types[path.extname(file)];
    if(!/^[\w-]+\.[a-z0-9]+$/i.test(file) || !mime)return new Response(null,{status:404});
    const data=await fs.promises.readFile(path.join(resources,"ui",file));
    return new Response(request.method==="HEAD"?null:data,{headers:{"Content-Type":mime,"X-Content-Type-Options":"nosniff","Cache-Control":"no-store"}});
  }catch{return Response.json({error:"Daymark could not complete this action."},{status:500});}
}
function external(address) {
  try{
    const next=new URL(address);
    if(!["http:","https:"].includes(next.protocol) || !next.hostname || next.username || next.password || address.length>4096)return;
    void shell.openExternal(next.href).catch(()=>{});
  }catch{/* Ignore malformed calendar links. */}
}
async function start(){
  const local=app.getPath("userData");
  database=openDatabase(path.join(local,"Data"),safeStorage);
  wallpaper=createWallpaper({
    db:database,folder:path.join(local,"Wallpaper"),source:path.join(resources,"wallpaper"),
    task:addTask,changed:()=>main?.webContents.send("planner-changed"),alarm
  });
  if(database.wallpaperEnabled()){
    try{await wallpaper.enable();}catch{/* Users can re-enable it in Connections. */}
  }
  const ses=session.defaultSession;
  ses.protocol.handle("daymark",route);
  const allowed=(contents,permission)=>!!contents && contents===main?.webContents && isApp(contents.getURL()) &&
    (permission==="notifications"||permission==="clipboard-sanitized-write");
  ses.setPermissionCheckHandler(allowed);
  ses.setPermissionRequestHandler((contents,permission,callback)=>callback(allowed(contents,permission)));
  ses.on("will-download",(event,item,contents)=>{
    const name=item.getFilename();
    if(contents!==main?.webContents || !isApp(contents.getURL()) ||
       !item.getURL().startsWith("blob:") || !/\.(ics|json)$/i.test(name)){
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({title:"Save from Daymark",defaultPath:path.join(app.getPath("downloads"),path.basename(name))});
    item.once("done",(_,state)=>{
      if(state==="interrupted")void dialog.showMessageBox(main,{message:"The file could not be saved. Choose another folder and try again.",type:"warning"});
    });
  });
  Menu.setApplicationMenu(null);
  main=new BrowserWindow({
    title:"Daymark 2027",icon,width:1390,height:940,minWidth:360,minHeight:540,
    backgroundColor:nativeTheme.shouldUseDarkColors?"#142626":"#f6f8f6",
    show:false,autoHideMenuBar:true,
    webPreferences:{
      nodeIntegration:false,sandbox:true,contextIsolation:true,webSecurity:true,
      webviewTag:false,backgroundThrottling:false,
      preload:path.join(resources,"preload.cjs")
    }
  });
  if (googleClient) {
    let attempt;
    const authorized = event => {
      const frame=event.senderFrame;
      if (!frame || event.sender!==main.webContents || frame!==main.webContents.mainFrame || !isApp(frame.url)) return false;
      return new URL(frame.url).pathname==="/";
    };
    ipcMain.handle("google-login",async event=>{
      if (attempt || !authorized(event)) return null;
      const request=new AbortController();
      attempt=request;
      try {
        const id=await googleLogin(googleClient,link=>shell.openExternal(link),request.signal);
        if(request.signal.aborted || !authorized(event))return null;
        display();
        return id;
      } catch (error) {
        if(request.signal.aborted || error?.message==="cancelled")return null;
        return error?.message==="client-required"?"browser-required":"unavailable";
      }
      finally {if(attempt===request)attempt=null;}
    });
    ipcMain.on("cancel-google-login",event=>{if(authorized(event))attempt?.abort();});
    main.webContents.on("did-start-navigation",(_event,_target,_inPlace,top)=>{if(top)attempt?.abort();});
    main.webContents.on("render-process-gone",()=>attempt?.abort());
    app.on("before-quit",()=>attempt?.abort());
  }
  main.webContents.setWindowOpenHandler(({url:target})=>{
    external(target);return {action:"deny"};
  });
  main.webContents.on("will-navigate",(event,target)=>{
    if(!isApp(target)){event.preventDefault();external(target);}
    else if(new URL(target).pathname!=="/")event.preventDefault();
  });
  main.webContents.on("will-attach-webview",event=>event.preventDefault());
  main.webContents.on("render-process-gone",(_,details)=>{
    if(quitting || details.reason==="clean-exit")return;
    void dialog.showMessageBox({type:"error",message:"Daymark stopped unexpectedly. Reopen your saved plan?",buttons:["Reopen","Quit"],cancelId:1}).then(({response})=>{
      if(response===0){void main.loadURL(url);display();}else quit();
    });
  });
  tray=new Tray(icon);
  tray.setToolTip("Daymark 2027");
  tray.on("click",display);menu();
  main.on("close",event=>{
    if(quitting)return;
    event.preventDefault();
    main.hide();
    if(firstTrayHint){
      firstTrayHint=false;
      tray.displayBalloon({title:"Daymark is in the tray",content:"Click the mountain icon to reopen your planner. Right-click it to quit.",noSound:true});
    }
  });
  main.on("query-session-end",()=>{quitting=true;});
  main.once("ready-to-show",()=>{if(!process.argv.includes("--tray"))display();});
  await main.loadURL(url);
}
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on("second-instance",display);
  app.on("activate",display);
  app.on("before-quit",()=>{quitting=true;});
  app.on("will-quit",()=>{
    wallpaper?.close();tray?.destroy();database?.close();
  });
  app.whenReady().then(start).catch((err)=>{
    if(!app.isPackaged)console.error(err);
    dialog.showErrorBox("Daymark 2027","Couldn’t open the local planner. Make sure your Windows profile is writable and that you have the current version of Daymark. Your existing planner files have been kept.");
    quit();
  });
}
