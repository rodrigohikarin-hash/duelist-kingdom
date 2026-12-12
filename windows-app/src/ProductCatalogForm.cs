using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

namespace AvalonDesktop {
  // A seleção altera somente o catálogo da loja depois de confirmar a importação.
  // Os filtros são locais; nenhuma consulta de fornecedor ocorre nesta janela.
  public sealed class ProductCatalogForm : Form {
    readonly List<Dictionary<string, object>> items;
    readonly HashSet<string> selected = new HashSet<string>();
    readonly ComboBox region = Combo(180), family = Combo(180), category = Combo(340);
    readonly TextBox search = new TextBox { Width = 230 };
    readonly DataGridView grid = new DataGridView();
    readonly TextBox details = new TextBox();
    readonly Label count = new Label { AutoSize = true, Margin = new Padding(12, 10, 0, 0) };
    readonly Button confirm = new ModernButton { Text = "Adicionar selecionados", AutoSize = true, Height = 38 };
    bool filling;
    public string[] SelectedIds { get { return selected.ToArray(); } }
    static ComboBox Combo(int width) { return new ComboBox { Width = width, DropDownStyle = ComboBoxStyle.DropDownList }; }
    public ProductCatalogForm(Dictionary<string, object> data) {
      items = J.Rows(data, "items");
      Text = "Catálogo de produtos — consulta " + J.Text(data, "checked");
      Size = new Size(1180, 800); MinimumSize = new Size(940, 650);
      StartPosition = FormStartPosition.CenterParent; Font = new Font("Segoe UI", 10);
      BackColor = Color.FromArgb(233, 240, 242); ForeColor = Color.FromArgb(20, 43, 53);
      var filters = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 96, Padding = new Padding(12), AutoScroll = true };
      region.Items.AddRange(new[] { "Todas as regiões", "Paraná (PR)", "Amazonas (AM)" }); region.SelectedIndex = 0;
      family.Items.AddRange(new[] { "Todas as famílias", "Bebidas", "Pokémon TCG" }); family.SelectedIndex = 0;
      category.Items.Add("Todas as categorias"); category.Items.AddRange(items.Select(p => J.Text(p, "category")).Distinct().OrderBy(x => x).ToArray()); category.SelectedIndex = 0;
      search.Text = "";
      foreach (var pair in new[] { Tuple.Create("Região", (Control)region), Tuple.Create("Família", (Control)family), Tuple.Create("Categoria", (Control)category), Tuple.Create("Buscar nome / EAN", (Control)search) }) {
        var group = new FlowLayoutPanel { Width = pair.Item2.Width + 4, Height = 68, FlowDirection = FlowDirection.TopDown, WrapContents = false };
        group.Controls.Add(new Label { Text = pair.Item1, AutoSize = true }); group.Controls.Add(pair.Item2); filters.Controls.Add(group);
      }
      grid.Dock = DockStyle.Fill; grid.AllowUserToAddRows = grid.AllowUserToDeleteRows = false;
      grid.RowHeadersVisible = false; grid.SelectionMode = DataGridViewSelectionMode.FullRowSelect; grid.MultiSelect = false;
      grid.BackgroundColor = Color.White; grid.BorderStyle = BorderStyle.None;
      grid.RowTemplate.Height = 36; grid.AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill;
      grid.ColumnHeadersHeight = 46; grid.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing;
      grid.Columns.Add(new DataGridViewCheckBoxColumn { Name = "pick", HeaderText = "Adicionar", FillWeight = 40 });
      foreach (string title in new[] { "Produto", "Categoria", "Marca", "EAN / UPC", "Situação regional" })
        grid.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = title, ReadOnly = true, FillWeight = title == "Produto" ? 180 : title == "Situação regional" ? 160 : 100 });
      grid.CurrentCellDirtyStateChanged += (s, e) => { if (grid.IsCurrentCellDirty) grid.CommitEdit(DataGridViewDataErrorContexts.Commit); };
      grid.CellValueChanged += (s, e) => {
        if (filling || e.RowIndex < 0 || e.ColumnIndex != 0) return;
        var row = grid.Rows[e.RowIndex]; var id = J.Text((Dictionary<string, object>)row.Tag, "id");
        if (Convert.ToBoolean(row.Cells[0].Value)) selected.Add(id); else selected.Remove(id); UpdateCount();
      };
      grid.SelectionChanged += (s, e) => {
        if (grid.SelectedRows.Count == 0) return;
        var p = grid.SelectedRows[0].Tag as Dictionary<string, object>; if (p == null) return;
        details.Text = J.Text(p, "sourceName") + " · Consulta: " + J.Text(p, "checked") + "\r\n" + J.Text(p, "source") +
          "\r\n" + J.Text(p, "availability") + "\r\n" + J.Text(p, "notes");
      };
      details.Dock = DockStyle.Bottom; details.Height = 108; details.Multiline = true; details.ReadOnly = true;
      details.ScrollBars = ScrollBars.Vertical; details.BackColor = Color.White;
      var note = new Label { Dock = DockStyle.Bottom, Height = 62, Padding = new Padding(12, 8, 12, 0),
        Text = "Cadastros entram INATIVOS, com preço, custo e estoque zero. Preencha e ative antes de vender.\nAM: embalagens e sabores precisam de confirmação com a Solar. Pokémon: entrega depende do CEP." };
      var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 60, Padding = new Padding(12) };
      var selectAll = new ModernButton { Text = "Marcar exibidos", AutoSize = true, Height = 38 };
      var clear = new ModernButton { Text = "Limpar seleção", AutoSize = true, Height = 38 };
      var cancel = new ModernButton { Text = "Cancelar", AutoSize = true, Height = 38, DialogResult = DialogResult.Cancel };
      selectAll.Click += (s, e) => { foreach (DataGridViewRow row in grid.Rows) selected.Add(J.Text((Dictionary<string, object>)row.Tag, "id")); Render(); };
      clear.Click += (s, e) => { selected.Clear(); Render(); };
      confirm.Click += (s, e) => { if (selected.Count > 0) { DialogResult = DialogResult.OK; Close(); } };
      actions.Controls.AddRange(new Control[] { selectAll, clear, confirm, cancel, count });
      Controls.Add(grid); Controls.Add(details); Controls.Add(note); Controls.Add(actions); Controls.Add(filters);
      CancelButton = cancel;
      region.SelectedIndexChanged += (s, e) => Render(); family.SelectedIndexChanged += (s, e) => Render();
      category.SelectedIndexChanged += (s, e) => Render(); search.TextChanged += (s, e) => Render();
      Render();
    }
    void UpdateCount() { count.Text = grid.Rows.Count + " exibidos · " + selected.Count + " selecionados"; confirm.Enabled = selected.Count > 0; }
    void Render() {
      filling = true; grid.Rows.Clear();
      string uf = region.SelectedIndex == 1 ? "PR" : region.SelectedIndex == 2 ? "AM" : "";
      foreach (var p in items) {
        var regions = J.Obj(p, "regions");
        if (uf != "" && !regions.ContainsKey(uf) && !regions.ContainsKey("BR")) continue;
        if (family.SelectedIndex > 0 && J.Text(p, "family") != family.Text) continue;
        if (category.SelectedIndex > 0 && J.Text(p, "category") != category.Text) continue;
        string match = J.Text(p, "name") + " " + J.Text(p, "brand") + " " + J.Text(p, "ean");
        if (match.IndexOf(search.Text.Trim(), StringComparison.CurrentCultureIgnoreCase) < 0) continue;
        string regional = uf == "" ? string.Join(" · ", regions.Select(r => r.Key + ": " + r.Value).ToArray()) : J.Text(regions, regions.ContainsKey(uf) ? uf : "BR");
        int index = grid.Rows.Add(selected.Contains(J.Text(p, "id")), J.Text(p, "name"), J.Text(p, "category"), J.Text(p, "brand"), J.Text(p, "ean"), regional);
        grid.Rows[index].Tag = p;
      }
      filling = false; UpdateCount();
      if (grid.Rows.Count > 0) { grid.ClearSelection(); grid.Rows[0].Selected = true; }
      else details.Text = "Nenhum produto para os filtros selecionados.";
    }
  }
}
