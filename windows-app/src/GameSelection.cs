using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Windows.Forms;

namespace AvalonDesktop {
  // A seleção usa os mesmos desenhos do site, convertidos para PNG no pacote.
  // Os cartões continuam sendo botões nativos, acessíveis por mouse e teclado.
  public sealed class GameSelection : UserControl {
    readonly Label title = new Label(), subtitle = new Label(), footer = new Label();
    readonly GameCard[] cards = new GameCard[8];
    public event Action<int> GameChosen;
    public GameSelection() {
      Dock = DockStyle.Fill; Padding = new Padding(36, 30, 36, 24);
      var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4 };
      layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
      layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 70));
      layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 48));
      layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
      layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 54));
      title.Text = "Escolha seu jogo"; title.Font = new Font("Segoe UI", 28, FontStyle.Bold);
      title.Dock = DockStyle.Fill; title.TextAlign = ContentAlignment.MiddleCenter;
      subtitle.Text = "Organize torneios e acompanhe a temporada da sua comunidade.";
      subtitle.Font = new Font("Segoe UI", 12); subtitle.Dock = DockStyle.Fill; subtitle.TextAlign = ContentAlignment.TopCenter;
      footer.Text = "Oito jogos. Uma comunidade. Uma nova temporada.";
      footer.Dock = DockStyle.Fill; footer.TextAlign = ContentAlignment.BottomCenter;
      var choices = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 4, RowCount = 2 };
      choices.RowStyles.Add(new RowStyle(SizeType.Percent, 50)); choices.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
      for (int column = 0; column < 4; column++) choices.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 25));
      var scroll = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
      choices.Dock = DockStyle.Top; choices.Height = 470; scroll.Controls.Add(choices);
      scroll.Resize += (s,e) => choices.Height = Math.Max(470, scroll.ClientSize.Height);
      string[] ids = { "yugioh", "pokemon", "onepiece", "lorcana", "digimon", "magic", "riftbound", "gundam" };
      string[] names = { "Yu-Gi-Oh!", "Pokémon", "One Piece", "Lorcana", "Digimon", "Magic: The Gathering", "Riftbound", "Gundam Card Game" };
      string[] descriptions = { "O caminho até Rei dos Duelistas", "Sua jornada até Campeão da Liga", "Rumo ao título de Rei dos Piratas", "Uma nova história em cada partida", "Evolua a cada torneio", "Conjure sua próxima vitória", "Domine os campos da Fenda", "Prepare seu Mobile Suit" };
      for (int i = 0; i < cards.Length; i++) {
        int selected = i;
        cards[i] = new GameCard(ids[i], names[i], descriptions[i]);
        cards[i].Dock = DockStyle.Fill; cards[i].Margin = new Padding(6, 8, 6, 8);
        cards[i].Click += (s, e) => { if (GameChosen != null) GameChosen(selected); };
        choices.Controls.Add(cards[i], i % 4, i / 4);
      }
      layout.Controls.Add(title, 0, 0); layout.Controls.Add(subtitle, 0, 1);
      layout.Controls.Add(scroll, 0, 2); layout.Controls.Add(footer, 0, 3);
      Controls.Add(layout); SetTheme(false);
    }
    public void SetTheme(bool dark) {
      var palette=Appearance.Get(dark);BackColor=palette.Background;ForeColor=palette.Text;
      title.ForeColor = ForeColor;
      subtitle.ForeColor=footer.ForeColor=palette.Muted;
      title.Font=new Font(palette.FontFamily,28,FontStyle.Bold);subtitle.Font=footer.Font=new Font(palette.FontFamily,palette.FontSize);
      foreach (var card in cards) if (card != null) card.SetTheme(dark);
    }
  }

  sealed class GameCard : Button {
    readonly Image character, world;
    readonly bool wideAsset;
    readonly string name, description;
    bool dark, hover;
    public GameCard(string id, string gameName, string gameDescription) {
      name = gameName; description = gameDescription; wideAsset = id == "riftbound";
      Text = "Selecionar " + gameName; AccessibleName = Text;
      AccessibleDescription = gameDescription + ". Abrir gerenciamento de " + gameName + ".";
      AccessibleRole = AccessibleRole.PushButton; UseMnemonic = false; TabStop = true;
      FlatStyle = FlatStyle.Flat; FlatAppearance.BorderSize = 0; Cursor = Cursors.Hand;
      SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
      string assets = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets", "games");
      character = File.Exists(Path.Combine(assets, id + ".png")) ? Image.FromFile(Path.Combine(assets, id + ".png")) : GameEmblems.Create(id);
      world = File.Exists(Path.Combine(assets, id + "-world.png")) ? Image.FromFile(Path.Combine(assets, id + "-world.png")) : GameEmblems.Create(id, true);
      MouseEnter += (s, e) => { hover = true; Invalidate(); };
      MouseLeave += (s, e) => { hover = false; Invalidate(); };
      GotFocus += (s, e) => Invalidate(); LostFocus += (s, e) => Invalidate();
    }
    public void SetTheme(bool value) { dark = value; Invalidate(); }
    static GraphicsPath Rounded(Rectangle r, int radius) {
      var shape = new GraphicsPath(); int d = radius * 2;
      shape.AddArc(r.X, r.Y, d, d, 180, 90); shape.AddArc(r.Right - d, r.Y, d, d, 270, 90);
      shape.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); shape.AddArc(r.X, r.Bottom - d, d, d, 90, 90); shape.CloseFigure(); return shape;
    }
    protected override void OnPaint(PaintEventArgs e) {
      if (Width < 35 || Height < 80) return;
      var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      var palette=Appearance.Get(dark);g.Clear(palette.Background);
      var bounds = new Rectangle(2, 2, Width - 5, Height - 5);
      Color face=palette.Surface,ink=palette.Text,muted=palette.Muted;
      using (var outline = Rounded(bounds,palette.Radius)) {
        using (var brush = new SolidBrush(face)) g.FillPath(brush, outline);
        var state = g.Save(); g.SetClip(outline);
        using (var alpha = new ImageAttributes()) {
          var matrix = new ColorMatrix(); matrix.Matrix33 = dark ? .18f : .14f; alpha.SetColorMatrix(matrix);
          int h = Math.Max(90, Height - 140);
          g.DrawImage(world, new Rectangle(2, 2, Width - 4, h), 0, 0, world.Width, world.Height, GraphicsUnit.Pixel, alpha);
        }
        g.Restore(state);
        using (var border = new Pen(hover||Focused?palette.Accent:palette.Border,hover||Focused?3:1))g.DrawPath(border,outline);
      }
      int imageSpace = Math.Max(65, Height - 134);
      int imageSize = Math.Min(210, Math.Min(Width - 26, imageSpace));
      int y = 8 + Math.Max(0, (imageSpace - imageSize) / 2);
      float maxWidth = wideAsset ? Math.Min(Width - 26, imageSize * 1.7f) : imageSize;
      float ratio = Math.Min(maxWidth / character.Width, (float)imageSize / character.Height);
      int iw = (int)(character.Width * ratio), ih = (int)(character.Height * ratio);
      g.DrawImage(character, (Width - iw) / 2, y, iw, ih);
      using (var font = new Font(palette.FontFamily,palette.FontSize+4,FontStyle.Bold))
        TextRenderer.DrawText(g, name, font, new Rectangle(10, Height - 122, Width - 20, 34), ink, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
      using (var font = new Font(palette.FontFamily,palette.FontSize))
        TextRenderer.DrawText(g, description, font, new Rectangle(14, Height - 84, Width - 28, 46), muted, TextFormatFlags.HorizontalCenter | TextFormatFlags.WordBreak);
      using (var font = new Font(palette.FontFamily,palette.FontSize,FontStyle.Bold))
        TextRenderer.DrawText(g,"SELECIONAR",font,new Rectangle(10,Height-32,Width-20,22),palette.Text,TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
    }
    protected override void Dispose(bool disposing) {
      if (disposing) { character.Dispose(); world.Dispose(); }
      base.Dispose(disposing);
    }
  }
}
