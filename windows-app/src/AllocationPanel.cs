using System;
using System.Drawing;
using System.Globalization;
using System.Linq;
using System.Windows.Forms;

namespace AvalonDesktop {
  // Simulador de orçamento: não lança débitos, créditos ou pagamentos.
  public sealed class AllocationPanel : Panel {
    readonly NumericUpDown gross = Number(10000000, 2);
    readonly NumericUpDown[] shares = { Number(100, 2), Number(100, 2), Number(100, 2) };
    readonly Label[] amounts = { new Label(), new Label(), new Label() };
    readonly Label total = new Label(), feedback = new Label();
    readonly ModernButton save = new ModernButton { Text = "Salvar divisão da loja", Primary = true, Width = 185, Height = 38 };
    bool loading;
    public event Action SaveRequested;
    public AllocationPanel() {
      Width = 1000; Height = 430; Dock = DockStyle.Top; Padding = new Padding(15);
      var title = new Label { Text = "Divisão da arrecadação do torneio", Location = new Point(15, 8), AutoSize = true, Font = new Font("Segoe UI", 15, FontStyle.Bold) };
      var note = new Label { Text = "Sugestão editável: juiz 10% · loja 30% · premiação 60%. Defina conforme o evento.", Location = new Point(15, 46), AutoSize = true };
      var grossLabel = new Label { Text = "Arrecadação total (R$)", Location = new Point(15, 83), Width = 180 };
      gross.Location = new Point(205, 80); gross.Width = 170;
      Controls.Add(title); Controls.Add(note); Controls.Add(grossLabel); Controls.Add(gross);
      var table = new TableLayoutPanel { Location = new Point(15, 124), Height = 156, Width = 970, Anchor = AnchorStyles.Left | AnchorStyles.Top | AnchorStyles.Right, ColumnCount = 4, RowCount = 4 };
      table.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 130));
      table.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 120));
      table.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 150));
      table.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
      string[] headers = { "Destino", "Percentual (%)", "Valor (R$)", "Composição sugerida" };
      for (int i = 0; i < 4; i++) table.Controls.Add(new Label { Text = headers[i], AutoSize = true, Font = new Font("Segoe UI", 9, FontStyle.Bold) }, i, 0);
      string[] names = { "Juiz", "Loja", "Premiação (prize)" };
      string[] descriptions = { "Remuneração da arbitragem", "Operação, estrutura e margem", "Prêmios para os participantes" };
      for (int i = 0; i < 3; i++) {
        table.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
        table.Controls.Add(new Label { Text = names[i], AutoSize = true, Margin = new Padding(0, 9, 0, 0) }, 0, i+1);
        shares[i].Width = 100; table.Controls.Add(shares[i], 1, i+1);
        amounts[i].Dock = DockStyle.Fill; amounts[i].TextAlign = ContentAlignment.MiddleLeft;
        table.Controls.Add(amounts[i], 2, i+1);
        table.Controls.Add(new Label { Text = descriptions[i], AutoSize = true, Margin = new Padding(0, 9, 0, 0) }, 3, i+1);
        shares[i].ValueChanged += (s,e) => Changed();
      }
      Controls.Add(table);
      total.Location = new Point(15, 288); total.Size = new Size(700, 28); Controls.Add(total);
      var buttons = new FlowLayoutPanel { Location = new Point(15, 323), Width = 700, Height = 44 };
      var reset = new ModernButton { Text = "Restaurar sugestão", Width = 170, Height = 38 };
      buttons.Controls.Add(save); buttons.Controls.Add(reset); Controls.Add(buttons);
      feedback.Location = new Point(15, 375); feedback.Size = new Size(710, 48); Controls.Add(feedback);
      save.Click += (s,e) => { if (SaveRequested != null) SaveRequested(); };
      reset.Click += (s,e) => { SetData(1000, 3000, 6000, Convert.ToInt32(gross.Value * 100)); Changed(); };
      gross.ValueChanged += (s,e) => Changed(); SetData(1000, 3000, 6000, 0);
    }
    static NumericUpDown Number(decimal maximum, int decimals) {
      return new NumericUpDown { Minimum = 0, Maximum = maximum, DecimalPlaces = decimals, ThousandsSeparator = true };
    }
    public int Judge { get { return Convert.ToInt32(shares[0].Value * 100); } }
    public int StoreShare { get { return Convert.ToInt32(shares[1].Value * 100); } }
    public int Prize { get { return Convert.ToInt32(shares[2].Value * 100); } }
    public int Gross { get { return Convert.ToInt32(gross.Value * 100); } }
    public void SetData(int judge, int store, int prize, int cents) {
      loading = true; shares[0].Value = judge / 100m; shares[1].Value = store / 100m;
      shares[2].Value = prize / 100m; gross.Value = cents / 100m; loading = false;
      Changed(); Saved();
    }
    public void Saved() { feedback.Text = "Configuração da loja · Simulação em reais; não movimenta saldos ou efetua pagamentos."; }
    void Changed() {
      if (loading) return;
      decimal sum = shares.Sum(n => n.Value); bool valid = sum == 100m;
      total.Text = "Total: " + sum.ToString("N2") + "%" + (valid ? " · Divisão completa" : " · Ajuste os percentuais para somar 100%.");
      save.Enabled = valid; feedback.Text = "Alterações ainda não salvas. Salve para usar esta divisão novamente.";
      if (!valid) { foreach (var label in amounts) label.Text = "—"; return; }
      decimal[] products = shares.Select(n => n.Value * Gross / 100m).ToArray();
      int[] cents = products.Select(n => (int)Math.Floor(n)).ToArray();
      int[] order = Enumerable.Range(0,3).OrderByDescending(i => products[i] - cents[i]).ThenBy(i => i).ToArray();
      for (int i = 0, left = Gross - cents.Sum(); i < left; i++) cents[order[i]]++;
      for (int i = 0; i < 3; i++) amounts[i].Text = (cents[i] / 100m).ToString("C", CultureInfo.GetCultureInfo("pt-BR"));
    }
  }
}
