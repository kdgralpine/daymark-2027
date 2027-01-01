import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { wallpaperRequest } from "./api.mjs";

const files=["index.html","lake.css","lake.js","planner.js","preview.png","project.json","icons.js",
  ...["day.png","night.png","dm-sans.woff2","dm-sans-license.txt","lucide-license.txt","newsreader.woff2","newsreader-license.txt"].map(name=>"assets/"+name)];
function atomic(file,contents){
  const temp=file+"."+randomBytes(8).toString("hex")+".tmp";
  try {
    fs.writeFileSync(temp,contents,{flag:"wx",mode:0o600});
    fs.renameSync(temp,file);
  } finally {
    if(fs.existsSync(temp))fs.unlinkSync(temp);
  }
}
function validDate(date){
  if(typeof date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const parsed=Date.parse(date+"T12:00:00Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0,10)===date && Math.abs(parsed-Date.now())<33*86400000;
}

// One random per-process proof goes to the running scene. A separate in-memory
// key authorizes only the view/check routes. Neither grants a planner API token.
export function createWallpaper({db,source,folder,task,changed,alarm}){
  let active=null;
  let nextTask=0;
  let timer;
  let busy=false;
  const sessionFile=path.join(folder,"session.js");
  const project=path.join(folder,"project.json");
  async function handle(req,res,context) {
    const reply=(code,obj)=>{
      res.writeHead(code,{"Content-Type":"application/json"});
      res.end(JSON.stringify(obj));
    };
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    const origin=req.headers.origin;
    if(context!==active || req.url!=="/desktop" || req.socket.remoteAddress!=="127.0.0.1" ||
       req.headers.host!=="127.0.0.1:"+req.socket.localPort)return reply(404,{state:"unavailable"});
    if(origin && !["null","file://"].includes(origin))return reply(403,{state:"unavailable"});
    if(origin){res.setHeader("Access-Control-Allow-Origin",origin);res.setHeader("Vary","Origin");}
    if(req.method==="OPTIONS"){
      res.setHeader("Access-Control-Allow-Methods","POST");
      res.setHeader("Access-Control-Allow-Headers","Content-Type, X-Daymark-Session, X-Daymark-Display");
      res.setHeader("Access-Control-Max-Age","300");
      if(req.headers["access-control-request-private-network"]==="true")res.setHeader("Access-Control-Allow-Private-Network","true");
      res.writeHead(204);res.end();return;
    }
    const proof=Buffer.from(req.headers["x-daymark-session"] || "");
    if(req.method!=="POST" || !/^application\/json(?:;|$)/i.test(req.headers["content-type"]||"") ||
      proof.length!==context.proof.length || !timingSafeEqual(proof,context.proof))return reply(403,{state:"unavailable"});
    if(context.pending>=3)return reply(429,{state:"busy"});
    if(Number(req.headers["content-length"])>2048)return reply(413,{state:"invalid"});
    context.pending++;
    try {
      let length=0;
      const chunks=[];
      for await(const chunk of req){
        length+=chunk.length;
        if(length>2048)return reply(413,{state:"invalid"});
        chunks.push(chunk);
      }
      if(active!==context)return reply(403,{state:"unlinked"});
      const data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if(!data || typeof data!=="object" || Array.isArray(data))return reply(400,{state:"invalid"});
      if(data.action==="taskWindow" && Object.keys(data).length===2 && validDate(data.date)){
        if(Date.now()<nextTask)return reply(429,{state:"busy"});
        nextTask=Date.now()+4000;
        task(data.date);
        return reply(200,{state:"opened"});
      }
      if(data.action==="timer" && Object.keys(data).length===3 && typeof data.rest==="boolean" && Number.isSafeInteger(data.end)){
        const left=data.end-Date.now();
        if(data.end!==0 && (left<=0 || left>10805000))return reply(400,{state:"invalid"});
        clearTimeout(timer);
        if(data.end)timer=setTimeout(()=>alarm(data.rest),left);
        return reply(200,{state:"timer"});
      }
      const response=await wallpaperRequest(data,context.key);
      if(response.ok && data.action==="check")changed();
      if(active!==context)return reply(403,{state:"unlinked"});
      return reply(response.status,await response.json());
    } catch { return reply(400,{state:"invalid"}); }
    finally {context.pending--;}
  }
  function close(){
    const old=active;
    active=null;
    clearTimeout(timer);
    if(old){
      old.server.close();
      old.server.closeAllConnections();
      old.proof.fill(0);
    }
    if(fs.existsSync(sessionFile)){
      try{atomic(sessionFile,"// Daymark is offline.\n");}catch{/* The old random port is closed. */}
    }
  }
  async function enable(){
    if(active)return;
    if(busy)throw Error("Already opening");
    busy=true;
    try{
      fs.mkdirSync(path.join(folder,"assets"),{recursive:true});
      for(const file of files)atomic(path.join(folder,file),fs.readFileSync(path.join(source,file)));
      const context={key:randomBytes(32).toString("hex"),proof:Buffer.from(randomBytes(32).toString("hex")),pending:0};
      const server=createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:8000},(req,res)=>{
        void handle(req,res,context).catch(()=>res.destroy());
      });
      context.server=server;
      server.maxConnections=16;
      server.listen(0,"127.0.0.1");
      await once(server,"listening");
      active=context;
      const info={endpoint:"http://127.0.0.1:"+server.address().port+"/desktop",proof:context.proof.toString()};
      db.connect(createHash("sha256").update(context.key).digest("hex"));
      atomic(sessionFile,"window.daymarkSession && window.daymarkSession("+JSON.stringify(info)+");\n");
    }catch(e){
      close();
      db.disconnect();
      throw e;
    }finally{busy=false;}
  }
  return {enable,project,close,get enabled(){return !!active;},disable(){close();db.disconnect();}};
}
