using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

// Optional, user-initiated rollback for an unnamed playlist. The Wallpaper Engine
// CLI can load only saved names. This helper never writes a running engine's file.
internal static class DisplayChoice
{
    internal static string Backup => Path.Combine(Cloud.Home,"previous.json");
    private static readonly string[] MenuPath = [Environment.UserName,"general","wallpaperconfig","selectedwallpapers","Monitor1"];
    private static readonly string FileOnDisk = Path.Combine(Cloud.Project,"index.html");
    private static bool Running() {
        foreach(var exe in new[]{"wallpaper32","wallpaper64","wallpaperui"}){
            var all=Process.GetProcessesByName(exe);
            foreach(var p in all)p.Dispose();
            if(all.Length>0)return true;
        }
        return false;
    }
    private static JsonNode Selection(JsonNode root){
        if(root[Environment.UserName]?["general"]?["wallpaperconfig"]?["layout"]?.GetValue<int>()!=0)
            throw new InvalidOperationException("Wallpaper Engine needs a separate wallpaper on each display.");
        foreach(var key in MenuPath)root=root[key]??throw new InvalidDataException("The second display could not be identified.");
        return root;
    }
    // Splice only the active selection. All unrelated bytes and properties survive.
    private static byte[] ReplaceSelection(byte[] initial,JsonNode replacement){
        var reader=new Utf8JsonReader(initial);
        int layer=0;
        while(reader.Read()){
            if(reader.TokenType!=JsonTokenType.PropertyName||reader.CurrentDepth!=layer+1||
               reader.GetString()!=MenuPath[layer])continue;
            if(!reader.Read()||reader.TokenType!=JsonTokenType.StartObject)throw new InvalidDataException();
            if(++layer<MenuPath.Length)continue;
            int start=(int)reader.TokenStartIndex;
            reader.Skip();
            int after=(int)reader.BytesConsumed;
            var ms=new MemoryStream();
            ms.Write(initial,0,start);
            ms.Write(Encoding.UTF8.GetBytes(replacement.ToJsonString()));
            ms.Write(initial,after,initial.Length-after);
            var output=ms.ToArray();
            var before=JsonNode.Parse(initial)!;
            Selection(before).ReplaceWith(replacement.DeepClone());
            if(!JsonNode.DeepEquals(before,JsonNode.Parse(output)))throw new InvalidDataException("Verification failed.");
            return output;
        }
        throw new InvalidDataException("Unexpected display profile.");
    }
    private record Option(string Config,byte[] From,byte[] To,string Caption);
    private static Option Prepare(){
        var snap=JsonNode.Parse(File.ReadAllBytes(Backup))!;
        if(snap["location"]?.ToString()!="Monitor1")throw new InvalidDataException("Wrong display.");
        var exe=snap["wallpaperengine"]!.ToString();
        var folder=Path.GetDirectoryName(exe)!;
        if(!File.Exists(exe)||Path.GetFileName(exe) is not ("wallpaper32.exe" or "wallpaper64.exe")||
           !Directory.Exists(Path.Combine(folder,"projects","defaultprojects")))throw new DirectoryNotFoundException();
        var path=Path.Combine(folder,"config.json");
        var initial=File.ReadAllBytes(path);
        var current=Selection(JsonNode.Parse(initial)!);
        var original=snap["selection"]!.DeepClone();
        var playlist=original["playlist"]?["items"]?.AsArray();
        if(playlist==null||playlist.Count<1||!File.Exists(snap["active"]!.ToString())||!File.Exists(FileOnDisk))
            throw new InvalidOperationException("The saved wallpaper or Daymark files are missing.");
        var media=snap["active"]!.ToString().Replace('\\','/');
        if(!playlist.Any(p=>StringComparer.OrdinalIgnoreCase.Equals(p?.ToString().Replace('\\','/'),media)))
            throw new InvalidDataException("The saved selection has changed.");
        original["file"]=media;
        bool isPlanner=StringComparer.OrdinalIgnoreCase.Equals(current["file"]?.ToString().Replace('/','\\'),FileOnDisk)&&
           (current["playlist"]?["items"]?.AsArray().Count??0)==0;
        if(!isPlanner&&!JsonNode.DeepEquals(current["playlist"],original["playlist"]))
            throw new InvalidOperationException("Display 2 has a different wallpaper or playlist. Daymark left it alone.");
        var next=isPlanner?original:new JsonObject{["file"]=FileOnDisk.Replace('\\','/')};
        var updated=ReplaceSelection(initial,next);
        var restored=ReplaceSelection(updated,current);
        if(!JsonNode.DeepEquals(JsonNode.Parse(restored),JsonNode.Parse(initial)))throw new InvalidDataException();
        return new Option(path,initial,updated,isPlanner?"Restore your previous "+playlist.Count+"-item playlist":"Reapply Daymark");
    }
    internal static int Test(){
        try{
            var drop=Prepare();
            Console.WriteLine("Display 2 rollback and round trip verified in memory. No settings changed.");
            return 0;
        }catch(Exception ex){
            Console.WriteLine("Rollback check failed: "+ex.GetType().Name);
            return 1;
        }
    }
    internal static void Prompt(){
        try {
            var opt=Prepare();
            var title="Daymark · Display 2";
            if(MessageBox.Show(opt.Caption+" on display 2?\n\nQuit Wallpaper Engine from its tray menu first. Then choose OK and reopen Wallpaper Engine. You can switch back here later. Display 1 stays unchanged.",title,MessageBoxButtons.OKCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.OK)return;
            if(Running())throw new InvalidOperationException("Quit Wallpaper Engine before switching. No settings were changed.");
            var dir=Path.GetDirectoryName(opt.Config)!;
            var backup=Path.Combine(dir,"config_backups");
            Directory.CreateDirectory(backup);
            var id=Guid.NewGuid().ToString("N");
            var temp=Path.Combine(dir,"daymark-"+id+".tmp");
            try{
                File.WriteAllBytes(temp,opt.To);
                if(Running()||!File.ReadAllBytes(opt.Config).SequenceEqual(opt.From))
                    throw new InvalidOperationException("The display settings changed. Please try again.");
                File.Replace(temp,opt.Config,Path.Combine(backup,"daymark-before-"+id+".json"));
            }finally{if(File.Exists(temp))File.Delete(temp);}
            MessageBox.Show("Display 2 is ready. Reopen Wallpaper Engine to see your selection.",title);
        } catch(Exception e) {
            MessageBox.Show(e is InvalidOperationException?e.Message:"Could not switch the saved display. Open Wallpaper Engine to choose a wallpaper.", "Daymark Link",MessageBoxButtons.OK,MessageBoxIcon.Information);
        }
    }
}
