using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AvalonDesktop {
  // A área online usa a sessão do próprio site. Nenhum saldo é importado para o SQLite local.
  public sealed class ConnectedPlayerForm : Form {
    public const string Website = "https://duel-arena-tcg-hikari.rodrigohikarin.chatgpt.site";
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    readonly Label status = new Label { Dock = DockStyle.Bottom, Height = 55, Padding = new Padding(14, 8, 14, 5), AutoEllipsis = true };
    readonly Timer refresh = new Timer { Interval = 60000 };
    readonly string profile;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    bool starting, refreshing;
    public bool Initialized { get; private set; }
    public bool NavigationVerified { get; private set; }
    public string NavigationResult { get; private set; }
    public string CurrentAddress { get { return view.Source == null ? "" : view.Source.ToString(); } }
    public ConnectedPlayerForm(string userDataFolder) {
      profile = userDataFolder;
      Text = "Avalon 2.24 — Área do jogador conectada ao site";
      Width = 1320; Height = 920; MinimumSize = new Size(900, 680);
      StartPosition = FormStartPosition.CenterParent; Font = new Font("Segoe UI", 10);
      BackColor = Color.FromArgb(233, 240, 242); ForeColor = Color.FromArgb(20, 43, 53);
      var header = new Label { Text = "ÁREA DO JOGADOR · LOJAS PARCEIRAS\nEntre com a mesma conta usada no site. Créditos, rankings e calendário são consultados online.", Dock = DockStyle.Top, Height = 70, Padding = new Padding(14, 8, 14, 5) };
      var actions = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 55, Padding = new Padding(10, 5, 10, 5), AutoScroll = true, WrapContents = false };
      Add(actions, "Créditos e rankings", () => Navigate("/jogador#partnerArea"));
      Add(actions, "Calendário das lojas", () => Navigate("/jogador#partnerCalendar"));
      Add(actions, "Atualizar agora", async () => await UpdateOnline());
      Add(actions, "Abrir no navegador", () => OpenBrowser(Website + "/jogador#partnerArea"));
      Add(actions, "Sair da conta do site", () => Navigate("/signout-with-chatgpt?return_to=%2Fjogador"));
      Controls.Add(view); Controls.Add(actions); Controls.Add(header); Controls.Add(status);
      status.Text = "Conectando ao site Avalon…";
      Shown += async (s, e) => await InitializeOnline();
      refresh.Tick += async (s, e) => { if (Visible && WindowState != FormWindowState.Minimized) await UpdateOnline(); };
      FormClosed += (s, e) => { refresh.Stop(); refresh.Dispose(); view.Dispose(); };
    }
    void Add(FlowLayoutPanel panel, string label, Action action) {
      var button = new Button { Text = label, AutoSize = true, Height = 38, MinimumSize = new Size(100, 38), FlatStyle = FlatStyle.Flat, Margin = new Padding(3), BackColor = Color.White };
      button.Click += (s,e) => { try { action(); } catch(Exception error) { status.Text = error.Message; } }; panel.Controls.Add(button);
    }
    static bool IsSite(Uri uri) { return uri != null && uri.Scheme == "https" && uri.GetLeftPart(UriPartial.Authority) == Website; }
    static bool Authentication(Uri uri) {
      if (uri == null || uri.Scheme != "https" || !String.IsNullOrEmpty(uri.UserInfo)) return false;
      string host = uri.Host.ToLowerInvariant();
      return host == "auth.openai.com" || host == "auth0.openai.com" || host == "chatgpt.com" || host == "accounts.google.com" || host == "login.live.com" || host == "login.microsoftonline.com" || host == "appleid.apple.com";
    }
    static void OpenBrowser(string address) {
      Uri uri; if (!Uri.TryCreate(address, UriKind.Absolute, out uri) || uri.Scheme != "https" || !String.IsNullOrEmpty(uri.UserInfo)) return;
      Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
    }
    void Navigate(string path) { if (Initialized) view.CoreWebView2.Navigate(Website + path); }
    public async Task InitializeOnline() {
      if (starting || Initialized) return; starting = true;
      try {
        Directory.CreateDirectory(profile);
        var environment = await CoreWebView2Environment.CreateAsync(null, profile);
        if (IsDisposed) return;
        await view.EnsureCoreWebView2Async(environment);
        if (IsDisposed) return;
        view.CoreWebView2.Settings.AreDevToolsEnabled = false;
        view.CoreWebView2.Settings.IsStatusBarEnabled = true;
        view.CoreWebView2.Settings.IsPasswordAutosaveEnabled = false;
        view.CoreWebView2.Settings.IsGeneralAutofillEnabled = false;
        view.CoreWebView2.PermissionRequested += (s,e) => { e.State = CoreWebView2PermissionState.Deny; };
        view.CoreWebView2.NavigationStarting += (s,e) => {
          Uri uri; if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out uri)) { e.Cancel = true; return; }
          if (IsSite(uri) || Authentication(uri)) return;
          e.Cancel = true; OpenBrowser(e.Uri);
        };
        view.CoreWebView2.NewWindowRequested += (s,e) => {
          e.Handled = true; Uri uri;
          if (Uri.TryCreate(e.Uri, UriKind.Absolute, out uri) && (IsSite(uri) || Authentication(uri))) view.CoreWebView2.Navigate(e.Uri);
          else OpenBrowser(e.Uri);
        };
        view.CoreWebView2.NavigationCompleted += (s,e) => {
          if (IsDisposed) return;
          NavigationResult = "HTTP " + e.HttpStatusCode + ", " + e.WebErrorStatus;
          if (IsSite(view.Source) && (e.HttpStatusCode == 401 || e.HttpStatusCode == 403)) {
            NavigationVerified = true;
            status.Text = "Entre com a conta do site Avalon. Se o acesso for recusado, confira a permissão da sua conta no site.";
            return;
          }
          if (!e.IsSuccess) { status.Text = "Sem conexão com o site. Confira a internet e use Atualizar agora. Os saldos locais não foram alterados."; return; }
          NavigationVerified = true;
          status.Text = IsSite(view.Source) ? "Conectado ao Avalon. Entre na sua conta para consultar créditos e rankings. Atualização automática a cada minuto." : "Conclua o login para acessar sua área do jogador.";
        };
        view.CoreWebView2.WebMessageReceived += (s,e) => {
          Uri source; if (!Uri.TryCreate(e.Source, UriKind.Absolute, out source) || !IsSite(source) || (source.AbsolutePath != "/jogador" && source.AbsolutePath != "/jogador.html")) return;
          try {
            var message = json.DeserializeObject(e.WebMessageAsJson) as System.Collections.Generic.Dictionary<string,object>;
            if (message == null || J.Text(message,"type") != "avalon-player-status") return;
            string credits = J.Text(message,"credits"), agenda = J.Text(message,"agenda");
            bool ok = credits.StartsWith("Dados atualizados") && agenda.Contains("encontrado");
            status.Text = (ok ? "Sincronizado com o site às " + DateTime.Now.ToString("HH:mm:ss") + ". " : "") + credits + " · Agenda: " + agenda;
          } catch (ArgumentException) { }
        };
        await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(@"
          if(location.origin === '" + Website + @"' && ['/jogador','/jogador.html'].includes(location.pathname)) {
            addEventListener('DOMContentLoaded',()=>{
              const credits=document.getElementById('hubStatus'), agenda=document.getElementById('hubAgendaStatus');
              if(!credits || !agenda) return;
              const report=()=>chrome.webview.postMessage({type:'avalon-player-status',credits:credits.textContent,agenda:agenda.textContent});
              new MutationObserver(report).observe(credits,{childList:true,subtree:true,characterData:true});
              new MutationObserver(report).observe(agenda,{childList:true,subtree:true,characterData:true}); report();
            });
          }");
        Initialized = true; Navigate("/jogador#partnerArea"); refresh.Start();
      } catch (Exception error) {
        if (!IsDisposed) status.Text = "Não foi possível abrir a área conectada. Verifique a conexão e o Microsoft Edge WebView2 Runtime. Você pode usar Abrir no navegador. " + error.Message;
      } finally { starting = false; }
    }
    async Task UpdateOnline() {
      if (IsDisposed || refreshing) return;
      if (!Initialized) { await InitializeOnline(); return; }
      if (!IsSite(view.Source)) { status.Text = "Conclua o login antes de atualizar os dados."; return; }
      refreshing = true;
      try {
        string result = await view.CoreWebView2.ExecuteScriptAsync(@"(()=>{
          const refresh=document.getElementById('hubRefresh'), form=document.getElementById('hubAgendaForm');
          if(!refresh || !form) return false;
          refresh.click(); if(form.checkValidity()) form.requestSubmit(); return true;
        })()");
        if (result != "true") view.Reload();
      } catch(Exception) { if (!IsDisposed) status.Text = "A consulta online não foi concluída. Tente Atualizar agora."; }
      finally { refreshing = false; }
    }
  }
}
