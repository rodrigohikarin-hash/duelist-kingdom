using System;
using System.Collections.ObjectModel;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace AvalonDesktop {
  // Componentes visuais compartilhados; as regras e o banco continuam nos serviços.
  public class ModernButton : Button {
    public AppearanceTheme PreviewTheme;
    public bool Primary, Selected, Dark;
    bool hover;
    public ModernButton() {
      FlatStyle = FlatStyle.Flat; FlatAppearance.BorderSize = 0;
      Padding = new Padding(12, 5, 12, 5); Cursor = Cursors.Hand;
      SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
    }
    protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnPaint(PaintEventArgs e) {
      var palette=PreviewTheme??Appearance.Get(Dark);
      Color gold=palette.Accent,surface=palette.Surface;
      Color fill=Primary||Selected?gold:hover?palette.Background:surface;
      Color ink=Primary||Selected?palette.AccentText:palette.Text;
      e.Graphics.Clear(Parent == null ? surface : Parent.BackColor);
      e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
      var rect = new Rectangle(1, 1, Width - 3, Height - 3);
      using (var path = new GraphicsPath()) {
        int r=Math.Min(palette.Radius,Math.Max(2,Math.Min(Width,Height)-4));
        path.AddArc(rect.Left, rect.Top, r, r, 180, 90);
        path.AddArc(rect.Right-r, rect.Top, r, r, 270, 90);
        path.AddArc(rect.Right-r, rect.Bottom-r, r, r, 0, 90);
        path.AddArc(rect.Left, rect.Bottom-r, r, r, 90, 90); path.CloseFigure();
        using (var brush = new SolidBrush(fill)) e.Graphics.FillPath(brush, path);
        using (var pen = new Pen(palette.Border)) e.Graphics.DrawPath(pen, path);
      }
      TextRenderer.DrawText(e.Graphics, Text, Font, rect, Enabled ? ink : SystemColors.GrayText,
        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
      if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(e.Graphics, Rectangle.Inflate(rect, -5, -5), ink, fill);
    }
  }

  // A coleção mantém a navegação independente dos controladores de cada página.
  public sealed class ModernWorkspace : UserControl {
    public sealed class Pages : Collection<Panel> {
      readonly ModernWorkspace owner;
      public Pages(ModernWorkspace value) { owner = value; }
      protected override void InsertItem(int index, Panel page) { base.InsertItem(index, page); owner.AddPage(page, index); }
    }
    readonly Panel sidebar = new Panel(), content = new Panel();
    readonly FlowLayoutPanel navigation = new FlowLayoutPanel();
    readonly Label title = new Label(), subtitle = new Label();
    readonly string[] descriptions = {
      "Organize inscrições, rodadas e resultados em um só lugar.",
      "Acompanhe a classificação e os destaques de cada mês.",
      "Mantenha seu catálogo e as movimentações de estoque em dia.",
      "Consulte clientes, saldos e o histórico de créditos.",
      "Gerencie créditos e planeje a divisão entre juiz, loja e premiação.",
      "Informações do aplicativo e cuidados com seus dados locais."
    };
    int selected = -1;
    public Pages TabPages { get; private set; }
    public int SelectedIndex {
      get { return selected; }
      set {
        if (value < 0 || value >= TabPages.Count) return;
        selected = value;
        for (int i = 0; i < TabPages.Count; i++) {
          TabPages[i].Visible = i == value;
          var button = (ModernButton)navigation.Controls[i]; button.Selected = i == value; button.Invalidate();
        }
        title.Text = TabPages[value].Text; subtitle.Text = descriptions[value];
      }
    }
    public ModernWorkspace() {
      TabPages = new Pages(this);
      sidebar.Dock = DockStyle.Left; sidebar.Width = 205; sidebar.Padding = new Padding(16, 22, 16, 16);
      var label = new Label { Text = "ESPAÇO DA LOJA", Dock = DockStyle.Top, Height = 34,
        Font = new Font("Segoe UI", 9, FontStyle.Bold) };
      navigation.Dock = DockStyle.Fill; navigation.FlowDirection = FlowDirection.TopDown; navigation.WrapContents = false;
      var note = new Label { Text = "AVALON LOCAL\nSeus dados neste computador", Dock = DockStyle.Bottom, Height = 55,
        Font = new Font("Segoe UI", 9), Padding = new Padding(0, 10, 0, 0) };
      sidebar.Controls.Add(navigation); sidebar.Controls.Add(note); sidebar.Controls.Add(label);
      content.Dock = DockStyle.Fill; content.Padding = new Padding(12, 0, 12, 12);
      var header = new Panel { Dock = DockStyle.Top, Height = 85, Padding = new Padding(22, 12, 12, 8) };
      title.Dock = DockStyle.Top; title.Height = 35; title.Font = new Font("Segoe UI", 20, FontStyle.Bold);
      subtitle.Dock = DockStyle.Fill; subtitle.Font = new Font("Segoe UI", 10);
      header.Controls.Add(subtitle); header.Controls.Add(title);
      var main = new Panel { Dock = DockStyle.Fill }; main.Controls.Add(content); main.Controls.Add(header);
      Controls.Add(main); Controls.Add(sidebar);
    }
    void AddPage(Panel page, int index) {
      page.Dock = DockStyle.Fill; content.Controls.Add(page);
      var button = new ModernButton { Text = page.Text, Width = 172, Height = 46,
        Margin = new Padding(0, 0, 0, 9), AccessibleName = page.Text };
      button.Click += (s, e) => SelectedIndex = index;
      navigation.Controls.Add(button); SelectedIndex = selected < 0 ? 0 : selected;
    }
    public void SetTheme(bool dark) {
      var palette=Appearance.Get(dark);sidebar.BackColor=palette.Sidebar;sidebar.Width=palette.NavigationWidth;
      foreach (Control child in sidebar.Controls) child.BackColor = sidebar.BackColor;
      foreach (ModernButton button in navigation.Controls) { button.Dark = dark;button.Width=palette.NavigationWidth-33;button.Font=new Font(palette.FontFamily,palette.FontSize); button.Invalidate(); }
    }
  }
}
