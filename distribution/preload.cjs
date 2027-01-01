// No filesystem, shell or general-purpose IPC capability is exposed to the UI.
const {ipcRenderer,contextBridge}=require("electron");
if (__DAYMARK_LOGIN_ENABLED__ && process.isMainFrame && location.protocol==="daymark:" && location.host==="planner" && location.pathname==="/") {
  contextBridge.exposeInMainWorld("daymarkLogin",{
    google:()=>ipcRenderer.invoke("google-login"),
    cancel:()=>ipcRenderer.send("cancel-google-login"),
  });
}
ipcRenderer.on("planner-changed",()=>window.dispatchEvent(new Event("daymark:sync")));
ipcRenderer.on("new-task",(_event,date)=>{
  if(typeof date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(date)){
    window.dispatchEvent(new CustomEvent("daymark:task",{detail:date}));
  }
});
