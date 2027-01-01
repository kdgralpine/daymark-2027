'use strict';
// Build only. The wallpaper ships local SVG, with no React runtime.
const { createRequire }=require("node:module");
const path=require("node:path");
const fs=require("node:fs");
const req=createRequire(path.resolve(__dirname,'../../daymark/package.json'));
const React=req('react');
const {renderToStaticMarkup}=req('react-dom/server');
const set=req("lucide-react");
const names = ["ArrowLeft","ArrowRight","ArrowUpRight","ChevronLeft","ChevronDown","ChevronRight","Check","CircleCheck","Circle","Eye","EyeOff","RefreshCw","RotateCcw","Timer","Play","Pause","Coffee","Sun","Moon","SunMoon","CloudOff","Mountain","MountainSnow","CalendarDays","CalendarCheck","PanelsTopLeft","LayoutPanelLeft","PanelLeftClose","PanelLeftOpen","Clock","Cloud","Radio","Dot","Sparkles","Footprints","BriefcaseBusiness","Route","ListChecks","Flower2","Heart","Notebook","BookOpen","Droplet","Dumbbell","Leaf","Bed","Music","GraduationCap","Utensils","Palette","Flag","AlarmClock","CircleHelp","Lock","LockOpen","Maximize","Minimize","X","Volume2","CircleAlert","Calendar","CheckCheck","ListTodo","Crosshair","MousePointerClick","CirclePause"];
const icons=Object.fromEntries(names.map(name=>{
  if (!set[name]) throw new Error(name);
  const svg=renderToStaticMarkup(React.createElement(set[name],{size:24,strokeWidth:1.8, 'aria-hidden':'true'}));
  return [name,svg.replace(/\sclass="[^"]+"/,'').replace(/\swidth="24" height="24"/,'')];
}));
fs.writeFileSync(path.join(__dirname,'../wallpaper/icons.js'),"// Lucide, see assets/lucide-license.txt\nwindow.daymarkIcons="+JSON.stringify(icons,null,1)+";\n");
fs.copyFileSync(path.join(path.dirname(req.resolve('lucide-react')),'../../LICENSE'),path.join(__dirname,'../wallpaper/assets/lucide-license.txt'));
