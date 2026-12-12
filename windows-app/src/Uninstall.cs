using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

class AvalonUninstall {
  [STAThread]
  static void Main() {
    Application.EnableVisualStyles();
    string folder = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
    string registered;
    using (var key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AvalonTournamentStoreManager"))
      registered = key == null ? "" : Convert.ToString(key.GetValue("InstallLocation"));
    if (!string.Equals(Path.GetFullPath(folder), string.IsNullOrEmpty(registered) ? "" : Path.GetFullPath(registered), StringComparison.OrdinalIgnoreCase)) { MessageBox.Show("Não foi possível confirmar a pasta instalada. Nenhum arquivo foi removido.", "Avalon"); return; }
    if (System.Diagnostics.Process.GetProcessesByName("Avalon Tournament Store Manager").Length > 0) { MessageBox.Show("Feche o Avalon antes de desinstalar.", "Avalon"); return; }
    if (MessageBox.Show("Remover os arquivos do programa? O banco local e seus backups serão preservados.", "Desinstalar Avalon", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
    try {
      string[] files;
      using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("files.txt")) using (var reader = new StreamReader(stream)) files = reader.ReadToEnd().Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
      foreach (string name in files) {
        string target = Path.GetFullPath(Path.Combine(folder, name));
        if (!target.StartsWith(folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new Exception("Caminho inválido.");
        if (File.Exists(target)) File.Delete(target);
      }
      foreach (string directory in files.Select(f => Path.GetDirectoryName(Path.Combine(folder, f))).Distinct().OrderByDescending(d => d.Length)) {
        if (directory != folder && directory.StartsWith(folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) && Directory.Exists(directory) && !Directory.EnumerateFileSystemEntries(directory).Any()) Directory.Delete(directory);
      }
      string shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Avalon Tournament Store Manager.lnk"); if (File.Exists(shortcut)) File.Delete(shortcut);
      string programs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Avalon Tournament Store Manager"); string menu = Path.Combine(programs, "Avalon.lnk");
      if (File.Exists(menu)) File.Delete(menu); if (Directory.Exists(programs) && !Directory.EnumerateFileSystemEntries(programs).Any()) Directory.Delete(programs);
      Registry.CurrentUser.DeleteSubKeyTree("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AvalonTournamentStoreManager", false);
      MessageBox.Show("Avalon removido. Seus dados locais foram preservados.\nO pequeno arquivo do desinstalador pode ser removido manualmente após fechar esta janela.", "Avalon");
    } catch (Exception e) { MessageBox.Show("A remoção não foi concluída: " + e.Message, "Avalon"); }
  }
}
