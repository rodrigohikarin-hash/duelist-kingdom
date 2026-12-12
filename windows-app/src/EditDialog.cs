using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;

namespace AvalonDesktop {
  // Formulários nativos compartilhados: nenhum HTML ou WebView é utilizado.
  public class EditDialog : Form {
    readonly TableLayoutPanel fields = new TableLayoutPanel();
    readonly Dictionary<string, Control> controls = new Dictionary<string, Control>();
    int row;
    public EditDialog(string title, int width = 570, int height = 620) {
      Text = title; Size = new Size(width, height); MinimumSize = new Size(430, 360);
      StartPosition = FormStartPosition.CenterParent; Font = new Font("Segoe UI", 10);
      BackColor = Color.FromArgb(233, 240, 242); ForeColor = Color.FromArgb(20, 43, 53);
      FormBorderStyle = FormBorderStyle.Sizable; MinimizeBox = false; MaximizeBox = false;
      fields.Dock = DockStyle.Fill; fields.AutoScroll = true; fields.Padding = new Padding(20);
      fields.ColumnCount = 1; fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
      var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 60, FlowDirection = FlowDirection.RightToLeft, Padding = new Padding(10) };
      var save = new ModernButton { Primary = true, Text = "Confirmar", DialogResult = DialogResult.OK, AutoSize = true, Height = 36, BackColor = Color.FromArgb(214, 182, 109), FlatStyle = FlatStyle.Flat };
      var cancel = new ModernButton { Text = "Cancelar", DialogResult = DialogResult.Cancel, AutoSize = true, Height = 36 };
      actions.Controls.Add(save); actions.Controls.Add(cancel); Controls.Add(fields); Controls.Add(actions);
      AcceptButton = save; CancelButton = cancel;
    }
    void Add(string key, string title, Control control, int height) {
      fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
      fields.Controls.Add(new Label { Text = title, Dock = DockStyle.Fill, TextAlign = ContentAlignment.BottomLeft }, 0, row++);
      fields.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
      control.Dock = DockStyle.Fill; control.Margin = new Padding(0, 5, 0, 8);
      fields.Controls.Add(control, 0, row++); controls[key] = control;
    }
    public void Input(string key, string title, string value = "", bool multiline = false) {
      var box = new TextBox { Text = value, Multiline = multiline, MaxLength = multiline ? 400000 : 240 };
      if (multiline) { box.ScrollBars = ScrollBars.Vertical; box.AcceptsReturn = true; }
      Add(key, title, box, multiline ? 200 : 44);
    }
    public void Secret(string key, string title, string value = "") {
      Add(key, title, new TextBox { Text = value, UseSystemPasswordChar = true, MaxLength = 200 }, 44);
    }
    public void Number(string key, string title, decimal value, decimal max = 1000000000, int decimals = 0, decimal min = 0) {
      Add(key, title, new NumericUpDown { Minimum = min, Maximum = max, Value = Math.Max(min, Math.Min(value, max)), DecimalPlaces = decimals, ThousandsSeparator = true }, 44);
    }
    public void Select(string key, string title, string[] labels, int selected = 0) {
      var combo = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList }; combo.Items.AddRange(labels); combo.SelectedIndex = selected;
      Add(key, title, combo, 44);
    }
    public void Preview(string text) {
      var box = new TextBox { Text = text, ReadOnly = true, TabStop = false, Multiline = true,
        ScrollBars = ScrollBars.Both, WordWrap = false, Dock = DockStyle.Fill,
        BackColor = Color.White, BorderStyle = BorderStyle.None };
      fields.Visible = false; Controls.Add(box); box.BringToFront();

    }
    public void ReadOnlyText(string title, string text, int height = 180) {
      Add("summary", title, new TextBox { Text = text, ReadOnly = true, TabStop = false, Multiline = true,
        ScrollBars = ScrollBars.Vertical, BackColor = Color.White }, height);
    }
    public void ConfirmText(string text) {
      foreach (Control control in Controls) if (control is FlowLayoutPanel)
        foreach (Control child in control.Controls) {
          var button = child as Button;
          if (button != null && button.DialogResult == DialogResult.OK) button.Text = text;
        }
    }
    public string Value(string key) { return controls[key].Text.Trim(); }
    public int Choice(string key) { return ((ComboBox)controls[key]).SelectedIndex; }
    public int Integer(string key) { return Convert.ToInt32(((NumericUpDown)controls[key]).Value); }
    public int Cents(string key) { return Convert.ToInt32(((NumericUpDown)controls[key]).Value * 100); }
  }
}
