using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Security.Cryptography;
using System.Text;

namespace AvalonDesktop {
  public sealed class MainForm : Form {
    readonly BackendClient backend;
    readonly string database;
    readonly ComboBox stores = new ComboBox(), games = new ComboBox();
    readonly DateTimePicker month = new DateTimePicker();
    readonly ModernWorkspace tabs = new ModernWorkspace();
    readonly TabControl eventTabs = new TabControl();
    readonly DataGridView eventsGrid = Grid(), playersGrid = Grid(), matchesGrid = Grid(), standingsGrid = Grid();
    readonly DataGridView productsGrid = Grid(), customersGrid = Grid(), rankingGrid = Grid();
    readonly Label localBadge = new Label(), rankingNote = new Label();
    readonly ComboBox productCategory = new ComboBox { Width = 340, DropDownStyle = ComboBoxStyle.DropDownList };
    readonly TextBox productSearch = new TextBox { Width = 250 };
    bool refreshingProducts;
    readonly Label status = new Label(), eventInfo = new Label(), systemBalance = new Label(), clockLabel = new Label();
    readonly FlowLayoutPanel filters = new FlowLayoutPanel();
    readonly MenuStrip menu = new MenuStrip();
    readonly AllocationPanel allocation = new AllocationPanel();
    readonly GameSelection gameSelection = new GameSelection();
    Button resolveTiesButton;
    readonly Timer timer = new Timer { Interval = 1000 };
    readonly string[] gameIds = { "yugioh", "pokemon", "onepiece", "lorcana", "digimon", "magic", "riftbound", "gundam" };
    readonly string[] gameNames = { "Yu-Gi-Oh!", "Pokémon", "One Piece", "Lorcana", "Digimon", "Magic: The Gathering", "Riftbound", "Gundam Card Game" };
    List<Dictionary<string, object>> storeRows = new List<Dictionary<string, object>>();
    List<Dictionary<string, object>> productRows = new List<Dictionary<string, object>>();
    List<Dictionary<string, object>> customerRows = new List<Dictionary<string, object>>();
    Dictionary<string, object> detail;
    string eventId = "";
    bool busy, loading, dark;
    int seconds;
    public MainForm(string filename, bool selfTest = false) {
      if(!selfTest){Appearance.Load();if(Appearance.Current!=null)dark=Appearance.Current.Dark;}
      database = filename; backend = new BackendClient(filename);
      Text = "Avalon Tournament Store Manager 2.24 — Windows local";
      Width = 1380; Height = 920; MinimumSize = new Size(1000, 700);
      StartPosition = FormStartPosition.CenterScreen; Font = new Font("Segoe UI", 10);
      string icon = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "avalon.ico");
      if (File.Exists(icon)) Icon = new Icon(icon);
      BuildMenus();
      var heading = new Panel { Dock = DockStyle.Top, Height = 86, Padding = new Padding(20, 12, 20, 10) };
      var logo = new PictureBox { Dock = DockStyle.Left, Width = 58, SizeMode = PictureBoxSizeMode.Zoom };
      logo.Image = Image.FromFile(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets", "avalon.png"));
      var title = new Label { Text = "AVALON\nTournament Store Manager", Dock = DockStyle.Fill, Font = new Font("Segoe UI", 17, FontStyle.Bold), Padding = new Padding(15, 0, 0, 0) };
      var local = localBadge; local.Text = "WINDOWS LOCAL\nBanco neste computador"; local.Dock = DockStyle.Right; local.Width = 275; local.TextAlign = ContentAlignment.MiddleRight;
      heading.Controls.Add(title); heading.Controls.Add(local); heading.Controls.Add(logo);
      filters.Dock = DockStyle.Top; filters.Height = 58; filters.Padding = new Padding(20, 10, 10, 5); filters.WrapContents = false; filters.AutoScroll = true;
      stores.Width = 250; stores.DropDownStyle = ComboBoxStyle.DropDownList;
      games.Width = 165; games.DropDownStyle = ComboBoxStyle.DropDownList; games.Items.AddRange(gameNames); games.SelectedIndex = 0;
      month.Format = DateTimePickerFormat.Custom; month.CustomFormat = "MM/yyyy"; month.ShowUpDown = true; month.Width = 110;
      filters.Controls.Add(new Label { Text = "Loja", AutoSize = true, Margin = new Padding(0, 5, 5, 0) }); filters.Controls.Add(stores);
      filters.Controls.Add(new Label { Text = "Jogo", AutoSize = true, Margin = new Padding(12, 5, 5, 0) }); filters.Controls.Add(games);
      filters.Controls.Add(new Label { Text = "Mês", AutoSize = true, Margin = new Padding(12, 5, 5, 0) }); filters.Controls.Add(month);
      ActionButton(filters, "Atualizar", ReloadAll);
      tabs.Dock = DockStyle.Fill; tabs.Padding = new Padding(0);
      BuildEvents(); BuildRanking(); BuildProducts(); BuildCredits(); BuildSystem(); BuildHelp();
      status.Dock = DockStyle.Bottom; status.Height = 34; status.Padding = new Padding(20, 8, 0, 0);
      Controls.Add(tabs); Controls.Add(gameSelection); Controls.Add(filters); Controls.Add(heading); Controls.Add(menu); Controls.Add(status); MainMenuStrip = menu;
      gameSelection.GameChosen += index => Run(() => SelectGame(index));
      ActionButton(filters, "Escolher jogo", () => { ShowGameSelection(); return Task.FromResult(0); });
      ShowGameSelection();
      stores.SelectedIndexChanged += (s, e) => { if (!loading) Run(async () => { eventId = ""; detail = null; await ReloadAll(); }); };
      games.SelectedIndexChanged += (s, e) => { if (!loading) Run(async () => { eventId = ""; detail = null; await ReloadAll(); }); };
      month.ValueChanged += (s, e) => { if (!loading) Run(LoadRanking); };
      eventsGrid.CellDoubleClick += (s, e) => { if (e.RowIndex >= 0) Run(async () => { eventId = J.Text(Selected(eventsGrid), "id"); timer.Stop(); await LoadEvent(); seconds = J.Int(Event(), "roundMinutes") * 60; Clock(); }); };
      timer.Tick += (s, e) => { if (seconds > 0) seconds--; else timer.Stop(); Clock(); };
      FormClosing += (s, e) => { if (busy) { e.Cancel = true; return; } timer.Stop(); backend.Dispose(); };
      if (!selfTest) Shown += (s, e) => Run(Initialize);
      ApplyTheme();
    }
    public async Task Initialize() {
      var data = await backend.Call(J.Map("command", "stores")); storeRows = J.Rows(data, "stores");
      if (storeRows.Count == 0) {
        await backend.Call(J.Map("command", "create-store", "name", "Minha loja"));
        data = await backend.Call(J.Map("command", "stores")); storeRows = J.Rows(data, "stores");
      }
      loading = true; stores.Items.Clear(); foreach (var store in storeRows) stores.Items.Add(J.Text(store, "name")); stores.SelectedIndex = 0; loading = false;
      await ReloadAll();
    }
    string Store() { return stores.SelectedIndex >= 0 && stores.SelectedIndex < storeRows.Count ? J.Text(storeRows[stores.SelectedIndex], "id") : ""; }
    string Game() { return gameIds[Math.Max(0, games.SelectedIndex)]; }
    Dictionary<string, object> Event() { return detail == null ? new Dictionary<string, object>() : J.Obj(detail, "event"); }
    Dictionary<string, object> Base(string command) { return J.Map("command", command, "store", Store(), "game", Game(), "month", month.Value.ToString("yyyy-MM"), "id", eventId); }
    Task<Dictionary<string, object>> Call(string command, params object[] fields) {
      var message = Base(command); for (int i = 0; i < fields.Length; i += 2) message[(string)fields[i]] = fields[i + 1]; return backend.Call(message);
    }
    async void Run(Func<Task> action) {
      if (busy) return;
      busy = true; filters.Enabled = tabs.Enabled = menu.Enabled = gameSelection.Enabled = false; UseWaitCursor = true; status.Text = "Processando no banco local…";
      try { await action(); status.Text = "Dados salvos neste computador · " + DateTime.Now.ToString("HH:mm:ss"); }
      catch (Exception error) { status.Text = "Operação não concluída."; MessageBox.Show(this, error.Message, "Avalon", MessageBoxButtons.OK, MessageBoxIcon.Information); }
      finally { busy = false; filters.Enabled = tabs.Enabled = menu.Enabled = gameSelection.Enabled = true; UseWaitCursor = false; }
    }
    void ShowGameSelection() {
      timer.Stop(); tabs.Visible = filters.Visible = false; gameSelection.Visible = true; gameSelection.BringToFront();
      status.Text = "Escolha um jogo para abrir a gestão da loja.";
    }
    async Task SelectGame(int index) {
      if (index < 0 || index >= gameIds.Length) throw new ArgumentOutOfRangeException("index");
      loading = true; games.SelectedIndex = index; loading = false;
      timer.Stop(); seconds = 0; Clock(); eventId = ""; detail = null;
      await ReloadAll(); tabs.SelectedIndex = 0;
      gameSelection.Visible = false; filters.Visible = tabs.Visible = true;
      status.Text = gameNames[index] + " · Gestão local pronta · Dados neste computador";
    }
    public async Task ReloadAll() { await LoadEvents(); await LoadShop(); await LoadRanking(); }
    void BuildMenus() {
      var file = new ToolStripMenuItem("Arquivo");
      file.DropDownItems.Add("Criar loja", null, (s, e) => Run(NewStore));
      file.DropDownItems.Add("Configurar loja", null, (s, e) => Run(EditStore));
      file.DropDownItems.Add(new ToolStripSeparator());
      file.DropDownItems.Add("Backup completo do banco", null, (s, e) => Run(Backup));
      file.DropDownItems.Add("Restaurar backup completo", null, (s, e) => Run(Restore));
      file.DropDownItems.Add("Importar torneio TDF / XML", null, (s, e) => Run(ImportTdf));
      file.DropDownItems.Add("Importar torneios JSON", null, (s, e) => Run(ImportEvents));
      file.DropDownItems.Add("Exportar torneios JSON", null, (s, e) => Run(ExportEvents));
      file.DropDownItems.Add(new ToolStripSeparator()); file.DropDownItems.Add("Sair", null, (s, e) => Close());
      var appearance = new ToolStripMenuItem("Aparência"); appearance.DropDownItems.Add("Alternar claro / escuro", null, (s, e) => { dark = !dark; ApplyTheme(); });
      appearance.DropDownItems.Add("Personalizar com Gemini",null,(s,e)=>{using(var dialog=new GeminiAppearanceForm(Appearance.Get(dark),theme=>{dark=theme.Dark;ApplyTheme();}))dialog.ShowDialog(this);});
      var gameMenu = new ToolStripMenuItem("Escolher jogo"); gameMenu.Click += (s, e) => ShowGameSelection();
      var cloud = new ToolStripMenuItem("Website e sincronização");
      cloud.DropDownItems.Add("Configurar conexão", null, (s, e) => Run(ConfigureCloud));
      cloud.DropDownItems.Add("Verificar conexão e revisões", null, (s, e) => Run(CloudPreview));
      cloud.DropDownItems.Add("Enviar loja para o site", null, (s, e) => Run(() => CloudTransfer(true)));
      cloud.DropDownItems.Add("Receber alterações do site", null, (s, e) => Run(() => CloudTransfer(false)));
      var online = new ToolStripMenuItem("Conta online");
      var profiles = new ToolStripMenuItem("Jogadores");
      var playerArea = new ToolStripMenuItem("Área do jogador");
      playerArea.Click += (s,e) => OpenConnectedPlayer();
      profiles.DropDownItems.Add("Créditos, rankings e calendário online",null,(s,e)=>OpenConnectedPlayer());
      profiles.DropDownItems.Add("Histórico de confrontos",null,(s,e)=>Run(()=>OpenMatchHistory("")));
      profiles.DropDownItems.Add("Perfil: foto e capa", null, (s,e)=>Run(async ()=>{
        if(Store()=="")throw new Exception("Selecione uma loja.");
        using(var d=new EditDialog("Perfil do jogador")){
          d.Input("rankingId","ID do ranking do jogador","");d.Input("name","Nome do jogador","");
          if(d.ShowDialog(this)!=DialogResult.OK)return;
          string identity=d.Value("rankingId").Trim().ToUpperInvariant();
          if(!System.Text.RegularExpressions.Regex.IsMatch(identity,"^[A-Z0-9_-]{1,40}$"))throw new Exception("Informe o ID do ranking (letras, números, hífen ou sublinhado).");
          await OpenPlayerProfile("RANKING:"+identity,d.Value("name").Trim(),identity);
        }
      }));
      online.DropDownItems.Add("Cadastro e login", null, (s, e) => {
        string sessionFile = Path.Combine(Path.GetDirectoryName(database), "duelist-kingdom-session.protected");
        using (var account = new OnlineAccountForm(sessionFile)) account.ShowDialog(this);
      });
      menu.Items.Add(file); menu.Items.Add(gameMenu); menu.Items.Add(playerArea); menu.Items.Add(appearance); menu.Items.Add(profiles); menu.Items.Add(online); menu.Items.Add(cloud);
    }
    void OpenConnectedPlayer(){
      using(var form=new ConnectedPlayerForm(Path.Combine(Path.GetDirectoryName(database),"player-site-session")))form.ShowDialog(this);
    }
    async Task OpenPlayerProfile(string key,string name,string displayId){
      if(string.IsNullOrWhiteSpace(name))throw new Exception("Informe o nome do jogador.");
      var response=await Call("player-profile","playerKey",key);
      using(var form=new PlayerProfileForm(name,displayId,J.Obj(response,"profile"),async (photo,cover)=>{await Call("save-player-profile","playerKey",key,"name",name,"photo",photo,"cover",cover);}))form.ShowDialog(this);
    }
    Task OpenMatchHistory(string initialPlayer){
      if(Store()=="")throw new Exception("Selecione uma loja.");
      using(var form=new MatchHistoryForm(gameNames[Math.Max(0,games.SelectedIndex)],(player,opponent,page)=>Call("match-history","player",player,"opponent",opponent,"page",page),initialPlayer))form.ShowDialog(this);
      return Task.FromResult(0);
    }
    string CloudConfigFile() {
      using (var sha = SHA256.Create()) {
        string key = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Store()))).Replace("-", "");
        return database + ".cloud-" + key + ".protected";
      }
    }
    Dictionary<string, object> CloudConfig() {
      string file = CloudConfigFile();
      if (!File.Exists(file)) throw new Exception("Configure a conexão com o website primeiro.");
      try {
        byte[] bytes = ProtectedData.Unprotect(File.ReadAllBytes(file), null, DataProtectionScope.CurrentUser);
        return (Dictionary<string, object>)new JavaScriptSerializer().DeserializeObject(Encoding.UTF8.GetString(bytes));
      } catch { throw new Exception("A conexão pertence a outro usuário Windows ou está danificada. Configure novamente."); }
    }
    Task ConfigureCloud() {
      Dictionary<string, object> saved = J.Map();
      if (File.Exists(CloudConfigFile())) saved = CloudConfig();
      using (var d = new EditDialog("Conectar a loja ao website Avalon", 760, 560)) {
        d.ReadOnlyText("Site e aplicativo com os mesmos dados", "No painel web, crie a loja e gere uma chave de conexão.\r\nCole a origem HTTPS e a chave abaixo. No primeiro uso, envie a loja deste computador. Depois receba as alterações feitas no site.\r\nA sincronização inclui estoque, créditos e resultados. Conflitos não são sobrescritos automaticamente.", 130);
        d.Input("url", "URL HTTPS do painel Avalon", J.Text(saved,"url"));
        d.Secret("token", "Chave de conexão gerada pelo website", J.Text(saved,"token"));
        d.ConfirmText("Salvar conexão");
        if (d.ShowDialog(this) != DialogResult.OK) return Task.FromResult(0);
        Uri url;
        if (!Uri.TryCreate(d.Value("url"), UriKind.Absolute, out url) || url.Scheme != "https" || url.AbsolutePath != "/" || url.Query != "" || url.Fragment != "" || url.UserInfo != "") throw new Exception("Informe somente a origem HTTPS, por exemplo https://seu-painel.vercel.app");
        string token=d.Value("token");
        if (!System.Text.RegularExpressions.Regex.IsMatch(token,"^av_[a-f0-9]{64}$")) throw new Exception("Chave de conexão inválida.");
        string json = new JavaScriptSerializer().Serialize(J.Map("url",url.GetLeftPart(UriPartial.Authority),"token",token));
        File.WriteAllBytes(CloudConfigFile(),ProtectedData.Protect(Encoding.UTF8.GetBytes(json),null,DataProtectionScope.CurrentUser));
      }
      return Task.FromResult(0);
    }
    async Task CloudPreview() {
      var data=await Call("cloud-preview","connection",CloudConfig());
      MessageBox.Show(this,"Loja online: "+J.Text(data,"remoteStore")+"\nRevisão do site: "+J.Int(data,"revision")+
        "\nProdutos locais / online: "+J.Int(data,"localProducts")+" / "+J.Int(data,"remoteProducts")+
        "\nTorneios locais / online: "+J.Int(data,"localEvents")+" / "+J.Int(data,"remoteEvents")+
        "\nAlterações locais pendentes: "+(J.Bool(data,"localChanged")?"sim":"não")+"\nPrimeiro envio realizado: "+(J.Bool(data,"linked")?"sim":"não"),"Conexão com website");
    }
    async Task CloudTransfer(bool send) {
      var config=CloudConfig();
      var preview=await Call("cloud-preview","connection",config);
      string summary=(send?"Enviar a loja deste computador para ":"Receber a loja de ")+J.Text(config,"url")+
        "?\n\nLoja online: "+J.Text(preview,"remoteStore")+" · Revisão "+J.Int(preview,"revision")+
        "\nInclui torneios, jogadores, produtos, estoque, créditos e extratos.\nConflitos bloqueiam a operação. Antes de receber, um backup completo é criado automaticamente.";
      if (MessageBox.Show(this,summary,"Confirmar sincronização",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
      var result=await Call(send?"cloud-push":"cloud-pull","connection",config);
      if(!send){timer.Stop();eventId="";detail=null;await Initialize();}
      MessageBox.Show(this,"Dados "+J.Text(result,"direction")+" · Revisão "+J.Int(result,"revision")+
        (J.Text(result,"backup")==""?"":"\nBackup: "+J.Text(result,"backup")),"Sincronização concluída");
    }
    Panel Page(string title) { var p = new Panel { Text = title, Padding = new Padding(12) }; tabs.TabPages.Add(p); return p; }
    static DataGridView Grid() {
      return new DataGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowUserToAddRows = false, AllowUserToDeleteRows = false,
        AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, RowHeadersVisible = false, SelectionMode = DataGridViewSelectionMode.FullRowSelect,
        MultiSelect = false, BackgroundColor = Color.White, BorderStyle = BorderStyle.None, AutoSizeRowsMode = DataGridViewAutoSizeRowsMode.None, RowTemplate = { Height = 40 }, ColumnHeadersHeight = 42, ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing, CellBorderStyle = DataGridViewCellBorderStyle.SingleHorizontal,
        AllowUserToResizeRows = false, ClipboardCopyMode = DataGridViewClipboardCopyMode.EnableAlwaysIncludeHeaderText };
    }
    static FlowLayoutPanel Toolbar(Control parent) {
      var bar = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 52, WrapContents = false, AutoScroll = true, Padding = new Padding(0, 2, 0, 2) }; parent.Controls.Add(bar); return bar;
    }
    ModernButton ActionButton(Control bar, string text, Func<Task> action) {
      var b = new ModernButton { Primary = text.StartsWith("Novo") || text.StartsWith("Cadastrar") || text.StartsWith("Adicionar"), Text = text, AutoSize = true, Height = 38, MinimumSize = new Size(70, 38), FlatStyle = FlatStyle.Flat, Margin = new Padding(0, 0, 8, 0) };
      b.Click += (s, e) => Run(action); bar.Controls.Add(b); return b;
    }
    static Dictionary<string, object> Selected(DataGridView grid) {
      return grid.SelectedRows.Count > 0 && grid.SelectedRows[0].Tag is Dictionary<string, object> ? (Dictionary<string, object>)grid.SelectedRows[0].Tag : new Dictionary<string, object>();
    }
    static void Fill(DataGridView grid, string[] columns, List<Dictionary<string, object>> rows, Func<Dictionary<string, object>, object[]> values) {
      grid.Rows.Clear(); grid.Columns.Clear(); foreach (string column in columns) grid.Columns.Add("c" + grid.Columns.Count, column);
      foreach (var row in rows) { int index = grid.Rows.Add(values(row)); grid.Rows[index].Tag = row; }
      foreach (DataGridViewColumn column in grid.Columns) { column.MinimumWidth = 90; column.DefaultCellStyle.WrapMode = DataGridViewTriState.False; column.ToolTipText = column.HeaderText; }
      grid.ClearSelection(); grid.DefaultCellStyle.Padding = new Padding(10, 6, 10, 6);
    }
    string Player(string id) {
      var p = J.Rows(Event(), "players").FirstOrDefault(x => J.Text(x, "id") == id); return p == null ? "—" : J.Text(p, "name");
    }
    static string Money(int cents) { return (cents / 100m).ToString("C", CultureInfo.GetCultureInfo("pt-BR")); }
    static string State(string state) { return state == "open" ? "Inscrições abertas" : state == "live" ? "Em andamento" : "Encerrado"; }
    void RequireEvent() { if (detail == null || J.Text(Event(), "id") != eventId) throw new Exception("Dê dois cliques em um torneio para abri-lo."); }
    void BuildEvents() {
      var p = Page("Torneios");
      var split = new SplitContainer { Dock = DockStyle.Fill, Size = new Size(1200, 600), Orientation = Orientation.Horizontal, SplitterDistance = 210, Panel1MinSize = 130, Panel2MinSize = 180 };
      split.Panel1.Controls.Add(eventsGrid); p.Controls.Add(split);
      var top = Toolbar(split.Panel1); ActionButton(top, "Novo torneio", NewEvent); ActionButton(top, "Importar TDF / XML", ImportTdf); ActionButton(top, "Iniciar", async () => { RequireEvent(); await Call("start-event"); await LoadEvents(); });
      ActionButton(top, "Encerrar", FinishEvent); ActionButton(top, "Gerar postagens PNG", GenerateSocialPosts);
      ActionButton(top, "Reabrir para correção", async () => { RequireEvent(); if (MessageBox.Show(this, "Reabrir o evento e removê-lo temporariamente do ranking mensal? Cadastros e plano do Top Cut continuam fixos.", "Reabrir torneio", MessageBoxButtons.YesNo) == DialogResult.Yes) { await Call("reopen-event"); await ReloadAll(); } });
      eventInfo.Dock = DockStyle.Top; eventInfo.Height = 38; eventInfo.Padding = new Padding(0, 8, 0, 0); eventInfo.Text = "Dê dois cliques em um torneio para abrir participantes, mesas e classificação.";
      eventTabs.Dock = DockStyle.Fill; eventTabs.Padding = new Point(16, 8); split.Panel2.Controls.Add(eventTabs); split.Panel2.Controls.Add(eventInfo);
      var players = new TabPage("Participantes") { Padding = new Padding(5) }; players.Controls.Add(playersGrid); var pt = Toolbar(players);
      ActionButton(pt,"Histórico de confrontos",()=>{RequireEvent();var player=Selected(playersGrid);if(J.Text(player,"id")=="")throw new Exception("Selecione um jogador.");string rankingId=J.Text(player,"rankingId").Trim().ToUpperInvariant();return OpenMatchHistory(rankingId!=""?"ranking:"+rankingId:"event:"+Uri.EscapeDataString(eventId)+":"+Uri.EscapeDataString(J.Text(player,"id")));});
      ActionButton(pt,"Perfil: foto e capa",async ()=>{RequireEvent();var player=Selected(playersGrid);string id=J.Text(player,"id");if(id=="")throw new Exception("Selecione um jogador.");string rankingId=J.Text(player,"rankingId").Trim().ToUpperInvariant();await OpenPlayerProfile(rankingId!=""?"RANKING:"+rankingId:"EVENT:"+eventId+":"+id,J.Text(player,"name"),rankingId!=""?rankingId:"participante deste torneio");});
      ActionButton(pt, "Adicionar jogadores", AddPlayers); ActionButton(pt, "Remover selecionado", async () => { RequireEvent(); string id = J.Text(Selected(playersGrid), "id"); if (id == "") throw new Exception("Selecione um jogador."); await Call("remove-player", "player", id); await LoadEvent(); });
      var matches = new TabPage("Mesas e resultados") { Padding = new Padding(5) }; matches.Controls.Add(matchesGrid); var mt = Toolbar(matches);
      ActionButton(mt, "Gerar rodada", async () => { RequireEvent(); await Call("next-round"); await LoadEvent(); });
      ActionButton(mt, "Pareamento manual", ManualPair); ActionButton(mt, "Resultado", Result);
      ActionButton(mt, "Homologar Top Cut", OpenCut); ActionButton(mt, "Avançar corte", async () => { RequireEvent(); await Call("advance-cut"); await LoadEvent(); });
      var standing = new TabPage("Classificação") { Padding = new Padding(5) }; standing.Controls.Add(standingsGrid);
      eventTabs.TabPages.Add(players); eventTabs.TabPages.Add(matches); eventTabs.TabPages.Add(standing);
      var clock = Toolbar(standing); resolveTiesButton = ActionButton(clock, "Resolver empates finais", async () => { RequireEvent(); if (MessageBox.Show(this, "Homologar empates completos? Riftbound usa sorteio de posições; Gundam usa confronto direto entre dois empatados quando aplicável, depois sorteio. Os resultados das partidas não mudam. A decisão será salva.", "Homologação de desempates", MessageBoxButtons.YesNo) == DialogResult.Yes) { await Call("resolve-final-ties"); await LoadEvent(); } }); // A logo existente é exibida sem distorção, junto ao tempo da rodada.
      var clockBrand = new Panel { Width = 195, Height = 42, Margin = new Padding(8, 0, 16, 0), AccessibleName = "Cronômetro Avalon" };
      var clockLogo = new PictureBox { Location = new Point(0, 1), Size = new Size(40, 40), SizeMode = PictureBoxSizeMode.Zoom,
        Image = Image.FromFile(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets", "avalon.png")), AccessibleName = "Logo Avalon — espada na pedra" };
      clockBrand.Controls.Add(clockLogo);
      clockBrand.Controls.Add(new Label { Text = "AVALON", Location = new Point(48, 0), Size = new Size(138, 15), Font = new Font("Segoe UI", 8, FontStyle.Bold) });
      clockLabel.Location = new Point(46, 13); clockLabel.Size = new Size(142, 29);
      clockLabel.Font = new Font("Segoe UI", 17, FontStyle.Bold); clockLabel.Text = "00:00";
      clockLabel.AccessibleName = "Tempo restante da rodada";
      clockBrand.Controls.Add(clockLabel); clock.Controls.Add(clockBrand);
      clockLogo.Disposed += (sender, args) => { if (clockLogo.Image != null) clockLogo.Image.Dispose(); };
      ActionButton(clock, "Iniciar / pausar relógio", () => { timer.Enabled = !timer.Enabled; return Task.FromResult(0); });
      ActionButton(clock, "Definir tempo", () => { using (var d = new EditDialog("Tempo da rodada", 450, 280)) { d.Number("minutes", "Minutos", 50, 180, 0, 1); if (d.ShowDialog(this) == DialogResult.OK) { timer.Stop(); seconds = d.Integer("minutes") * 60; Clock(); } } return Task.FromResult(0); });
    }
    void Clock() { clockLabel.Text = (seconds / 60).ToString("00") + ":" + (seconds % 60).ToString("00"); }
    async Task LoadEvents() {
      resolveTiesButton.Visible = Game() == "riftbound" || Game() == "gundam";
      var data = await Call("events"); var rows = J.Rows(data, "events").Select(r => J.Obj(r, "event")).ToList();
      Fill(eventsGrid, new[] { "Nome", "Data", "Situação", "Jogadores", "Rodadas", "Modalidade", "Pontos mensais" }, rows,
        e => new object[] { J.Text(e, "name"), J.Text(e, "date"), State(J.Text(e, "status")), J.Rows(e, "players").Count, J.Int(e, "rounds"), J.Text(e, "structure") == "swiss-cut" ? "Suíço + Top Cut" : "Suíço", J.Int(e, "monthlyPointsMultiplier") == 2 ? "2x" : "1x" });
      if (rows.Any(r => J.Text(r, "id") == eventId)) await LoadEvent();
      else { eventId = ""; detail = null; playersGrid.Rows.Clear(); matchesGrid.Rows.Clear(); standingsGrid.Rows.Clear(); eventInfo.Text = "Dê dois cliques em um torneio para abrir seus dados."; }
    }
    async Task LoadEvent() {
      detail = await Call("event-detail"); var e = Event();
      eventInfo.Text = J.Text(e, "name") + " · " + State(J.Text(e, "status")) + (J.Text(detail, "champion") == "" ? "" : " · Campeão: " + Player(J.Text(detail, "champion")));
      if (J.Text(J.Obj(e, "sourceImport"), "format") == "pokemon-tdf") eventInfo.Text += " · Posições originais por categoria";
      if (J.Int(e, "monthlyPointsMultiplier") == 2) eventInfo.Text += " · Pontos mensais 2x";
      Fill(playersGrid, new[] { "Nome", "ID do ranking", "Categoria de origem", "Posição de origem", "Rodada de desistência (origem)" }, J.Rows(e, "players"), p => new object[] { J.Text(p, "name"), J.Text(p, "rankingId"), J.Text(p, "sourceCategory"), J.Text(p, "sourcePlace"), J.Text(p, "sourceDropRound") });
      Fill(matchesGrid, new[] { "Fase", "Rodada", "Mesa", "Jogador A", "Jogador B", "Resultado", "Jogos A / B / E" }, J.Rows(e, "matches"), m => {
        string result = J.Text(m, "result"); string label = result == "a" ? "Vitória A" : result == "b" ? "Vitória B" : result == "double" ? "Derrota dupla" : result == "draw" ? "Empate" : result == "bye" ? "Bye" : result == "void" ? "Sem participantes" : "Pendente";
        return new object[] { J.Text(m, "phase") == "cut" ? "Top Cut" : "Suíço", J.Int(m, "round"), J.Int(m, "table"), Player(J.Text(m, "a")), Player(J.Text(m, "b")), label, (Game() == "magic" || Game() == "riftbound") && !new[] { "", "bye", "void" }.Contains(J.Text(m,"result")) ? J.Int(m,"gamesA") + " / " + J.Int(m,"gamesB") + " / " + J.Int(m,"gameDraws") : "—" };
      });
      Fill(standingsGrid, new[] { "Posição", "Nome", "Pontos", "Vitórias", "Derrotas", games.SelectedIndex >= 5 ? (Game() == "gundam" ? "MW%" : "OMW%") : "Desempate 1", games.SelectedIndex >= 5 ? (Game() == "gundam" ? "OMW%" : "GWP%") : "Desempate 2", games.SelectedIndex >= 5 ? (Game() == "gundam" ? "—" : "OGW%") : "DDD", "Categoria de origem" }, J.Rows(detail, "standings"), r => new object[] {
        J.Int(r, "rank"), J.Text(r, "name"), J.Int(r, "points"), J.Int(r, "wins"), J.Int(r, "losses"), r.ContainsKey("tb1") ? J.Text(r,"tb1") : r.ContainsKey("bbb") ? J.Text(r, "bbb") : J.Text(r, "buchholz"), r.ContainsKey("tb2") ? J.Text(r,"tb2") : r.ContainsKey("ccc") ? J.Text(r, "ccc") : J.Text(r, "sb"), r.ContainsKey("tb1") ? J.Text(r,"tb3") : J.Text(r, "ddd"), J.Text(r, "sourceCategory") });
    }
    async Task FinishEvent() {
      RequireEvent();
      if (MessageBox.Show(this, "Encerrar o torneio, atualizar o ranking mensal e gerar as imagens para divulgação?", "Confirmar encerramento", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
      await Call("finish-event"); timer.Stop(); await ReloadAll();
      try { await GeneratePublication(); }
      catch (Exception error) {
        MessageBox.Show(this, "O torneio foi encerrado e o ranking foi atualizado. A geração das imagens falhou: " + error.Message + "\n\nUse Gerar postagens PNG para tentar novamente.", "Torneio encerrado — imagens pendentes", MessageBoxButtons.OK, MessageBoxIcon.Information);
      }
    }
    async Task GeneratePublication() {
      RequireEvent();
      var data = await Call("publication-data");
      await SavePublication(data);
    }
    async Task GenerateSocialPosts() {
      var data = await Call("events");
      var events = J.Rows(data, "events").Select(r => J.Obj(r, "event"))
        .Where(e => J.Text(e, "status") == "done" && (J.Text(e, "game") == Game() || (J.Text(e, "game") == "" && Game() == "yugioh")))
        .OrderByDescending(e => J.Text(e, "date")).ThenBy(e => J.Text(e, "name")).ToList();
      if (events.Count == 0) throw new Exception("Encerre um torneio deste jogo para gerar as duas tabelas. O ranking pode ser exportado separadamente na aba Ranking mensal.");
      using (var dialog = new EditDialog("Postagens — torneio do dia + ranking mensal", 760, 390)) {
        dialog.ReadOnlyText("Duas tabelas prontas para divulgação", "Escolha o torneio encerrado. Serão geradas a tabela completa do evento e a do ranking mensal do mesmo jogo e mês.\r\nDatas anteriores também podem ser selecionadas. Cada imagem terá a logo Avalon e o nome da loja.", 100);
        int index = events.FindIndex(e => J.Text(e, "id") == eventId);
        dialog.Select("event", "Torneio e data", events.Select(e => J.Text(e, "date") + " · " + J.Text(e, "name")).ToArray(), Math.Max(0, index));
        dialog.ConfirmText("Gerar imagens PNG");
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        await SavePublication(await Call("publication-data", "id", J.Text(events[dialog.Choice("event")], "id")));
      }
    }
    async Task GenerateRankingPublication() {
      await SavePublication(await Call("ranking-publication-data"));
    }
    async Task SavePublication(Dictionary<string, object> data) {
      var publicationEvent = J.Obj(data, "event");
      string root = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
      if (string.IsNullOrEmpty(root)) root = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
      string name = string.Concat(J.Text(publicationEvent, "name").Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c)).Trim().TrimEnd('.');
      if (name.Length > 45) name = name.Substring(0, 45);
      string folder = Path.Combine(root, "Avalon", "Publicacoes", J.Text(publicationEvent, "date") + "-" + name + "-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + "-" + Guid.NewGuid().ToString("N").Substring(0,6));
      var files = await Task.Run(() => SocialImages.Export(data, folder));
      using (var dialog = new EditDialog("Imagens prontas para divulgação", 850, 550)) {
        dialog.Preview(files.Count + " imagens PNG geradas em 1440 × 1800 pixels.\r\n\r\nPasta: " + folder + "\r\n\r\n" + string.Join("\r\n", files.Select(Path.GetFileName)) + "\r\n\r\nA classificação completa é dividida em páginas de até 15 participantes.\r\n" + (J.Bool(data,"monthlyOnly") ? "Ranking do jogo e mês selecionados na tela." : "Ranking do mesmo jogo e mês do torneio escolhido.") + "\r\nAs imagens ficam no computador, prontas para compartilhar.");
        var open = new ModernButton { Text = "Abrir pasta das imagens", Width = 220, Height = 38, Dock = DockStyle.Top };
        open.Click += (s, e) => System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(folder) { UseShellExecute = true });
        dialog.Controls.Add(open); dialog.Controls.SetChildIndex(open, dialog.Controls.Count - 1); dialog.ShowDialog(this);
      }
    }
    async Task NewEvent() {
      var gameConfig = J.Obj(J.Obj(await backend.Call(J.Map("command", "info")), "games"), Game());
      string[] formats = ((object[])gameConfig["formats"]).Select(x => Convert.ToString(x)).ToArray();
      bool extended = games.SelectedIndex >= 5;
      using (var d = new EditDialog("Novo torneio — " + games.Text, 760, 820)) {
        d.Select("format", "Formato individual 1×1", formats);
        if (extended) {
          d.ReadOnlyText("Perfil do jogo", Game() == "magic" ? "Bo3 · OMW%, GWP%, OGW% (piso 33%). Suíço 50 min; corte recomendado 90 min; final sem limite. Informe o plano anunciado do evento." : Game() == "riftbound" ? "Bo3 · Suíço recomendado 60 min; corte sem tempo. Ordem OMW%, GWP%, OGW%. A convenção numérica abaixo deve constar no regulamento anunciado." : "Suíço Bo1 30 min + 5 extras; corte Bo3 60 min + 10; final sem limite. Desempates MW% (sem byes), OMW%, piso 33%.", 95);
          d.Input("rules", "Regulamento anunciado do evento (obrigatório)");
        }
        if (Game() == "riftbound") d.Select("percentages", "Convenção de percentuais anunciada (o TR não define fórmula/piso)", new[] { "Vitórias / partidas e jogos — sem piso", "Pontos / pontos possíveis — piso 33%" });
        if (Game() == "gundam") d.Select("stop", "Encerramento suíço anunciado", new[] { "Encerrar com único invicto (rodadas variáveis)", "Cumprir todas as rodadas fixas" });
        d.Input("name", "Nome do torneio"); d.Input("location", "Local", stores.Text);
        d.Input("date", "Data (AAAA-MM-DD)", DateTime.Today.ToString("yyyy-MM-dd"));
        d.Number("capacity", "Capacidade", 32, 2048, 0, 4); d.Number("rounds", "Rodadas suíças anunciadas", 5, 20, 0, 1);
        d.Number("minutes", "Minutos por rodada suíça", J.Int(gameConfig, "minutes"), Game() == "gundam" ? 30 : 180, 0, Game() == "magic" ? 40 : Game() == "gundam" ? 30 : 5);
        d.Select("cut", "Modalidade / corte", new[] { "Somente suíço", "Top 2", "Top 4", "Top 8", "Top 16", "Top 32" });
        d.Number("expected", "Jogadores previstos no plano com Top Cut", 32, 2048, 0, 4);
        d.Number("cutMinutes", "Minutos no corte (0 = sem limite)", Game() == "pokemon" ? 75 : Game() == "magic" ? 90 : Game() == "riftbound" ? 0 : Game() == "gundam" ? 60 : 50, 180);
        d.Number("finalMinutes", "Minutos na final (0 = sem limite)", Game() == "pokemon" ? 75 : 0, 180);
        d.Input("reference", "Regulamento anunciado (obrigatório se houver Top Cut)");
        if (d.ShowDialog(this) != DialogResult.OK) return;
        int[] cutSizes = { 0, 2, 4, 8, 16, 32 };
        var result = await Call("create-event", "name", d.Value("name"), "location", d.Value("location"), "date", d.Value("date"), "format", formats[d.Choice("format")], "rulesReference", extended ? d.Value("rules") : "", "percentageModel", Game() == "riftbound" ? (d.Choice("percentages") == 0 ? "wins" : "points33") : "", "stopAtUndefeated", Game() == "gundam" && d.Choice("stop") == 0, "capacity", d.Integer("capacity"), "rounds", d.Integer("rounds"), "minutes", d.Integer("minutes"), "cutSize", cutSizes[d.Choice("cut")], "expectedPlayers", d.Integer("expected"), "cutMinutes", d.Integer("cutMinutes"), "finalMinutes", d.Integer("finalMinutes"), "reference", d.Value("reference"));
        eventId = J.Text(result, "id"); await LoadEvents();
      }
    }
    async Task AddPlayers() {
      RequireEvent(); using (var d = new EditDialog("Adicionar participantes", 600, 430)) {
        d.Input("players", "Uma pessoa por linha: nome | ID do ranking", "", true);
        if (d.ShowDialog(this) != DialogResult.OK) return;
        var players = new List<Dictionary<string, object>>();
        foreach (string line in d.Value("players").Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)) {
          string[] parts = line.Split('|'); players.Add(J.Map("name", parts[0].Trim(), "rankingId", parts.Length > 1 ? parts[1].Trim() : ""));
        }
        if (players.Count == 0) return; await Call("add-players", "players", players); await LoadEvents();
      }
    }
    async Task ManualPair() {
      RequireEvent(); var players = J.Rows(Event(), "players"); if (players.Count == 0) throw new Exception("Cadastre os participantes.");
      using (var d = new EditDialog("Pareamento manual", 550, 440)) {
        string[] names = players.Select(p => J.Text(p, "name") + " · " + J.Text(p, "rankingId")).ToArray();
        d.Number("round", "Rodada", 1, J.Int(Event(), "rounds"), 0, 1); d.Select("a", "Jogador A", names); d.Select("b", "Jogador B", new[] { "Bye (sem adversário)" }.Concat(names).ToArray());
        if (d.ShowDialog(this) != DialogResult.OK) return;
        await Call("manual-pair", "a", J.Text(players[d.Choice("a")], "id"), "b", d.Choice("b") == 0 ? null : J.Text(players[d.Choice("b") - 1], "id"), "round", d.Integer("round")); await LoadEvent();
      }
    }
    async Task Result() {
      RequireEvent(); var m = Selected(matchesGrid); if (m.Count == 0) throw new Exception("Selecione uma mesa.");
      using (var d = new EditDialog("Resultado: " + Player(J.Text(m, "a")) + " × " + Player(J.Text(m, "b")), 700, (Game() == "magic" || Game() == "riftbound") ? 570 : 330)) {
        var codes = new List<string> { "a", "b" }; var labels = new List<string> { "Vitória do jogador A", "Vitória do jogador B" };
        if (Game() == "yugioh") { codes.Add("double"); labels.Add("Derrota dupla"); }
        else if (J.Text(m, "phase") != "cut") { codes.Add("draw"); labels.Add("Empate"); }
        d.Select("result", "Resultado", labels.ToArray());
        if (Game() == "magic" || Game() == "riftbound") {
          d.Number("gamesA", "Jogos vencidos pelo jogador A", J.Int(m,"gamesA"), 2);
          d.Number("gamesB", "Jogos vencidos pelo jogador B", J.Int(m,"gamesB"), 2);
          d.Number("gameDraws", "Jogos empatados (inclua inacabados; Magic ID sem jogos: 3)", J.Int(m,"gameDraws"), 99);
        }
        if (d.ShowDialog(this) != DialogResult.OK) return;
        await Call("result", "round", J.Int(m, "round"), "table", J.Int(m, "table"), "result", codes[d.Choice("result")], "gamesA", (Game() == "magic" || Game() == "riftbound") ? d.Integer("gamesA") : 0, "gamesB", (Game() == "magic" || Game() == "riftbound") ? d.Integer("gamesB") : 0, "gameDraws", (Game() == "magic" || Game() == "riftbound") ? d.Integer("gameDraws") : 0); await LoadEvent();
      }
    }
    async Task OpenCut() {
      RequireEvent(); int size = J.Int(J.Obj(Event(), "cutPlan"), "size"); if (size == 0) throw new Exception("Este torneio não possui corte.");
      using (var d = new EditDialog("Homologar classificados — revise empates e a ordem", 650, 480)) {
        var candidates = J.Rows(detail, "standings").Take(size);
        d.Input("seeds", "Um ID de ranking (ou nome único) por linha, do seed 1 ao " + size, string.Join(Environment.NewLine, candidates.Select(p => J.Text(p, "rankingId") == "" ? J.Text(p, "name") : J.Text(p, "rankingId"))), true);
        d.Input("approval", "Registro da homologação / critério de desempate", "Classificação revisada e homologada pela organização local.");
        if (d.ShowDialog(this) != DialogResult.OK) return;
        var seeds = new List<string>(); var players = J.Rows(Event(), "players");
        foreach (string line in d.Value("seeds").Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)) {
          var found = players.Where(p => string.Equals(J.Text(p, "rankingId"), line.Trim(), StringComparison.OrdinalIgnoreCase) || string.Equals(J.Text(p, "name"), line.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
          if (found.Count != 1) throw new Exception("Identificação ambígua ou inexistente: " + line + ". Use um ID de ranking único."); seeds.Add(J.Text(found[0], "id"));
        }
        await Call("open-cut", "seeds", seeds, "approval", d.Value("approval")); await LoadEvent();
      }
    }
    void BuildRanking() {
      var p = Page("Ranking mensal"); p.Controls.Add(rankingGrid); var bar = Toolbar(p);
      ActionButton(bar, "Atualizar ranking", LoadRanking); ActionButton(bar, "Exportar CSV", () => ExportCsv(rankingGrid, "ranking-mensal"));
      ActionButton(bar, "Gerar imagem do ranking", GenerateRankingPublication);
      ActionButton(bar, "Gerar postagens PNG", GenerateSocialPosts);
      rankingNote.Text = "Ranking por pontos dos torneios encerrados no mês e jogo selecionados. O Top Cut não soma pontos mensais.";
      rankingNote.Dock = DockStyle.Bottom; rankingNote.Height = 48; rankingNote.Padding = new Padding(0, 8, 0, 0); p.Controls.Add(rankingNote);
    }
    async Task LoadRanking() {
      var data = await Call("ranking");
      bool hasMonthlyTitles = Game() == "yugioh" || Game() == "pokemon" || Game() == "onepiece";
      rankingNote.Text = hasMonthlyTitles && !J.Bool(data, "monthFinalized")
        ? "Ranking provisório por pontos. Os títulos mensais serão atribuídos depois que o mês terminar."
        : "Ranking por pontos dos torneios encerrados no mês e jogo selecionados. O Top Cut não soma pontos mensais.";
      Fill(rankingGrid, new[] { "Posição", "Jogador", "ID do ranking", "Pontos", "Torneios", "Vitórias", "Empates", "Derrotas", "Título do mês" }, J.Rows(data, "standings"), r => new object[] {
        J.Int(r, "rank"), J.Text(r, "name"), J.Text(r, "rankingId"), J.Int(r, "points"), J.Int(r, "events"), J.Int(r, "wins"), J.Int(r, "draws"), J.Int(r, "losses"), J.Text(J.Obj(r, "monthlyTitle"), "label") });
    }
    void BuildProducts() {
      var p = Page("Produtos e estoque"); p.Controls.Add(productsGrid);
      var filterBar = Toolbar(p);
      filterBar.Controls.Add(new Label { Text = "Categoria", AutoSize = true, Margin = new Padding(0, 7, 8, 0) });
      filterBar.Controls.Add(productCategory);
      filterBar.Controls.Add(new Label { Text = "Buscar", AutoSize = true, Margin = new Padding(12, 7, 8, 0) });
      filterBar.Controls.Add(productSearch);
      productCategory.SelectedIndexChanged += (s, e) => { if (!refreshingProducts) RenderProducts(); };
      productSearch.TextChanged += (s, e) => RenderProducts();
      var bar = Toolbar(p);
      ActionButton(bar, "Catálogo de produtos", ImportProductCatalog);
      ActionButton(bar, "Cadastrar produto", () => Product(false)); ActionButton(bar, "Editar produto", () => Product(true));
      ActionButton(bar, "Entrada / saída", Stock); ActionButton(bar, "Extrato do produto", () => History("stock", J.Text(Selected(productsGrid), "id")));
      ActionButton(bar, "Exportar CSV", () => ExportCsv(productsGrid, "produtos"));
      ActionButton(bar, "Origem do cadastro", ProductOrigin);
    }
    void BuildCredits() {
      var p = Page("Créditos de clientes"); p.Controls.Add(customersGrid); var bar = Toolbar(p);
      ActionButton(bar, "Cadastrar cliente", () => Customer(false)); ActionButton(bar, "Editar cliente", () => Customer(true));
      ActionButton(bar, "Crédito / utilização", Credit); ActionButton(bar, "Extrato do cliente", () => History("brl", J.Text(Selected(customersGrid), "id")));
      ActionButton(bar, "Exportar CSV", () => ExportCsv(customersGrid, "creditos-clientes"));
      ActionButton(bar, "Divisão do torneio (%)", () => { tabs.SelectedIndex = 4; return Task.FromResult(0); });
    }
    void BuildSystem() {
      var p = Page("Créditos do sistema"); systemBalance.Dock = DockStyle.Top; systemBalance.Height = 55; systemBalance.Font = new Font("Segoe UI", 22, FontStyle.Bold); systemBalance.Padding = new Padding(15, 4, 15, 4);
      var note = new Label { Text = "Créditos em unidades. A divisão abaixo é uma simulação em reais, sem movimentação de saldos.", Dock = DockStyle.Top, Height = 40, Padding = new Padding(15, 8, 15, 0) };
      var allocationHost = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
      allocationHost.Controls.Add(allocation); p.Controls.Add(allocationHost);
      allocation.SaveRequested += () => Run(async () => {
        await Call("save-allocation-settings", "judge", allocation.Judge, "storeShare", allocation.StoreShare, "prize", allocation.Prize, "gross", allocation.Gross);
        allocation.Saved();
      });
      p.Controls.Add(note); p.Controls.Add(systemBalance); var bar = Toolbar(p);
      ActionButton(bar, "Registrar créditos / consumo", SystemCredit); ActionButton(bar, "Extrato completo do sistema", () => History("event", "system"));
    }
    async Task LoadShop() {
      var data = await Call("shop"); productRows = J.Rows(data, "products"); customerRows = J.Rows(data, "customers");
      string selectedCategory = productCategory.Text;
      refreshingProducts = true; productCategory.Items.Clear(); productCategory.Items.Add("Todas as categorias");
      productCategory.Items.AddRange(productRows.Select(p => J.Text(p, "category")).Distinct().OrderBy(x => x).ToArray());
      productCategory.SelectedIndex = Math.Max(0, productCategory.Items.IndexOf(selectedCategory)); refreshingProducts = false;
      RenderProducts();
      Fill(customersGrid, new[] { "Cliente", "Saldo disponível" }, customerRows, c => new object[] { J.Text(c, "name"), Money(J.Int(c, "balance")) });
      var savedAllocation = J.Obj(await Call("allocation-settings"), "settings");
      allocation.SetData(J.Int(savedAllocation, "judge"), J.Int(savedAllocation, "storeShare"), J.Int(savedAllocation, "prize"), J.Int(savedAllocation, "gross"));
      systemBalance.Text = J.Int(J.Obj(data, "system"), "balance").ToString("N0") + " créditos disponíveis";
    }
    void RenderProducts() {
      var rows = productRows.Where(p => (productCategory.SelectedIndex <= 0 || J.Text(p, "category") == productCategory.Text) &&
        (J.Text(p, "name") + " " + J.Text(p, "sku") + " " + J.Text(p, "ean") + " " + J.Text(p, "brand")).IndexOf(productSearch.Text.Trim(), StringComparison.CurrentCultureIgnoreCase) >= 0).ToList();
      Fill(productsGrid, new[] { "SKU", "Produto", "Jogo", "Categoria", "Marca", "EAN / UPC", "Custo", "Venda", "Estoque", "Mínimo", "Situação" }, rows, p => new object[] {
        J.Text(p, "sku"), J.Text(p, "name"), J.Text(p, "game"), J.Text(p, "category"), J.Text(p, "brand"), J.Text(p, "ean"),
        Money(J.Int(p, "cost")), Money(J.Int(p, "price")), J.Int(p, "stock"), J.Int(p, "minimum"),
        !J.Bool(p, "active") ? "Inativo" : J.Int(p, "stock") <= J.Int(p, "minimum") ? "Repor estoque" : "Disponível" });
    }
    async Task ImportProductCatalog() {
      var data = await Call("product-catalog");
      using (var dialog = new ProductCatalogForm(data)) {
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        var result = await Call("import-product-catalog", "ids", dialog.SelectedIds);
        await LoadShop();
        MessageBox.Show(this, J.Int(result, "added") + " produtos adicionados; " + J.Int(result, "skipped") + " já cadastrados.\n\nOs novos cadastros estão inativos. Edite preço e custo, registre a entrada real de estoque e ative os produtos.", "Catálogo importado");
      }
    }
    Task ProductOrigin() {
      var product = Selected(productsGrid); var p = J.Obj(product, "catalogData");
      if (p.Count == 0) throw new Exception("Selecione um produto importado do catálogo para consultar sua origem.");
      using (var d = new EditDialog("Origem: " + J.Text(product, "name"), 800, 580)) {
        d.Preview(J.Text(p, "sourceName") + "\r\nConsulta: " + J.Text(p, "checked") + "\r\n" + J.Text(p, "source") +
          "\r\n\r\n" + J.Text(p, "availability") + "\r\n" + string.Join("\r\n", J.Obj(p, "regions").Select(x => x.Key + ": " + x.Value).ToArray()) +
          "\r\n\r\n" + J.Text(p, "notes") + "\r\n\r\nCompra no fornecedor (não altera a unidade do estoque):\r\n" +
          string.Join("\r\n", J.Rows(p, "supplierOffers").Select(x => J.Text(x, "code") + " " + J.Text(x, "pack") + " " + J.Text(x, "Value")).ToArray()));
        d.ConfirmText("Fechar"); d.ShowDialog(this);
      }
      return Task.FromResult(0);
    }
    async Task Product(bool edit) {
      var p = edit ? Selected(productsGrid) : J.Map("id", Guid.NewGuid().ToString(), "revision", 0, "active", true, "game", Game());
      if (edit && p.Count == 0) throw new Exception("Selecione um produto.");
      using (var d = new EditDialog(edit ? "Editar produto" : "Cadastrar produto", 590, 690)) {
        d.Input("name", "Nome", J.Text(p, "name")); d.Input("sku", "SKU / código único", J.Text(p, "sku"));
        string[] ids = gameIds.Concat(new[] { "other" }).ToArray(); d.Select("game", "Jogo", gameNames.Concat(new[] { "Outros / acessórios" }).ToArray(), Math.Max(0, Array.IndexOf(ids, J.Text(p, "game"))));
        d.Input("category", "Categoria", edit ? J.Text(p, "category") : "Booster");
        d.Number("cost", "Custo (R$)", J.Int(p, "cost") / 100m, 10000000, 2); d.Number("price", "Preço (R$)", J.Int(p, "price") / 100m, 10000000, 2);
        d.Number("minimum", "Estoque mínimo", J.Int(p, "minimum"), 1000000); d.Select("active", "Situação", new[] { "Ativo", "Inativo" }, J.Bool(p, "active") ? 0 : 1);
        if (d.ShowDialog(this) != DialogResult.OK) return;
        await Call("shop", "body", J.Map("action", "save-product", "id", J.Text(p, "id"), "revision", J.Int(p, "revision"), "name", d.Value("name"), "sku", d.Value("sku"), "game", ids[d.Choice("game")], "category", d.Value("category"), "cost", d.Cents("cost"), "price", d.Cents("price"), "minimum", d.Integer("minimum"), "active", d.Choice("active") == 0)); await LoadShop();
      }
    }
    async Task Stock() {
      var p = Selected(productsGrid); if (p.Count == 0) throw new Exception("Selecione um produto.");
      using (var d = new EditDialog("Estoque: " + J.Text(p, "name"), 550, 440)) {
        d.Select("direction", "Operação", new[] { "Entrada / devolução", "Saída / venda / perda" }); d.Number("amount", "Quantidade", 1, 1000000000, 0, 1); d.Input("reason", "Motivo / referência");
        if (d.ShowDialog(this) != DialogResult.OK) return;
        await Call("shop", "body", J.Map("action", "stock", "entity", J.Text(p, "id"), "delta", d.Integer("amount") * (d.Choice("direction") == 0 ? 1 : -1), "reason", d.Value("reason"), "requestId", Guid.NewGuid().ToString())); await LoadShop();
      }
    }
    async Task Customer(bool edit) {
      var c = edit ? Selected(customersGrid) : J.Map("id", Guid.NewGuid().ToString(), "revision", 0);
      if (edit && c.Count == 0) throw new Exception("Selecione um cliente.");
      using (var d = new EditDialog("Cadastro de cliente local", 520, 290)) {
        d.Input("name", "Nome do cliente", J.Text(c, "name")); if (d.ShowDialog(this) != DialogResult.OK) return;
        await Call("shop", "body", J.Map("action", "save-customer", "id", J.Text(c, "id"), "revision", J.Int(c, "revision"), "name", d.Value("name"), "user", "")); await LoadShop();
      }
    }
    async Task Credit() {
      var c = Selected(customersGrid); if (c.Count == 0) throw new Exception("Selecione um cliente.");
      using (var d = new EditDialog("Créditos: " + J.Text(c, "name"), 550, 440)) {
        d.Select("direction", "Operação", new[] { "Adicionar crédito / estorno", "Utilizar crédito / saída" }); d.Number("amount", "Valor (R$)", 0, 10000000, 2, .01m); d.Input("reason", "Motivo / referência");
        if (d.ShowDialog(this) != DialogResult.OK) return;
        await Call("shop", "body", J.Map("action", "credit", "unit", "brl", "entity", J.Text(c, "id"), "delta", d.Cents("amount") * (d.Choice("direction") == 0 ? 1 : -1), "reason", d.Value("reason"), "requestId", Guid.NewGuid().ToString())); await LoadShop();
      }
    }
    async Task SystemCredit() {
      using (var d = new EditDialog("Créditos do sistema", 550, 440)) {
        d.Select("direction", "Operação", new[] { "Adicionar / estornar", "Registrar consumo" }); d.Number("amount", "Quantidade", 1, 1000000000, 0, 1); d.Input("reason", "Motivo / referência");
        if (d.ShowDialog(this) != DialogResult.OK) return;
        await Call("shop", "body", J.Map("action", "credit", "unit", "event", "delta", d.Integer("amount") * (d.Choice("direction") == 0 ? 1 : -1), "reason", d.Value("reason"), "requestId", Guid.NewGuid().ToString())); await LoadShop();
      }
    }
    async Task History(string unit, string entity) {
      if (entity == "") throw new Exception("Selecione um cadastro para consultar o extrato.");
      var data = await Call("shop", "query", "&unit=" + unit + "&entity=" + Uri.EscapeDataString(entity)); int page = 0;
      using (var dialog = new Form { Text = "Extrato de movimentações", Size = new Size(1050, 600), StartPosition = FormStartPosition.CenterParent, Font = Font }) {
        var grid = Grid(); dialog.Controls.Add(grid); var bar = Toolbar(dialog); var label = new Label { AutoSize = true, Margin = new Padding(10) }; bar.Controls.Add(label);
        Action render = () => { Fill(grid, new[] { "Data", "Variação", "Motivo", "Referência" }, J.Rows(data, "movements"), m => new object[] { DateTime.Parse(J.Text(m, "created")).ToLocalTime().ToString("dd/MM/yyyy HH:mm"), unit == "brl" ? Money(J.Int(m, "delta")) : J.Text(m, "delta"), J.Text(m, "reason"), J.Text(m, "id") }); label.Text = "Página " + (page + 1) + " · " + J.Int(data, "total") + " lançamentos"; };
        var prev = new Button { Text = "Anterior", AutoSize = true }; var next = new Button { Text = "Próxima", AutoSize = true }; bar.Controls.Add(prev); bar.Controls.Add(next);
        bool fetching = false;
        Func<int, Task> move = async direction => { if (fetching || page + direction < 0 || (direction > 0 && (page + 1) * 50 >= J.Int(data, "total"))) return; fetching = true; prev.Enabled = next.Enabled = false; try { int target = page + direction; data = await Call("shop", "query", "&unit=" + unit + "&entity=" + Uri.EscapeDataString(entity) + "&page=" + target); page = target; render(); } catch (Exception e) { MessageBox.Show(dialog, e.Message); } finally { fetching = false; prev.Enabled = next.Enabled = true; } };
        prev.Click += async (s, e) => await move(-1); next.Click += async (s, e) => await move(1); render(); dialog.ShowDialog(this);
      }
    }
    async Task NewStore() {
      using (var d = new EditDialog("Criar loja", 500, 290)) { d.Input("name", "Nome da loja"); if (d.ShowDialog(this) != DialogResult.OK) return; await backend.Call(J.Map("command", "create-store", "name", d.Value("name"))); await Initialize(); }
    }
    async Task EditStore() {
      var data = await Call("league"); var s = J.Obj(data, "store"); var sub = J.Obj(s, "subscription");
      using (var d = new EditDialog("Configurações da loja", 570, 470)) {
        d.Input("name", "Nome", J.Text(s, "name")); d.Input("address", "Endereço", J.Text(s, "address")); d.Number("monthly", "Orçamento mensal do software (R$)", J.Int(sub, "monthlyCents") / 100m, 10000, 2);
        if (d.ShowDialog(this) != DialogResult.OK) return;
        var body = J.Map("action", "save-store", "name", d.Value("name"), "address", d.Value("address"), "description", J.Text(s, "description"), "brandColor", "#142b35", "published", false, "attendancePoints", J.Int(s, "attendancePoints"), "firstVisitBonus", J.Int(s, "firstVisitBonus"), "rewards", J.Rows(s, "rewards"), "monthlyCents", d.Cents("monthly"), "eventCredits", J.Int(sub, "eventCredits"), "revision", J.Int(s, "revision"));
        await Call("league", "body", body); await Initialize();
      }
    }
    async Task Backup() {
      using (var d = new SaveFileDialog { Title = "Salvar backup completo", Filter = "Banco SQLite|*.sqlite", FileName = "Avalon-backup-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".sqlite", OverwritePrompt = true }) {
        if (d.ShowDialog(this) != DialogResult.OK) return; await Call("backup", "path", d.FileName);
      }
    }
    async Task Restore() {
      using (var d = new OpenFileDialog { Title = "Restaurar backup completo", Filter = "Banco SQLite|*.sqlite" }) {
        if (d.ShowDialog(this) != DialogResult.OK) return;
        if (MessageBox.Show(this, "Substituir os dados locais pelo backup selecionado? Será preservada uma cópia do banco atual. O aplicativo será reiniciado.", "Restaurar backup", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
        await Call("restore", "path", d.FileName); busy = false; Application.Restart();
      }
    }
    int ImportPoints(bool json) {
      using (var dialog = new EditDialog("Pontuação do arquivo importado", 650, 290)) {
        dialog.Select("points", "Pontos no ranking mensal — não altera a classificação do evento", new[] {
          json ? "Manter pontuação do arquivo (padrão: 1x)" : "Normal — 1x",
          "Dobrar pontos mensais — 2x (vitória 6; empate 2; derrota 0)"
        });
        return dialog.ShowDialog(this) == DialogResult.OK ? dialog.Choice("points") + 1 : 0;
      }
    }
    async Task ImportTdf() {
      using (var file = new OpenFileDialog { Title = "Importar torneio completo TDF / XML", Filter = "Torneio XML|*.tdf;*.xml|Todos os arquivos|*.*" }) {
        if (file.ShowDialog(this) != DialogResult.OK) return;
        var tree = TdfXml.Read(file.FileName);
        if (J.Text(tree, "name") == "tournament" && J.Text(J.Obj(tree, "attrs"), "gametype") == "TRADING_CARD_GAME" && games.SelectedIndex != 1) await SelectGame(1);
        int points = ImportPoints(false); if (points == 0) return;
        var preview = await Call("preview-tdf", "tree", tree, "doublePoints", points == 2);
        using (var dialog = new EditDialog("Conferir importação — " + Path.GetFileName(file.FileName), 850, 700)) {
          dialog.Preview(J.Text(preview, "preview"));
          if (dialog.ShowDialog(this) != DialogResult.OK) return;
        }
        var result = await Call("import-tdf", "tree", tree, "doublePoints", points == 2);
        timer.Stop(); seconds = 0; Clock();
        eventId = J.Text(result, "id"); await LoadEvents(); await LoadRanking(); tabs.SelectedIndex = 0;
        gameSelection.Visible = false; filters.Visible = tabs.Visible = true;
        MessageBox.Show(this, J.Int(result, "imported") == 1
          ? "Torneio completo importado. Participantes, partidas e resultados foram salvos."
          : "O torneio já existe nesta loja. Nenhum dado foi substituído.", "Importação TDF");
      }
    }
    async Task ImportEvents() {
      using (var d = new OpenFileDialog { Title = "Importar torneios exportados pelo Avalon", Filter = "Backup de torneios|*.json" }) {
        if (d.ShowDialog(this) != DialogResult.OK) return;
        if (new FileInfo(d.FileName).Length > 20000000) throw new Exception("O arquivo ultrapassa 20 MB.");
        int points = ImportPoints(true); if (points == 0) return;
        var result = await Call("import-events", "json", File.ReadAllText(d.FileName), "doublePoints", points == 2); await ReloadAll();
        MessageBox.Show(this, J.Int(result, "imported") + " torneios importados. " + J.Int(result, "skipped") + " já existentes foram preservados.", "Importação concluída");
      }
    }
    async Task ExportEvents() {
      var data = await Call("export-events"); using (var d = new SaveFileDialog { Filter = "Backup de torneios|*.json", FileName = "Avalon-torneios.json" }) {
        if (d.ShowDialog(this) == DialogResult.OK) File.WriteAllText(d.FileName, new JavaScriptSerializer { MaxJsonLength = 16000000 }.Serialize(data), System.Text.Encoding.UTF8);
      }
    }
    Task ExportCsv(DataGridView grid, string name) {
      using (var d = new SaveFileDialog { Filter = "CSV|*.csv", FileName = "Avalon-" + name + ".csv" }) {
        if (d.ShowDialog(this) != DialogResult.OK) return Task.FromResult(0);
        Func<object, string> cell = value => { string text = Convert.ToString(value), trimmed = text.TrimStart(); if (trimmed.Length > 0 && "=+-@".IndexOf(trimmed[0]) >= 0) text = "'" + text; return "\"" + text.Replace("\"", "\"\"") + "\""; };
        var lines = new List<string> { string.Join(";", grid.Columns.Cast<DataGridViewColumn>().Select(c => cell(c.HeaderText))) };
        foreach (DataGridViewRow row in grid.Rows) lines.Add(string.Join(";", row.Cells.Cast<DataGridViewCell>().Select(c => cell(c.Value)))); File.WriteAllLines(d.FileName, lines, System.Text.Encoding.UTF8);
      } return Task.FromResult(0);
    }
    void BuildHelp() {
      var p = Page("Sobre e dados locais");
      var text = new TextBox { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, BorderStyle = BorderStyle.None, ScrollBars = ScrollBars.Vertical,
        Text = "AVALON TOURNAMENT STORE MANAGER — WINDOWS LOCAL 2.24\r\n\r\nGestão local nativa Windows Forms. Área do jogador online integrada com Microsoft WebView2.\r\nBanco SQLite local: " + database + "\r\n\r\nTorneios dos oito jogos, pareamento manual, suíço automático nos perfis habilitados, Top Cut homologado e ranking mensal por pontos.\r\n\r\nProdutos, entradas e saídas de estoque, clientes, créditos em reais e créditos de uso do sistema com extrato. Estoque e crédito são movimentados separadamente; o programa não processa pagamentos.\r\n\r\nEsta edição mantém os dados no computador e oferece conexão HTTPS opcional ao Avalon Cloud, com envio e recebimento manuais por loja. O painel web e seu banco precisam estar configurados. A área do jogador consulta o site Avalon e atualiza a cada minuto enquanto aberta. A transferência da loja local continua manual.\r\n\r\nUse Arquivo > Backup completo para salvar lojas, torneios, produtos e saldos. O JSON de torneios não contém o estoque nem as carteiras.\r\n\r\nOs regulamentos e planos de corte precisam ser conferidos pela organização antes do evento. A geração automática de Yu-Gi-Oh! está habilitada no perfil Suíço + Top Cut; no suíço simples use pareamentos manuais.\r\n\r\nO fechamento do mês depende dos torneios estarem encerrados. O ranking não calcula Elo. Derrota dupla somente para Yu-Gi-Oh!.\r\n\r\nProjeto independente, sem afiliação com os fabricantes." };
      p.Controls.Add(text);
    }
    public async Task CaptureVerification(string folder) {
      // Janela nova verificada com o mesmo catálogo entregue no instalador.
      using (var dialog = new ProductCatalogForm(await Call("product-catalog"))) {
        dialog.StartPosition = FormStartPosition.Manual; dialog.Location = Location; dialog.ShowInTaskbar = false;
        dialog.Show(this); dialog.PerformLayout();
        using (var image = new Bitmap(dialog.Width, dialog.Height)) {
          dialog.DrawToBitmap(image, new Rectangle(0, 0, image.Width, image.Height));
          image.Save(Path.Combine(folder, "native-product-catalog.png"));
        }
        dialog.Close();
      }
      ShowGameSelection(); PerformLayout();
      using (var image = new Bitmap(Width, Height)) { DrawToBitmap(image, new Rectangle(0, 0, Width, Height)); image.Save(Path.Combine(folder, "native-games-light.png")); }
      dark = true; ApplyTheme(); PerformLayout();
      using (var image = new Bitmap(Width, Height)) { DrawToBitmap(image, new Rectangle(0, 0, Width, Height)); image.Save(Path.Combine(folder, "native-games-dark.png")); }
      dark = false; ApplyTheme();
      for (int gameIndex = 0; gameIndex < gameIds.Length; gameIndex++) {
        await SelectGame(gameIndex);
        if (Game() != gameIds[gameIndex] || gameSelection.Visible || !tabs.Visible) throw new Exception("Falha na seleção do jogo " + gameIds[gameIndex]);
      }
      await SelectGame(0);
      if (eventsGrid.Rows.Count > 0) { eventId = J.Text((Dictionary<string, object>)eventsGrid.Rows[0].Tag, "id"); await LoadEvent(); }
      eventTabs.SelectedIndex = 2; seconds = 50 * 60; Clock();
      foreach (bool timerDark in new[] { false, true }) {
        dark = timerDark; ApplyTheme(); PerformLayout();
        using (var image = new Bitmap(Width, Height)) {
          DrawToBitmap(image, new Rectangle(0, 0, Width, Height));
          image.Save(Path.Combine(folder, timerDark ? "native-timer-dark.png" : "native-timer-light.png"));
        }
      }
      dark = false; seconds = 0; Clock(); ApplyTheme();
      for (int i = 0; i < tabs.TabPages.Count; i++) {
        tabs.SelectedIndex = i; PerformLayout();
        using (var image = new Bitmap(Width, Height)) { DrawToBitmap(image, new Rectangle(0, 0, Width, Height)); image.Save(Path.Combine(folder, "native-tab-" + i + ".png")); }
      }
      tabs.SelectedIndex = 2; dark = true; ApplyTheme(); PerformLayout();
      using (var image = new Bitmap(Width, Height)) { DrawToBitmap(image, new Rectangle(0, 0, Width, Height)); image.Save(Path.Combine(folder, "native-dark.png")); }
      await SelectGame(1);
      var tree = TdfXml.Read(Path.Combine(folder, "torneio-completo.tdf"));
      var preview = await Call("preview-tdf", "tree", tree);
      using (var dialog = new EditDialog("Conferir importação TDF — dados de exemplo", 850, 700)) {
        dialog.Preview(J.Text(preview, "preview"));
        dialog.StartPosition = FormStartPosition.Manual; dialog.Location = Location;
        dialog.ShowInTaskbar = false; dialog.Show(this); dialog.PerformLayout();
        using (var image = new Bitmap(dialog.Width, dialog.Height)) {
          dialog.DrawToBitmap(image, new Rectangle(0, 0, dialog.Width, dialog.Height));
          image.Save(Path.Combine(folder, "native-tdf-preview.png"));
        }
        dialog.Close();
      }
      var previousTheme=Appearance.Current;
      var qaTheme=AppearanceTheme.Default(true);qaTheme.Name="Violeta de teste";qaTheme.Accent=Color.FromArgb(167,139,250);qaTheme.NavigationWidth=230;qaTheme.Radius=22;qaTheme.FontSize=11;
      Appearance.Current=qaTheme;dark=true;ApplyTheme();ShowGameSelection();PerformLayout();
      using(var image=new Bitmap(Width,Height)){DrawToBitmap(image,new Rectangle(0,0,Width,Height));image.Save(Path.Combine(folder,"native-gemini-theme.png"));}
      Appearance.Current=previousTheme;dark=false;ApplyTheme();
    }
    void ApplyTheme() {
      var palette=Appearance.Get(dark);
      Color bg=palette.Background,surface=palette.Surface,ink=palette.Text;
      Font=new Font(palette.FontFamily,palette.FontSize);
      Action<Control> apply = null;
      apply = control => {
        control.BackColor = control is TextBox || control is DataGridView || control is ComboBox ? surface : bg; control.ForeColor = ink;
        var modern = control as ModernButton; if (modern != null) { modern.Dark = dark; modern.Invalidate(); }
        var button = control as Button; if (button != null) { button.BackColor = palette.Accent; button.ForeColor = palette.AccentText; }
        var grid = control as DataGridView;
        if (grid != null) {
          grid.BackgroundColor = surface; grid.DefaultCellStyle.BackColor = surface; grid.DefaultCellStyle.ForeColor = ink;
          grid.DefaultCellStyle.SelectionBackColor = palette.Accent; grid.DefaultCellStyle.SelectionForeColor = palette.AccentText;
          grid.ColumnHeadersDefaultCellStyle.BackColor = bg; grid.ColumnHeadersDefaultCellStyle.ForeColor = ink; grid.EnableHeadersVisualStyles = false; grid.GridColor = palette.Border;
          grid.AlternatingRowsDefaultCellStyle.BackColor = bg;
          grid.ColumnHeadersDefaultCellStyle.Font = new Font(palette.FontFamily,palette.FontSize,FontStyle.Bold);
          grid.ColumnHeadersDefaultCellStyle.Padding = new Padding(10, 0, 0, 0);
          grid.ColumnHeadersDefaultCellStyle.SelectionForeColor = ink;
          grid.ColumnHeadersDefaultCellStyle.SelectionBackColor = bg;
          foreach (DataGridViewColumn column in grid.Columns) { column.HeaderCell.Style.BackColor = bg; column.HeaderCell.Style.ForeColor = ink; column.HeaderCell.Style.SelectionForeColor = ink; column.HeaderCell.Style.SelectionBackColor = bg; }
        }
        foreach (Control child in control.Controls) apply(child);
      }; apply(this);
      gameSelection.SetTheme(dark); tabs.SetTheme(dark);
      foreach (ToolStripMenuItem item in menu.Items) { item.ForeColor = ink; foreach (ToolStripItem child in item.DropDownItems) { child.BackColor = surface; child.ForeColor = ink; } }
    }
  }
}
