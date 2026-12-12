using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using AvalonDesktop;
class GeminiThemeProbe {
 static JavaScriptSerializer json=new JavaScriptSerializer();
 static void Check(bool value,string message){if(!value)throw new Exception(message);}
 static void Reject(Action action){try{action();}catch(ArgumentException){return;}throw new Exception("Tema inválido aceito");}
 class Handler:HttpMessageHandler{
  public HttpStatusCode Status=HttpStatusCode.OK;public string Theme;public int Calls;public string Body;
  protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct){Calls++;ct.ThrowIfCancellationRequested();Check(request.RequestUri.AbsoluteUri=="https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent","Destino inesperado");Check(request.Headers.Contains("x-goog-api-key"),"Header da chave ausente");Body=await request.Content.ReadAsStringAsync();Check(!Body.Contains("FAKE_GEMINI_KEY_PROBE_123456789"),"Chave exposta no pedido");return new HttpResponseMessage(Status){Content=new StringContent(json.Serialize(J.Map("candidates",new[]{J.Map("finishReason","STOP","content",J.Map("parts",new[]{J.Map("text",Theme)}))})),Encoding.UTF8,"application/json")};}
 }
 static async Task Run(string folder){
  Appearance.TestFolder=Path.Combine(folder,"isolated-theme-settings");
  var p=AppearanceTheme.Default(true);p.Name="Teste violeta";p.FontSize=11;p.Radius=22;p.NavigationWidth=230;
  string valid=json.Serialize(p.Data());Check(AppearanceTheme.Parse(valid).Radius==22,"Roundtrip falhou");
  var invalid=p.Data();invalid["command"]="anything";Reject(()=>AppearanceTheme.Parse(json.Serialize(invalid)));
  invalid=p.Data();invalid["text"]=invalid["background"];Reject(()=>AppearanceTheme.Parse(json.Serialize(invalid)));
  invalid=p.Data();invalid["fontFamily"]="file:///font";Reject(()=>AppearanceTheme.Parse(json.Serialize(invalid)));
  invalid=p.Data();invalid["radius"]=1000;Reject(()=>AppearanceTheme.Parse(json.Serialize(invalid)));
  invalid=p.Data();invalid["navigationWidth"]=0;Reject(()=>AppearanceTheme.Parse(json.Serialize(invalid)));
  var handler=new Handler{Theme=valid};using(var api=new GeminiThemeClient(handler)){
   var result=await api.Generate("FAKE_GEMINI_KEY_PROBE_123456789","gemini-3.8-flash","Tema violeta escuro",AppearanceTheme.Default(false),CancellationToken.None);
   Check(result.Name==p.Name&&handler.Calls==1,"Geração falhou");Check(handler.Body.Contains("responseJsonSchema")&&!handler.Body.Contains("sqlite"),"Corpo incompatível");
   foreach(var status in new[]{HttpStatusCode.Forbidden,(HttpStatusCode)429,HttpStatusCode.NotFound,HttpStatusCode.Redirect}){handler.Status=status;bool rejected=false;try{await api.Generate("FAKE_GEMINI_KEY_PROBE_123456789","gemini-3.8-flash","Tema",p,CancellationToken.None);}catch(InvalidOperationException){rejected=true;}Check(rejected,"Erro HTTP aceito");}
   Check(handler.Calls==5,"Solicitação repetida automaticamente");
   handler.Status=HttpStatusCode.OK;handler.Theme="{\"command\":\"bad\"}";bool failed=false;try{await api.Generate("FAKE_GEMINI_KEY_PROBE_123456789","gemini-3.8-flash","Tema",p,CancellationToken.None);}catch(ArgumentException){failed=true;}Check(failed,"Resposta perigosa aceita");
  }
  Appearance.Save(AppearanceTheme.Default(false));Appearance.Save(p);Appearance.Load();Check(Appearance.Current.Name==p.Name,"Persistência falhou");Check(!Appearance.Undo().Dark,"Desfazer falhou");
  Appearance.SaveKey("FAKE_GEMINI_KEY_PROBE_123456789");Check(Appearance.LoadKey()=="FAKE_GEMINI_KEY_PROBE_123456789","DPAPI falhou");Check(!Encoding.UTF8.GetString(File.ReadAllBytes(Path.Combine(Appearance.Folder,"gemini-key.protected"))).Contains("FAKE_GEMINI_KEY"),"Chave salva em texto");Appearance.ForgetKey();Check(Appearance.LoadKey()=="","Chave não removida");
 }
 static int Main(string[] args){try{Directory.CreateDirectory(args[0]);Run(args[0]).GetAwaiter().GetResult();File.WriteAllText(Path.Combine(args[0],"gemini-theme-test.txt"),"PASS: paleta, contraste, fontes, limites, API simulada, chave fora do corpo, resposta não executável, erros HTTP sem repetição, persistência, desfazer e DPAPI. Nenhuma chamada real ao Google e nenhum banco de usuário acessado.");return 0;}catch(Exception e){File.WriteAllText(Path.Combine(args[0],"gemini-theme-test.txt"),e.ToString());return 1;}}
}
