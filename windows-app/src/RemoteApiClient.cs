using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace AvalonDesktop {
  public sealed class RemoteApiException : Exception {
    public readonly int Status;
    public readonly string Code;
    public readonly int RetrySeconds;
    public RemoteApiException(string message, int status, string code, int retrySeconds = 0) : base(message) {
      Status = status; Code = code; RetrySeconds = retrySeconds;
    }
  }

  // Sessão online independente do SQLite e da chave de sincronização do Avalon Cloud.
  public sealed class RemoteApiClient : IDisposable {
    public const string Origin = "https://duelist-kingdom-back.onrender.com";
    public const string Website = "https://duel-arena-tcg-hikari.rodrigohikarin.chatgpt.site";
    readonly HttpClient http;
    readonly string sessionFile;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 4000000 };
    static readonly byte[] entropy = Encoding.UTF8.GetBytes("Avalon.DuelistKingdom.Session.v1");
    string token;
    Dictionary<string, object> user;
    public bool RememberSession = true;
    public bool SessionSaved { get; private set; }
    public bool HasSession { get { return !String.IsNullOrEmpty(token) && user != null; } }
    public bool HasSavedSession { get { return File.Exists(sessionFile); } }
    public Dictionary<string, object> User { get { return user == null ? J.Map() : new Dictionary<string, object>(user); } }

    public RemoteApiClient(string file) : this(file, new HttpClientHandler { AllowAutoRedirect = false }) { }
    public RemoteApiClient(string file, HttpMessageHandler handler) {
      sessionFile = file;
      ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
      http = new HttpClient(handler) { BaseAddress = new Uri(Origin), Timeout = TimeSpan.FromSeconds(75), MaxResponseContentBufferSize = 4000000 };
    }

    async Task<Dictionary<string, object>> Request(string path, HttpMethod method, Dictionary<string, object> body, bool authenticated) {
      if (!path.StartsWith("/", StringComparison.Ordinal) || path.Contains("//") || path.Contains("..") || path.Contains("\\") || path.Contains("%")) throw new ArgumentException("Rota inválida.");
      string sentToken = authenticated ? token : null;
      using (var request = new HttpRequestMessage(method, new Uri(new Uri(Origin), path))) {
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.CacheControl = new CacheControlHeaderValue { NoStore = true };
        if (!String.IsNullOrEmpty(sentToken)) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", sentToken);
        if (body != null) request.Content = new StringContent(json.Serialize(body), Encoding.UTF8, "application/json");
        HttpResponseMessage response;
        try { response = await http.SendAsync(request, HttpCompletionOption.ResponseContentRead); }
        catch (TaskCanceledException) {
          throw new RemoteApiException("O servidor demorou a responder. Se estava criando a conta, tente entrar com o e-mail e a senha antes de repetir o cadastro.", 0, "TIMEOUT");
        }
        catch (HttpRequestException) { throw new RemoteApiException("Não foi possível conectar ao servidor. Confira sua conexão com a internet.", 0, "EXTERNAL_ERROR"); }
        using (response) {
          int status = (int)response.StatusCode;
          if (status >= 300 && status < 400) throw new RemoteApiException("O servidor tentou redirecionar a conexão. A solicitação foi interrompida.", status, "EXTERNAL_ERROR");
          string text;
          try {
            using (var stream = await response.Content.ReadAsStreamAsync()) using (var buffer = new MemoryStream()) {
              var chunk = new byte[8192]; int read;
              while ((read = await stream.ReadAsync(chunk, 0, chunk.Length)) > 0) {
                if (buffer.Length + read > 4000000) throw new RemoteApiException("A resposta do servidor excedeu o limite.", status, "EXTERNAL_ERROR");
                buffer.Write(chunk, 0, read);
              }
              text = Encoding.UTF8.GetString(buffer.ToArray());
            }
          } catch (IOException) { throw new RemoteApiException("A conexão foi interrompida. Consulte sua conta antes de repetir uma operação.", status, "EXTERNAL_ERROR"); }
          Dictionary<string, object> result;
          try { result = json.DeserializeObject(text) as Dictionary<string, object>; }
          catch (ArgumentException) { throw new RemoteApiException("O servidor retornou uma resposta inválida.", status, "EXTERNAL_ERROR"); }
          if (result == null) throw new RemoteApiException("O servidor retornou uma resposta incompatível.", status, "EXTERNAL_ERROR");
          if (!response.IsSuccessStatusCode) {
            if (status == 401 && !String.IsNullOrEmpty(sentToken) && token == sentToken) Logout();
            int retry = 0;
            if (status == 429) {
              retry = 60;
              if (response.Headers.RetryAfter != null) {
                if (response.Headers.RetryAfter.Delta.HasValue) retry = (int)Math.Ceiling(response.Headers.RetryAfter.Delta.Value.TotalSeconds);
                else if (response.Headers.RetryAfter.Date.HasValue) retry = (int)Math.Ceiling((response.Headers.RetryAfter.Date.Value - DateTimeOffset.UtcNow).TotalSeconds);
              }
              retry = Math.Max(1, Math.Min(300, retry));
            }
            string message = J.Text(result, "message"), code = J.Text(result, "code");
            throw new RemoteApiException(String.IsNullOrEmpty(message) ? "A solicitação foi recusada pelo servidor." : message, status, String.IsNullOrEmpty(code) ? "EXTERNAL_ERROR" : code, retry);
          }
          if (!result.ContainsKey("data") || !(result["data"] is Dictionary<string, object>)) throw new RemoteApiException("Contrato de resposta incompatível.", status, "EXTERNAL_ERROR");
          return J.Obj(result, "data");
        }
      }
    }

    void AcceptSession(Dictionary<string, object> data) {
      var account = J.Obj(data, "user");
      string accessToken = J.Text(data, "accessToken"), role = J.Text(account, "role");
      if (String.IsNullOrEmpty(accessToken) || String.IsNullOrEmpty(J.Text(account, "id")) || (role != "ORGANIZER" && role != "PLAYER")) throw new RemoteApiException("O servidor retornou uma sessão inválida.", 0, "EXTERNAL_ERROR");
      token = accessToken; user = account; SessionSaved = false;
      if (RememberSession) {
        try {
          Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(sessionFile)));
          byte[] bytes = ProtectedData.Protect(Encoding.UTF8.GetBytes(json.Serialize(J.Map("accessToken", token))), entropy, DataProtectionScope.CurrentUser);
          string temporary = sessionFile + ".tmp-" + Guid.NewGuid().ToString("N");
          try {
            File.WriteAllBytes(temporary, bytes);
            if (File.Exists(sessionFile)) File.Replace(temporary, sessionFile, null); else File.Move(temporary, sessionFile);
            SessionSaved = true;
          } finally { if (File.Exists(temporary)) File.Delete(temporary); }
        } catch (IOException) { } catch (UnauthorizedAccessException) { } catch (CryptographicException) { }
      } else { if (File.Exists(sessionFile)) File.Delete(sessionFile); }
    }

    public async Task Login(string email, string password) {
      var data = await Request("/auth/login", HttpMethod.Post, J.Map("email", email.Trim().ToLowerInvariant(), "password", password), false);
      AcceptSession(data);
    }
    public Task<Dictionary<string, object>> ValidateInvite(string invite) {
      return Request("/auth/organizer-invites/validate", HttpMethod.Post, J.Map("token", invite.Trim()), false);
    }
    public async Task Register(Dictionary<string, object> body) {
      AcceptSession(await Request("/auth/register/organizer", HttpMethod.Post, body, false));
    }
    public Task<Dictionary<string, object>> Health() { return Request("/health", HttpMethod.Get, null, false); }
    public async Task<bool> Restore() {
      if (String.IsNullOrEmpty(token)) {
        if (!File.Exists(sessionFile)) return false;
        try {
          byte[] bytes = ProtectedData.Unprotect(File.ReadAllBytes(sessionFile), entropy, DataProtectionScope.CurrentUser);
          token = J.Text(json.DeserializeObject(Encoding.UTF8.GetString(bytes)) as Dictionary<string, object> ?? J.Map(), "accessToken");
        } catch (IOException) { return false; } catch (UnauthorizedAccessException) { return false; } catch (CryptographicException) { return false; } catch (ArgumentException) { return false; }
        if (String.IsNullOrEmpty(token)) return false;
      }
      var me = await Request("/me", HttpMethod.Get, null, true);
      var store = J.Obj(me, "store"); var player = J.Obj(me, "player");
      if (String.IsNullOrEmpty(J.Text(me, "id")) || (J.Text(me, "role") != "ORGANIZER" && J.Text(me, "role") != "PLAYER")) throw new RemoteApiException("O servidor retornou um perfil incompatível.", 0, "EXTERNAL_ERROR");
      user = J.Map("id", J.Text(me, "id"), "name", J.Text(me, "name"), "email", J.Text(me, "email"), "role", J.Text(me, "role"), "storeId", J.Text(store, "id"), "storeName", J.Text(store, "name"), "playerId", J.Text(player, "id"));
      SessionSaved = File.Exists(sessionFile);
      return true;
    }
    public void Logout() {
      try { if (File.Exists(sessionFile)) File.Delete(sessionFile); }
      catch (IOException) { throw new IOException("Não foi possível remover a sessão salva. Feche outros acessos ao arquivo e tente novamente."); }
      catch (UnauthorizedAccessException) { throw new IOException("Não foi possível remover a sessão salva. Verifique a permissão de acesso e tente novamente."); }
      token = null; user = null; SessionSaved = false;
    }
    public void Dispose() { http.Dispose(); }
  }
}
