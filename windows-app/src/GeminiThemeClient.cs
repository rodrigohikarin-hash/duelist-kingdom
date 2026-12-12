using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
namespace AvalonDesktop {
  public sealed class GeminiThemeClient : IDisposable {
    readonly HttpClient http;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=1048576};
    public GeminiThemeClient():this(new HttpClientHandler{AllowAutoRedirect=false}){}
    public GeminiThemeClient(HttpMessageHandler handler){http=new HttpClient(handler);http.Timeout=TimeSpan.FromSeconds(70);}
    public async Task<AppearanceTheme> Generate(string key,string model,string prompt,AppearanceTheme current,CancellationToken cancellation){
      if(String.IsNullOrWhiteSpace(key)||key.Length<20||key.Length>256||!Regex.IsMatch(key,"^[A-Za-z0-9_-]+$"))throw new ArgumentException("Informe uma chave válida da API Gemini.");
      if(!Regex.IsMatch(model??"","^gemini-[a-z0-9.-]{1,70}$"))throw new ArgumentException("Informe o identificador do modelo Gemini.");
      if(String.IsNullOrWhiteSpace(prompt)||prompt.Length>3000)throw new ArgumentException("Descreva a aparência em até 3.000 caracteres.");
      var properties=new Dictionary<string,object>();
      foreach(string name in AppearanceTheme.Keys)properties[name]=J.Map("type",name=="dark"?"boolean":new[]{"fontSize","radius","navigationWidth"}.ContainsValue(name)?"integer":"string");
      var schema=J.Map("type","object","properties",properties,"required",AppearanceTheme.Keys);
      var body=J.Map("systemInstruction",J.Map("parts",new[]{J.Map("text","Você personaliza exclusivamente o tema visual do aplicativo nativo Avalon. Retorne JSON sem código, comandos, caminhos, imagens, URLs ou novas propriedades. Cores #RRGGBB. Contraste de text com background/surface/sidebar e accentText com accent >=4.5; muted com background/surface >=3. Fonte: Segoe UI, Arial, Tahoma ou Verdana. fontSize inteiro9..12, radius2..24, navigationWidth180..260. name curto até80caracteres. dark booleano. Aplique somente opções suportadas; se pedido envolve layout, aproxime usando raio, fonte e largura da navegação. Não altere jogos, funções ou dados." )}),"contents",new[]{J.Map("role","user","parts",new[]{J.Map("text","Tema atual: "+json.Serialize(current.Data())+"\nPedido visual: "+prompt)})},"generationConfig",J.Map("responseMimeType","application/json","responseJsonSchema",schema,"maxOutputTokens",4096));
      using(var request=new HttpRequestMessage(HttpMethod.Post,"https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent")){
        request.Headers.Add("x-goog-api-key",key);request.Content=new StringContent(json.Serialize(body),Encoding.UTF8,"application/json");
        using(var response=await http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,cancellation)){
          if(!response.IsSuccessStatusCode){int code=(int)response.StatusCode;if(code==401||code==403)throw new InvalidOperationException("Chave sem acesso ao Gemini. Confira a chave e as permissões no Google AI Studio.");if(code==429)throw new InvalidOperationException("Limite da API atingido. Confira a cota e aguarde antes de tentar novamente.");if(code==404)throw new InvalidOperationException("Modelo não disponível para esta chave. Confira o campo Modelo.");throw new InvalidOperationException("O Gemini não concluiu a solicitação (HTTP "+code+"). Seu tema atual foi preservado.");}
          using(var stream=await response.Content.ReadAsStreamAsync())using(var memory=new MemoryStream()){
            var buffer=new byte[8192];int count;while((count=await stream.ReadAsync(buffer,0,buffer.Length,cancellation))>0){if(memory.Length+count>1048576)throw new InvalidOperationException("Resposta do Gemini grande demais.");memory.Write(buffer,0,count);}
            var data=json.DeserializeObject(Encoding.UTF8.GetString(memory.ToArray())) as Dictionary<string,object>;
            if(data==null)throw new InvalidOperationException("Resposta do Gemini inválida.");
            var candidates=J.Rows(data,"candidates");if(candidates.Count==0||J.Text(candidates[0],"finishReason")!="STOP")throw new InvalidOperationException("O Gemini não retornou um tema completo. Reformule o pedido.");
            var text=new StringBuilder();foreach(var part in J.Rows(J.Obj(candidates[0],"content"),"parts"))if(!J.Bool(part,"thought"))text.Append(J.Text(part,"text"));
            return AppearanceTheme.Parse(text.ToString());
          }
        }
      }
    }
    public void Dispose(){http.Dispose();}
  }
  static class ThemeArrayExtensions{public static bool ContainsValue(this string[] values,string value){return Array.IndexOf(values,value)>=0;}}
}
