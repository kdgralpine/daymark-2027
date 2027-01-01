using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

internal record Identity(string Site, string Service, string Device);
internal record Reply(int Status, string Json, string State);
internal sealed class Cloud : IDisposable
{
    internal static string Site { get; private set; } = "";
    internal static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Daymark", "Source", "Desktop");
    internal static readonly string Project = Path.Combine(Home, "Wallpaper");
    internal static readonly string Profile = Path.Combine(Home, "identity.dpapi");
    internal static readonly string Diagnostic = Path.Combine(Home, "status.json");
    internal static readonly string FeedStatus = Path.Combine(Home, "calendars.json");
    internal static readonly string Session = Path.Combine(Project, "session.js");
    private readonly HttpClient http;
    public readonly string Fingerprint;
    public Cloud()
    {
        var data = ProtectedData.Unprotect(File.ReadAllBytes(Profile),null,DataProtectionScope.CurrentUser);
        try {
            var identity = JsonSerializer.Deserialize<Identity>(data) ?? throw new InvalidDataException();
            if (!Uri.TryCreate(identity.Site, UriKind.Absolute, out var origin) ||
                identity.Site != origin.GetLeftPart(UriPartial.Authority) ||
                origin.UserInfo.Length != 0 ||
                !System.Text.RegularExpressions.Regex.IsMatch(identity.Device, @"\A[0-9a-f]{64}\z"))
                throw new InvalidDataException("Invalid Daymark profile.");
            var local = origin.Scheme == Uri.UriSchemeHttp && origin.Host == "127.0.0.1" &&
                        origin.Port >= 1024 && identity.Service == "";
            var hosted = origin.Scheme == Uri.UriSchemeHttps && origin.IsDefaultPort &&
                         origin.Host.EndsWith(".chatgpt.site", StringComparison.OrdinalIgnoreCase) &&
                         !string.IsNullOrWhiteSpace(identity.Service);
            if (!local && !hosted) throw new InvalidDataException("Unexpected Daymark destination.");
            Site = identity.Site;
            Fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(identity.Device)))[..8];
            http = new HttpClient(new HttpClientHandler { AllowAutoRedirect=false, UseCookies=false,
                AutomaticDecompression=DecompressionMethods.All, CheckCertificateRevocationList=true })
                  {Timeout=TimeSpan.FromSeconds(25)};
            if (hosted) http.DefaultRequestHeaders.Add("OAI-Sites-Authorization","Bearer "+identity.Service);
            http.DefaultRequestHeaders.Add("X-Daymark-Link",identity.Device);
            http.DefaultRequestHeaders.UserAgent.ParseAdd("DaymarkLink/1.0");
            http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        } finally { CryptographicOperations.ZeroMemory(data); }
    }
    internal static bool OpenPlanner(string target="",DateOnly? date=null) {
        if (target != "" && target != "?add=task" && target != "?setup=desktop") return false;
        if (target=="?add=task" && date!=null)
            target += "&date="+date.Value.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        try {
            Process.Start(new ProcessStartInfo(Site+"/"+target){UseShellExecute=true});
            return true;
        } catch {return false;}
    }
    internal static void Atomic(string file,string data) {
        var temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
           File.WriteAllText(temp,data,new UTF8Encoding(false));
           File.Move(temp,file,true);
        } finally {if(File.Exists(temp))File.Delete(temp);}
    }
    internal static Reply Fail(int status,string state) => new(status,JsonSerializer.Serialize(new {state}),state);
    internal async Task<Reply> Send(string body, CancellationToken cancel=default, int timeout=11)
    {
        try {
            using var post = new StringContent(body,Encoding.UTF8,"application/json");
            using var budget=CancellationTokenSource.CreateLinkedTokenSource(cancel);
            budget.CancelAfter(TimeSpan.FromSeconds(timeout));
            using var res=await http.PostAsync(Site+"/api/desktop",post,budget.Token).ConfigureAwait(false);
            var type=res.Content.Headers.ContentType?.MediaType;
            if(type!="application/json")return Fail(503,"access");
            if (!res.IsSuccessStatusCode) return (int)res.StatusCode switch {
                401 or 403 => Fail(403,"unlinked"),
                409 => Fail(409,"changed"),
                400 => Fail(400,"invalid"),
                _ => Fail(503,"unavailable")
            };
            var content=await res.Content.ReadAsStringAsync(cancel).ConfigureAwait(false);
            using var doc=JsonDocument.Parse(content);
            var state=doc.RootElement.GetProperty("state").GetString();
            if(state is not ("linked" or "pending" or "saved" or "refreshed"))return Fail(503,"invalid");
            return new Reply(200,content,state);
        }
        catch(OperationCanceledException){return Fail(503,"offline");}
        catch(HttpRequestException){return Fail(503,"offline");}
        catch(Exception){return Fail(503,"unavailable");}
    }
    internal Task<Reply> Pair()=>Send("{\"action\":\"enroll\"}");
    public void Dispose()=>http.Dispose();
}
