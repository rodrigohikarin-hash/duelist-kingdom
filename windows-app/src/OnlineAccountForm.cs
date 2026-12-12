using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace AvalonDesktop {
  public sealed class OnlineAccountForm : Form {
    readonly RemoteApiClient client;
    readonly bool autoRestore;
    readonly TabControl tabs = new TabControl();
    readonly TextBox email = Input(), password = Password(), invite = Input(), name = Input(), store = Input(), newEmail = Input(), newPassword = Password(), confirmation = Password();
    readonly Button login = ActionButton("Entrar"), validate = ActionButton("Validar convite"), register = ActionButton("Criar conta e entrar"), logout = ActionButton("Sair da conta online"), health = ActionButton("Verificar conexão");
    readonly CheckBox remember = new CheckBox { Text = "Manter a conta conectada neste usuário Windows", AutoSize = true, Checked = true };
    readonly CheckBox rememberSignup = new CheckBox { Text = "Manter a conta conectada neste usuário Windows", AutoSize = true, Checked = true };
    readonly Label feedback = new Label { Dock = DockStyle.Bottom, Height = 68, Padding = new Padding(18, 8, 18, 8), AutoEllipsis = true };
    readonly Label account = new Label { AutoSize = true, MaximumSize = new Size(570, 0) };
    readonly Timer timer = new Timer { Interval = 1000 };
    readonly TabPage accountPage = new TabPage("Minha conta");
    bool busy;
    string validatedInvite;
    DateTimeOffset inviteExpiry, blockedUntil;

    public OnlineAccountForm(string sessionFile) : this(new RemoteApiClient(sessionFile), true) { }
    public OnlineAccountForm(RemoteApiClient api, bool restore) {
      client = api; autoRestore = restore;
      Text = "Avalon 2.24 — Conta online"; ClientSize = new Size(680, 780); MinimumSize = new Size(620, 650);
      StartPosition = FormStartPosition.CenterParent; Font = new Font("Segoe UI", 10); BackColor = Color.FromArgb(233, 240, 242); ForeColor = Color.FromArgb(20, 43, 53);
      var heading = new Label { Text = "Conta Duelist Kingdom\nCadastro e login no servidor online", Dock = DockStyle.Top, Height = 82, Padding = new Padding(18, 12, 18, 8), Font = new Font("Segoe UI", 15, FontStyle.Bold) };
      var note = new Label { Text = "A conta online é independente da loja e do banco deste computador. Entrar ou sair não altera seus torneios, produtos ou créditos locais.", Dock = DockStyle.Top, Height = 65, Padding = new Padding(18, 5, 18, 5) };
      tabs.Dock = DockStyle.Fill;
      var loginPage = new TabPage("Entrar"); var loginFields = Fields(loginPage);
      AddText(loginFields, "Acesse sua conta de organizador com e-mail e senha.");
      Field(loginFields, "E-mail", email); Field(loginFields, "Senha", password);
      var showLogin = new CheckBox { Text = "Mostrar senha", AutoSize = true }; showLogin.CheckedChanged += (s, e) => password.UseSystemPasswordChar = !showLogin.Checked;
      loginFields.Controls.Add(showLogin); loginFields.Controls.Add(remember); loginFields.Controls.Add(login);
      AddText(loginFields, "Sua senha não é salva. Quando habilitada, a sessão é protegida para o usuário Windows atual.");
      var signupPage = new TabPage("Cadastrar organizador"); var signup = Fields(signupPage);
      AddText(signup, "Recebeu um convite do administrador? Valide o código e cadastre sua conta e sua loja.");
      Field(signup, "Código de convite", invite); signup.Controls.Add(validate);
      Field(signup, "Seu nome", name); Field(signup, "Nome da loja", store); Field(signup, "E-mail", newEmail);
      Field(signup, "Senha", newPassword); Field(signup, "Confirmar senha", confirmation);
      var showNew = new CheckBox { Text = "Mostrar senhas", AutoSize = true }; showNew.CheckedChanged += (s, e) => { newPassword.UseSystemPasswordChar = confirmation.UseSystemPasswordChar = !showNew.Checked; };
      signup.Controls.Add(showNew);
      AddText(signup, "Use ao menos 10 caracteres, uma letra maiúscula, uma minúscula, um número e um símbolo."); signup.Controls.Add(rememberSignup); signup.Controls.Add(register);
      var accountFields = Fields(accountPage); accountFields.Controls.Add(account); accountFields.Controls.Add(logout);
      accountFields.Controls.Add(health);
      var portal = ActionButton("Abrir portal de cadastro e login"); portal.Click += (s, e) => {
        try { Process.Start(new ProcessStartInfo(RemoteApiClient.Website + "/login.html") { UseShellExecute = true }); }
        catch (Exception error) { ShowMessage("Não foi possível abrir o portal: " + error.Message, true); }
      };
      accountFields.Controls.Add(portal);
      AddText(accountFields, "Jogadores usam Google no portal. A ativação desse acesso ainda depende da configuração do responsável pelo servidor.");
      AddText(accountFields, "Esta conta não configura a sincronização de estoque e créditos. O menu Website e sincronização continua usando sua conexão anterior.");
      tabs.TabPages.Add(loginPage); tabs.TabPages.Add(signupPage); tabs.TabPages.Add(accountPage);
      Controls.Add(tabs); Controls.Add(note); Controls.Add(heading); Controls.Add(feedback);
      email.MaxLength = newEmail.MaxLength = 320; name.MaxLength = store.MaxLength = 120;
      invite.TextChanged += (s, e) => { validatedInvite = null; UpdateActions(); };
      login.Click += (s, e) => Run(async () => {
        if (String.IsNullOrWhiteSpace(email.Text) || password.Text.Length == 0) throw new ArgumentException("Informe o e-mail e a senha.");
        client.RememberSession = remember.Checked; await client.Login(email.Text, password.Text); password.Clear(); ShowAccount();
        ShowMessage(client.SessionSaved ? "Conta conectada. A sessão está protegida neste usuário Windows." : "Conta conectada para este uso do aplicativo.", false);
      });
      validate.Click += (s, e) => Run(async () => {
        string token = invite.Text.Trim(); if (token.Length == 0) throw new ArgumentException("Informe o código de convite.");
        var result = await client.ValidateInvite(token); DateTimeOffset expires;
        if (!J.Bool(result, "valid") || !DateTimeOffset.TryParse(J.Text(result, "expiresAt"), out expires) || expires <= DateTimeOffset.UtcNow) throw new ArgumentException("Convite inválido ou expirado.");
        if (invite.Text.Trim() != token) return;
        validatedInvite = token; inviteExpiry = expires;
        ShowMessage("Convite validado. Válido até " + expires.ToLocalTime().ToString("dd/MM/yyyy HH:mm") + ". Preencha os dados da conta.", false); name.Focus();
      });
      register.Click += (s, e) => Run(async () => {
        if (String.IsNullOrEmpty(validatedInvite) || validatedInvite != invite.Text.Trim() || inviteExpiry <= DateTimeOffset.UtcNow) { validatedInvite = null; throw new ArgumentException("Valide um convite válido antes de cadastrar."); }
        string person = name.Text.Trim(), shop = store.Text.Trim(), address = newEmail.Text.Trim().ToLowerInvariant(), secret = newPassword.Text;
        if (person.Length < 2 || person.Length > 120 || shop.Length < 2 || shop.Length > 120) throw new ArgumentException("Nome e loja devem ter de 2 a 120 caracteres.");
        if (!Regex.IsMatch(address, @"^[^\s@]+@[^\s@]+\.[^\s@]+$")) throw new ArgumentException("Informe um e-mail válido.");
        if (secret.Length < 10 || !Regex.IsMatch(secret, "[A-Z]") || !Regex.IsMatch(secret, "[a-z]") || !Regex.IsMatch(secret, "[0-9]") || !Regex.IsMatch(secret, "[^A-Za-z0-9]")) throw new ArgumentException("A senha precisa de 10 caracteres, maiúscula, minúscula, número e símbolo.");
        if (secret != confirmation.Text) throw new ArgumentException("As senhas não conferem.");
        client.RememberSession = rememberSignup.Checked;
        await client.Register(J.Map("inviteToken", validatedInvite, "name", person, "storeName", shop, "email", address, "password", secret, "passwordConfirmation", confirmation.Text));
        newPassword.Clear(); confirmation.Clear(); invite.Clear(); validatedInvite = null; ShowAccount(); ShowMessage("Conta e loja cadastradas. Você já está conectado.", false);
      });
      logout.Click += (s, e) => Run(() => { client.Logout(); RenderAccount(); tabs.SelectedIndex = 0; ShowMessage("Conta online desconectada. Seus dados locais foram preservados.", false); return Task.FromResult(0); });
      health.Click += (s, e) => Run(async () => {
        var data = await client.Health(); ShowMessage(J.Text(data, "status") == "ok" ? "Servidor conectado e banco de dados disponível." : "O servidor respondeu. Confira a disponibilidade do banco.", false);
      });
      timer.Tick += (s, e) => { UpdateActions(); if (blockedUntil > DateTimeOffset.UtcNow) feedback.Text = "Muitas tentativas. Aguarde " + Math.Ceiling((blockedUntil - DateTimeOffset.UtcNow).TotalSeconds) + " segundo(s)."; };
      timer.Start();
      Shown += (s, e) => { if (autoRestore && client.HasSavedSession) Run(async () => { if (await client.Restore()) { ShowAccount(); ShowMessage("Sessão restaurada e conferida no servidor.", false); } }); };
      FormClosing += (s, e) => { if (busy) { e.Cancel = true; return; } timer.Stop(); };
      FormClosed += (s, e) => { timer.Dispose(); client.Dispose(); };
      RenderAccount(); UpdateActions();
    }
    static TextBox Input() { return new TextBox { Width = 550, Anchor = AnchorStyles.Left | AnchorStyles.Right }; }
    static TextBox Password() { var input = Input(); input.UseSystemPasswordChar = true; return input; }
    static Button ActionButton(string text) { return new Button { Text = text, AutoSize = true, MinimumSize = new Size(180, 36), Padding = new Padding(8, 4, 8, 4), BackColor = Color.FromArgb(214, 182, 109), FlatStyle = FlatStyle.Flat, Margin = new Padding(0, 8, 0, 8) }; }
    static FlowLayoutPanel Fields(TabPage page) { var panel = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoScroll = true, Padding = new Padding(18), BackColor = Color.White }; page.Controls.Add(panel); return panel; }
    static void Field(FlowLayoutPanel panel, string label, TextBox input) { panel.Controls.Add(new Label { Text = label, AutoSize = true, Margin = new Padding(0, 7, 0, 3) }); panel.Controls.Add(input); }
    static void AddText(FlowLayoutPanel panel, string text) { panel.Controls.Add(new Label { Text = text, AutoSize = true, MaximumSize = new Size(570, 0), Margin = new Padding(0, 10, 0, 10) }); }
    void ShowMessage(string text, bool error) { feedback.Text = text; feedback.ForeColor = error ? Color.Maroon : Color.FromArgb(20, 75, 50); }
    void RenderAccount() {
      var user = client.User;
      account.Text = client.HasSession ? "Nome: " + J.Text(user, "name") + "\nE-mail: " + J.Text(user, "email") + "\nPerfil: " + (J.Text(user, "role") == "ORGANIZER" ? "Organizador" : "Jogador") + "\nLoja: " + J.Text(user, "storeName") : "Nenhuma conta online conectada.\nUse a aba Entrar ou Cadastrar organizador.";
      logout.Visible = client.HasSession;
    }
    void ShowAccount() { RenderAccount(); tabs.SelectedTab = accountPage; }
    void UpdateActions() {
      bool enabled = !busy && blockedUntil <= DateTimeOffset.UtcNow;
      login.Enabled = validate.Enabled = health.Enabled = enabled; logout.Enabled = !busy;
      register.Enabled = enabled && !String.IsNullOrEmpty(validatedInvite) && inviteExpiry > DateTimeOffset.UtcNow;
    }
    async void Run(Func<Task> action) {
      if (busy || blockedUntil > DateTimeOffset.UtcNow) return;
      busy = true; UpdateActions(); tabs.Enabled = false; UseWaitCursor = true; ShowMessage("Conectando ao servidor…", false);
      try { await action(); }
      catch (RemoteApiException error) {
        if (error.Code == "INVITE_INVALID" || error.Code == "INVITE_USED") validatedInvite = null;
        if (error.RetrySeconds > 0) blockedUntil = DateTimeOffset.UtcNow.AddSeconds(error.RetrySeconds);
        RenderAccount(); ShowMessage(error.Message, true);
      }
      catch (Exception error) { ShowMessage(error.Message, true); }
      finally { busy = false; tabs.Enabled = true; UseWaitCursor = false; UpdateActions(); }
    }
  }
}
