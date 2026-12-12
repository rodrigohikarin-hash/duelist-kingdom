using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using AvalonDesktop;

class Stub : HttpMessageHandler {
  public Func<HttpRequestMessage, Task<HttpResponseMessage>> Handle;
  protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token) { return Handle(request); }
}
class OnlineAccountProbe {
  static int checks;
  static readonly JavaScriptSerializer json = new JavaScriptSerializer();
  static void Check(bool condition, string message) { if (!condition) throw new Exception(message); checks++; }
  static HttpResponseMessage Reply(object data, int status = 200, bool envelope = true) {
    return new HttpResponseMessage((HttpStatusCode)status) { Content = new StringContent(json.Serialize(envelope ? J.Map("data", data) : data), Encoding.UTF8, "application/json") };
  }
  static Dictionary<string, object> User() { return J.Map("id", "test-user", "name", "Conta de teste", "email", "qa@example.test", "role", "ORGANIZER", "storeId", "test-store", "storeName", "Loja de teste"); }
  static Dictionary<string, object> Auth() { return J.Map("accessToken", "jwt-local-test", "user", User()); }
  static async Task Tests(string root) {
    string file = Path.Combine(root, "test-session.protected");
    int mode = 0, requests = 0;
    var stub = new Stub();
    stub.Handle = async request => {
      requests++;
      Check(request.RequestUri.Host == "duelist-kingdom-back.onrender.com", "Destino precisa ser fixo.");
      if (request.RequestUri.AbsolutePath == "/auth/login") {
        Check(request.Headers.Authorization == null, "Login não deve enviar JWT anterior.");
        var body = json.DeserializeObject(await request.Content.ReadAsStringAsync()) as Dictionary<string, object>;
        Check(J.Text(body, "email") == "qa@example.test", "E-mail precisa ser normalizado.");
        if (mode == 1) return Reply(J.Map("message", "E-mail ou senha inválidos", "code", "INVALID_CREDENTIALS"), 401, false);
        return Reply(Auth());
      }
      if (request.RequestUri.AbsolutePath == "/me") {
        Check(request.Headers.Authorization != null && request.Headers.Authorization.ToString() == "Bearer jwt-local-test", "Perfil precisa receber Bearer token.");
        if (mode == 2) return Reply(J.Map("message", "Sem permissão", "code", "UNAUTHORIZED"), 403, false);
        if (mode == 3) return Reply(J.Map("message", "Expirado", "code", "TOKEN_INVALID"), 401, false);
        return Reply(J.Map("id", "test-user", "name", "Conta de teste", "email", "qa@example.test", "role", "ORGANIZER", "store", J.Map("id", "test-store", "name", "Loja de teste"), "player", null));
      }
      if (request.RequestUri.AbsolutePath == "/auth/organizer-invites/validate") {
        Check(request.Headers.Authorization == null, "Validação de convite é pública.");
        return Reply(J.Map("valid", true, "expiresAt", DateTimeOffset.UtcNow.AddDays(1).ToString("o")));
      }
      if (request.RequestUri.AbsolutePath == "/auth/register/organizer") {
        var body = json.DeserializeObject(await request.Content.ReadAsStringAsync()) as Dictionary<string, object>;
        Check(J.Text(body, "inviteToken") == "local-invite" && J.Text(body, "passwordConfirmation") == "TesteLocal!234", "Cadastro precisa preservar os campos.");
        return Reply(Auth(), 201);
      }
      return Reply(J.Map("status", "ok"));
    };
    using (var client = new RemoteApiClient(file, stub)) {
      Check(!await client.Restore(), "Sem sessão deve permanecer desconectado.");
      await client.Login(" QA@EXAMPLE.TEST ", "TesteLocal!234");
      Check(client.HasSession && client.SessionSaved && File.Exists(file), "Login precisa salvar sessão protegida.");
      Check(!Encoding.UTF8.GetString(File.ReadAllBytes(file)).Contains("jwt-local-test"), "JWT não pode ficar em texto puro.");
      Check(!Encoding.UTF8.GetString(File.ReadAllBytes(file)).Contains("TesteLocal!234"), "Senha não pode ser persistida.");
      mode = 1;
      try { await client.Login("qa@example.test", "incorreta"); throw new Exception("Login inválido deveria falhar."); }
      catch (RemoteApiException error) { Check(error.Status == 401 && error.Code == "INVALID_CREDENTIALS" && client.HasSession, "Login público recusado não deve apagar sessão válida."); }
      mode = 0; await client.Restore(); Check(J.Text(client.User, "storeName") == "Loja de teste", "Perfil deve mapear loja corretamente.");
      mode = 2;
      try { await client.Restore(); throw new Exception("403 deveria falhar."); }
      catch (RemoteApiException error) { Check(error.Status == 403 && client.HasSession && File.Exists(file), "403 não deve apagar sessão."); }
      mode = 3;
      try { await client.Restore(); throw new Exception("401 deveria falhar."); }
      catch (RemoteApiException error) { Check(error.Code == "TOKEN_INVALID" && !client.HasSession && !File.Exists(file), "401 autenticado deve remover sessão inválida."); }
      mode = 0; Check(J.Bool(await client.ValidateInvite(" local-invite "), "valid"), "Validação de convite.");
      await client.Register(J.Map("inviteToken", "local-invite", "name", "Conta de teste", "storeName", "Loja de teste", "email", "qa@example.test", "password", "TesteLocal!234", "passwordConfirmation", "TesteLocal!234"));
      Check(client.HasSession, "Cadastro deve emitir sessão.");
      client.Logout(); Check(!client.HasSession && !File.Exists(file), "Logout deve remover arquivo protegido.");
      client.RememberSession = false; await client.Login("qa@example.test", "TesteLocal!234");
      Check(client.HasSession && !client.SessionSaved && !File.Exists(file), "Sessão em memória não deve criar arquivo.");
    }
    using (var client = new RemoteApiClient(file, new Stub { Handle = request => Task.FromResult(Reply(J.Map("message", "Muitas tentativas", "code", "RATE_LIMITED"), 429, false)) })) {
      try { await client.Health(); throw new Exception("429 deveria falhar."); }
      catch (RemoteApiException error) { Check(error.Status == 429 && error.RetrySeconds == 60, "429 deve informar espera sem repetição."); }
    }
    using (var client = new RemoteApiClient(file, new Stub { Handle = request => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Redirect) { Headers = { Location = new Uri("https://other.example/") } }) })) {
      try { await client.Health(); throw new Exception("Redirecionamento deveria falhar."); }
      catch (RemoteApiException error) { Check(error.Code == "EXTERNAL_ERROR", "Redirecionamento recusado."); }
    }
    using (var client = new RemoteApiClient(file, new Stub { Handle = request => { throw new TaskCanceledException(); } })) {
      try { await client.Health(); throw new Exception("Timeout deveria falhar."); }
      catch (RemoteApiException error) { Check(error.Code == "TIMEOUT", "Timeout deve ter mensagem própria."); }
    }
    Check(requests >= 8, "Fluxo precisa percorrer o transporte HTTP.");
  }
  [STAThread]
  static void Main(string[] args) {
    string root = args[0]; Directory.CreateDirectory(root);
    try {
      Tests(root).GetAwaiter().GetResult();
      Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      using (var form = new OnlineAccountForm(new RemoteApiClient(Path.Combine(root, "ui-session.protected"), new Stub { Handle = request => Task.FromResult(Reply(J.Map("status", "ok"))) }), false)) {
        form.StartPosition = FormStartPosition.Manual; form.Location = new Point(-20000, -20000); form.ShowInTaskbar = false;
        form.Show(); var tabs = form.Controls.OfType<TabControl>().Single();
        for (int i = 0; i < tabs.TabPages.Count; i++) {
          tabs.SelectedIndex = i; form.PerformLayout(); Application.DoEvents();
          using (var image = new Bitmap(form.Width, form.Height)) { form.DrawToBitmap(image, new Rectangle(Point.Empty, form.Size)); image.Save(Path.Combine(root, "account-tab-" + i + ".png")); }
        }
        form.Close();
      }
      File.WriteAllText(Path.Combine(root, "online-account-test.txt"), "PASS: " + checks + " verificações de HTTP, cadastro, sessão DPAPI, restauração, logout, erros e renderização das três abas.");
      Console.WriteLine(File.ReadAllText(Path.Combine(root, "online-account-test.txt")));
    } catch (Exception error) { File.WriteAllText(Path.Combine(root, "online-account-test.txt"), error.ToString()); Console.Error.WriteLine(error); Environment.ExitCode = 1; }
  }
}
