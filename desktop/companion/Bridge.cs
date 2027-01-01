using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

internal sealed class Bridge(Cloud cloud)
{
    private readonly string proof=Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    private readonly SemaphoreSlim gate = new(3,3);
    private WebApplication? api;
    private readonly object sync=new();
    private string loopback="";
    internal event Action<string>? Changed;
    internal event Action<long, bool>? TimerChanged;
    private long nextTaskWindow;
    // Local actions never forward input to a command line or accept arbitrary URLs.
    private async Task LocalAction(HttpContext context, JsonElement data, string op) {
        var res=context.Response;
        string? state=null;
        if(op=="taskWindow" && data.EnumerateObject().Count()==2 &&
            data.TryGetProperty("date",out var date) && date.ValueKind==JsonValueKind.String &&
            DateOnly.TryParseExact(date.GetString(),"yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture,
              System.Globalization.DateTimeStyles.None,out var day) &&
            Math.Abs(day.DayNumber-DateOnly.FromDateTime(DateTime.UtcNow).DayNumber)<=32){
            bool allowed;
            lock(sync){
                allowed=Environment.TickCount64>=nextTaskWindow;
                if(allowed)nextTaskWindow=Environment.TickCount64+4000;
            }
            state=allowed?(Cloud.OpenPlanner("?add=task",day)?"opened":"unavailable"):"busy";
        }
        if(op=="timer" && data.EnumerateObject().Count()==3 &&
            data.TryGetProperty("end",out var end) && end.ValueKind==JsonValueKind.Number &&
            end.TryGetInt64(out long until) && data.TryGetProperty("rest",out var rest) &&
            rest.ValueKind is JsonValueKind.True or JsonValueKind.False) {
            var remaining=until-DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if(until==0 || (until>0 && remaining>0 && remaining<=10805000)){
                TimerChanged?.Invoke(until,rest.GetBoolean());
                state="timer";
            }
        }
        res.ContentType="application/json";
        res.StatusCode=state==null?400:200;
        await res.WriteAsync(JsonSerializer.Serialize(new{state=state??"invalid"}),context.RequestAborted);
    }
    internal async Task Start(){
        var b=WebApplication.CreateSlimBuilder(new WebApplicationOptions {Args=Array.Empty<string>(),ContentRootPath=AppContext.BaseDirectory});
        b.Logging.ClearProviders();
        b.WebHost.ConfigureKestrel(server=>{
            server.AddServerHeader=false;
            server.Limits.MaxRequestBodySize=2048;
            server.Limits.MaxConcurrentConnections=16;
            server.Limits.RequestHeadersTimeout=TimeSpan.FromSeconds(8);
            server.Listen(IPAddress.Loopback,0);
        });
        api=b.Build();
        api.Run(Handle);
        await api.StartAsync().ConfigureAwait(false);
        loopback=api.Urls.Single();
        if(!loopback.StartsWith("http://127.0.0.1:",StringComparison.Ordinal))throw new Exception("Unexpected binding");
        Directory.CreateDirectory(Cloud.Project);
        // This file exists only in the local runtime copy. Its random capability
        // expires with this process, and grants no access to the hosted Site.
        var session=JsonSerializer.Serialize(new {endpoint=loopback+"/desktop",proof});
        Cloud.Atomic(Cloud.Session,"window.daymarkSession && window.daymarkSession("+session+");");
        Log("ready");
    }
    internal async Task Stop() {
        try{
            if(File.Exists(Cloud.Session))Cloud.Atomic(Cloud.Session,"// Link stopped.");
            if(api!=null) {await api.StopAsync(TimeSpan.FromSeconds(1)).ConfigureAwait(false); await api.DisposeAsync();}
        }catch{}
        Log("stopped");
    }
    internal void Log(string state,string display=""){
        lock(sync){
            try{Cloud.Atomic(Cloud.Diagnostic,JsonSerializer.Serialize(new {state,display,updated=DateTimeOffset.UtcNow}));}catch{}
        }
        Changed?.Invoke(state);
    }
    private async Task Handle(HttpContext c) {
        var req=c.Request;
        var res=c.Response;
        res.Headers.CacheControl="no-store";
        res.Headers["X-Content-Type-Options"]="nosniff";
        if(req.Host.Value!=$"127.0.0.1:{c.Connection.LocalPort}" || req.Path!="/desktop" || req.QueryString.HasValue
            || c.Connection.RemoteIpAddress is not {} src || !IPAddress.IsLoopback(src)){
            res.StatusCode=404;return;
        }
        var origin=req.Headers.Origin.ToString();
        if(origin is not ("" or "null" or "file://")) {res.StatusCode=403;return;}
        if(origin.Length>0) {
            res.Headers["Access-Control-Allow-Origin"]=origin;
            res.Headers["Vary"]="Origin";
        }
        if(req.Method=="OPTIONS"){
            res.Headers["Access-Control-Allow-Methods"]="POST";
            res.Headers["Access-Control-Allow-Headers"]="Content-Type, X-Daymark-Session, X-Daymark-Display";
            res.Headers["Access-Control-Max-Age"]="300";
            if(req.Headers["Access-Control-Request-Private-Network"]=="true")res.Headers["Access-Control-Allow-Private-Network"]="true";
            res.StatusCode=204;return;
        }
        var provided=req.Headers["X-Daymark-Session"].ToString();
        if(req.Method!="POST" || !req.HasJsonContentType() ||
           !CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(provided),Encoding.ASCII.GetBytes(proof))){
            res.StatusCode=403;return;
        }
        if(!await gate.WaitAsync(0)){res.StatusCode=429;return;}
        try{
            using var doc=await JsonDocument.ParseAsync(req.Body,new JsonDocumentOptions{MaxDepth=3},c.RequestAborted);
            var data=doc.RootElement;
            if(data.ValueKind!=JsonValueKind.Object || !data.TryGetProperty("action",out var cmd) ||
               cmd.ValueKind!=JsonValueKind.String || data.EnumerateObject().Count(p=>p.Name=="action")!=1){res.StatusCode=400;return;}
            var op=cmd.GetString();
            if(op is "timer" or "taskWindow"){await LocalAction(c,data,op);return;}
            if(op is not ("view" or "check")){res.StatusCode=400;return;}
            var result=await cloud.Send(data.GetRawText(),c.RequestAborted);
            var display=req.Headers["X-Daymark-Display"].ToString();
            if(display.Length>60||display.Any(x=>!(char.IsAsciiLetterOrDigit(x)||x=='-'||x=='.')))display="";
            Log(result.State,display);
            res.ContentType="application/json";
            res.StatusCode=result.Status;
            await res.WriteAsync(result.Json,c.RequestAborted);
        }catch(JsonException){res.StatusCode=400;}
         catch(OperationCanceledException){}
         catch(Exception){if(!res.HasStarted)res.StatusCode=500;}
        finally{gate.Release();}
    }
}
