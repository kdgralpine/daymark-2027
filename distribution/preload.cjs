// No filesystem, shell or general-purpose IPC capability is exposed to the UI.
const {ipcRenderer}=require("electron");
ipcRenderer.on("planner-changed",()=>window.dispatchEvent(new Event("daymark:sync")));
ipcRenderer.on("new-task",(_event,date)=>{
  if(typeof date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(date)){
    window.dispatchEvent(new CustomEvent("daymark:task",{detail:date}));
  }
});
