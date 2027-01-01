import * as sync from "../../daymark/app/api/sync/route";
import * as feeds from "../../daymark/app/api/feeds/route";
import { POST as desktop } from "../../daymark/app/api/desktop/route";
import { json, failure } from "../../daymark/lib/server";

const origin="https://daymark.invalid";
const routes=new Map([["/api/sync",sync],["/api/feeds",feeds]]);
const commands=new Set(["status","enable","disable","folder","startup-on","startup-off"]);

// The packaged, isolated app protocol is the only caller of the management
// routes. Never proxy request headers or arbitrary destinations from a page.
export async function internalRequest(request,url,wallpaper) {
  const method=request.method;
  const source=request.headers.get("origin");
  if(source && source!=="daymark://planner")return failure("Invalid app origin.",403);
  if(method!=="GET" && method!=="POST")return failure("Unknown operation.",405);
  if(method==="POST" && !request.headers.get("content-type")?.startsWith("application/json"))return failure("Use JSON.",415);
  const body=method==="POST"?await request.text():undefined;
  if(body && Buffer.byteLength(body)>1_000_000)return failure("Change too large.",413);
  if(url.pathname==="/api/wallpaper" && method==="POST"){
    const data=JSON.parse(body);
    if(!data || !commands.has(data.action) || Object.keys(data).length!==1)return failure("Invalid command.");
    return json(await wallpaper(data.action));
  }
  const handlers=routes.get(url.pathname);
  if(!handlers)return failure("Unknown app request.",404);
  if(!url.pathname.startsWith("/api/") || request.headers.get("X-Daymark-Account")!=="windows")return failure("Invalid account.",403);
  const safe=new Request(origin+url.pathname+url.search,{
    method,body,headers:{Origin:origin,"Content-Type":"application/json","X-Daymark-Account":"windows"}
  });
  return handlers[method](safe);
}

export async function wallpaperRequest(payload,key){
  if(!["view","check"].includes(payload?.action))return failure("Only planner views and check-ins are available.",403);
  return desktop(new Request(origin+"/api/desktop",{
    method:"POST",headers:{"X-Daymark-Link":key,"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  }));
}
