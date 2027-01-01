using System.Diagnostics;
using System.Text.Json;

internal sealed class Tray:ApplicationContext
{
    private readonly NotifyIcon icon;
    private readonly ToolStripMenuItem state;
    private readonly Cloud cloud;
    private readonly Bridge bridge;
    private readonly ContextMenuStrip menu;
    private readonly Icon logo;
    private readonly Control ui = new();
    private bool exiting;
    private readonly System.Windows.Forms.Timer alarm=new(){Interval=1000};
    private readonly ToolStripMenuItem notify;
    private readonly ToolStripMenuItem calendarAlerts;
    private readonly string calendarQuiet=Path.Combine(Cloud.Home,"quiet-calendars");
    private readonly System.Windows.Forms.Timer checkFeeds = new(){Interval=4000};
    private readonly CancellationTokenSource stop = new();
    private long lastReview = 0;
    private readonly string quiet=Path.Combine(Cloud.Home,"quiet-focus");
    private long timerEnd;
    private bool rest;
    internal Tray(Cloud cloud, Bridge bridge){
        this.cloud=cloud;
        this.bridge=bridge;
        ui.CreateControl();
        _=ui.Handle;
        menu=new ContextMenuStrip();
        menu.ShowImageMargin=false;
        state=new ToolStripMenuItem("Daymark Link   ·   Ready"){Enabled=false};
        menu.Items.Add(state);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Open Daymark",null,(_,_)=>Cloud.OpenPlanner());
        menu.Items.Add("Add a task",null,(_,_)=>Cloud.OpenPlanner("?add=task"));
        notify=new ToolStripMenuItem("Focus timer alerts"){CheckOnClick=true,Checked=!File.Exists(quiet)};
        notify.Click+=(_,_)=>{
            try {
                if(notify.Checked) File.Delete(quiet);
                else Cloud.Atomic(quiet,"off");
            } catch {notify.Checked=!File.Exists(quiet);}
        };
        menu.Items.Add(notify);
        calendarAlerts=new ToolStripMenuItem("Calendar change alerts"){CheckOnClick=true,Checked=!File.Exists(calendarQuiet)};
        calendarAlerts.Click+=(_,_)=>{
            try{
                if(calendarAlerts.Checked)File.Delete(calendarQuiet);
                else Cloud.Atomic(calendarQuiet,"off");
            }catch{calendarAlerts.Checked=!File.Exists(calendarQuiet);}
        };
        menu.Items.Add(calendarAlerts);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Manage connection",null,(_,_)=>Cloud.OpenPlanner("?setup=desktop"));
        menu.Items.Add("Connect this PC",null,async (_,_)=>await Pair());
        menu.Items.Add("PC code   ·   "+cloud.Fingerprint).Enabled=false;
        menu.Items.Add(new ToolStripSeparator());
        if(File.Exists(DisplayChoice.Backup))menu.Items.Add("Switch wallpaper on display 2…",null,(_,_)=>DisplayChoice.Prompt());
        menu.Items.Add("Quit Daymark Link",null,(_,_)=>ExitThread());
        logo=Icon.ExtractAssociatedIcon(Environment.ProcessPath!)??SystemIcons.Application;
        icon=new NotifyIcon{Icon=logo,Text="Daymark Link",ContextMenuStrip=menu,Visible=true};
        icon.DoubleClick+=(_,_)=>Cloud.OpenPlanner();
        bridge.Changed+=Changed;
        bridge.TimerChanged+=TimerChanged;
        checkFeeds.Tick+=async (_,_)=>await RefreshCalendars();
        checkFeeds.Start();
        alarm.Tick+=(_,_)=>{
            if(timerEnd==0){alarm.Stop();return;}
            var ms=timerEnd-DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if(ms>0)return;
            timerEnd=0;
            alarm.Stop();
            if(!notify.Checked || ms < -120000 || exiting)return;
            icon.ShowBalloonTip(7000,rest?"Daymark · Break complete":"Daymark · Focus complete",
                rest?"Ready for another focus session?":"Time to stretch. Start a break from your wallpaper.",ToolTipIcon.Info);
        };
    }
    // The signed-in planner chooses each calendar, and the server does all
    // importing. Neither the raw feed nor a title is returned by this action.
    private async Task RefreshCalendars(){
        checkFeeds.Stop();
        int delay=300;
        string health="offline";
        try{
            var r=await cloud.Send("{\"action\":\"refreshFeeds\"}",stop.Token,23);
            if(exiting)return;
            health=r.State;
            if(r.Status==200 && r.State=="refreshed"){
                using var doc=JsonDocument.Parse(r.Json);
                var message=doc.RootElement;
                delay=Math.Clamp(message.GetProperty("delay").GetInt32(),15,900);
                bool changed=message.GetProperty("changed").GetBoolean();
                bool review=message.GetProperty("review").GetBoolean();
                if(review)health="review";
                if(calendarAlerts.Checked && changed)
                    icon.ShowBalloonTip(7000,"Daymark · Calendar updated","Your schedule changed. Open Daymark to review your inbox.",ToolTipIcon.Info);
                if(calendarAlerts.Checked && review && (lastReview==0||Environment.TickCount64-lastReview>=21600000)){
                    lastReview=Environment.TickCount64;
                    icon.ShowBalloonTip(7000,"Daymark · Check your calendar","A calendar needs a refresh. Open Connections in Daymark to review it.",ToolTipIcon.Info);
                }
            }else if(r.State is "unlinked" or "pending") delay=900;
        }catch{health="offline";}
        finally{
            if(!exiting){
                try {Cloud.Atomic(Cloud.FeedStatus,JsonSerializer.Serialize(new{state=health,updated=DateTimeOffset.UtcNow}));}catch{}
                checkFeeds.Interval=delay*1000;
                checkFeeds.Start();
            }
        }
    }
    private void TimerChanged(long until,bool isRest){
        if(exiting || ui.IsDisposed)return;
        try{
            ui.BeginInvoke(new Action(()=>{
                if(exiting)return;
                timerEnd=until;rest=isRest;
                if(timerEnd==0)alarm.Stop();
                else alarm.Start();
            }));
        }catch(InvalidOperationException){}
    }
    private void Changed(string status){
        if(exiting || ui.IsDisposed)return;
        try {
            ui.BeginInvoke(new Action(()=>{
               if(exiting)return;
               var s=status switch{
                 "linked" or "saved"=>"Connected",
                 "pending"=>"Check the PC code",
                 "offline"=>"Waiting for internet",
                 "access"=>"Check Site access",
                 "unlinked"=>"Not linked",
                 "changed"=>"Refreshing",
                 "ready"=>"Ready",
                 _=>"Waiting to sync"
               };
               state.Text="Daymark Link   ·   "+s;
               icon.Text="Daymark Link · "+s;
            }));
        }catch(InvalidOperationException){}
    }
    private async Task Pair(){
        var r=await cloud.Pair();
        if(exiting)return;
        Changed(r.State);
        if(r.Status==200)Cloud.OpenPlanner("?setup=desktop");
        else icon.ShowBalloonTip(6000,"Daymark Link","Could not start pairing. Check your connection or use Manage connection.",ToolTipIcon.Info);
    }
    protected override void ExitThreadCore(){
        exiting=true;
        bridge.Changed-=Changed;
        bridge.TimerChanged-=TimerChanged;
        alarm.Stop();alarm.Dispose();
        checkFeeds.Stop();checkFeeds.Dispose();stop.Cancel();stop.Dispose();
        icon.Visible=false;
        icon.Dispose();logo.Dispose();
        menu.Dispose();ui.Dispose();
        base.ExitThreadCore();
    }
}

internal static class Program {
 [STAThread]
 public static int Main(string[] args){
   Directory.CreateDirectory(Cloud.Home);
   try{
     if(args is ["--check-restore"])return DisplayChoice.Test();
     using var client=new Cloud();
     if(args is ["--pair"] || args is ["--check"]) {
        bool pair=args[0]=="--pair";
        var r=(pair?client.Pair():client.Send("{\"action\":\"view\"}")).GetAwaiter().GetResult();
        if(r.Status==200){
          using var doc=JsonDocument.Parse(r.Json);
          var root=doc.RootElement;
          if(pair){
            var match=root.GetProperty("code").GetString()==client.Fingerprint;
            Console.WriteLine("Pair request: "+r.State+" · public device ID "+client.Fingerprint+" · match "+match);
            return match?0:3;
          }
          if(r.State=="linked"){
            bool redacted=true;
            foreach(var group in new[]{"schedule","tasks","habits"})
            foreach(var item in root.GetProperty(group).EnumerateArray()) {
                if(item.TryGetProperty("title",out _)||item.TryGetProperty("notes",out _)||item.TryGetProperty("url",out _)||item.TryGetProperty("location",out _))redacted=false;
            }
            Console.WriteLine("Verified: linked | titles hidden = "+redacted);
            return redacted?0:3;
          }
        }
        Console.WriteLine("Companion status: "+r.Status+" "+r.State);
        return 2;
     }
     using var single=new Mutex(true,@"Local\Daymark.Link.Source.2027",out var first);
     if(!first)return 0;
     var bridge=new Bridge(client);
     bridge.Start().GetAwaiter().GetResult();
     try{
       ApplicationConfiguration.Initialize();
       using var tray = new Tray(client,bridge);
       Application.Run(tray);
     }
     finally {bridge.Stop().GetAwaiter().GetResult();single.ReleaseMutex();}
     return 0;
   }catch(Exception e){
     var failure = "Could not start Daymark Link: " + e.GetType().Name;
     Console.WriteLine(failure);
     if(args.Length==0){
       try{Cloud.Atomic(Cloud.Diagnostic,JsonSerializer.Serialize(new{ state="error",error=e.GetType().Name,updated=DateTimeOffset.UtcNow}));}catch{}
     }
     return 1;
   }
 }
}
