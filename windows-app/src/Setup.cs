using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace AvalonSetup {
  // Instalador por usuário: não altera o banco em LocalAppData/AvalonTournamentStoreManager.
  class Setup : Form {
    readonly Button install = new Button();
    readonly Label message = new Label();
    readonly string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Avalon Tournament Store Manager");
    bool complete;
    Setup() {
      Text = "Instalar Avalon Tournament Store Manager"; ClientSize = new Size(620, 330);
      FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
      Font = new Font("Segoe UI", 11); BackColor = Color.FromArgb(233, 240, 242); ForeColor = Color.FromArgb(20, 43, 53);
      Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
      Controls.Add(new PictureBox { Image = Icon.ToBitmap(), Location = new Point(30, 28), Size = new Size(56, 56), SizeMode = PictureBoxSizeMode.Zoom });
      Controls.Add(new Label { Text = "AVALON\nTournament Store Manager — Windows local", Location = new Point(100, 28), Size = new Size(480, 60), Font = new Font("Segoe UI", 15, FontStyle.Bold) });
      message.Text = "Instalação para seu usuário Windows.\n\nTorneios, ranking, estoque e créditos com banco local.\nOs dados existentes serão preservados.\n\nDestino: " + folder;
      message.Location = new Point(30, 110); message.Size = new Size(560, 145); Controls.Add(message);
      install.Text = "Instalar"; install.Location = new Point(410, 270); install.Size = new Size(180, 38);
      install.BackColor = Color.FromArgb(214, 182, 109); install.FlatStyle = FlatStyle.Flat;
      install.Click += (s, e) => Install(); Controls.Add(install);
    }
    static Stream Payload() { return Assembly.GetExecutingAssembly().GetManifestResourceStream("AvalonPayload.zip"); }
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(SafeFileHandle handle, uint code, ref short input,
      int inputLength, IntPtr output, int outputLength, out int returned, IntPtr overlapped);
    // Compressão NTFS transparente: não modifica o conteúdo ou a versão do Node.
    // Em discos sem suporte, a instalação continua normalmente sem compressão.
    static void CompressRuntime(string filename) {
      try {
        using (var stream = new FileStream(filename, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) {
          short format = 1; int returned;
          DeviceIoControl(stream.SafeFileHandle, 0x0009C040, ref format, 2, IntPtr.Zero, 0, out returned, IntPtr.Zero);
        }
      } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
    static void RemoveObsoleteFiles(string folder) {
      // Lista fechada: nunca varre nem exclui bancos, backups ou arquivos do usuário.
      foreach (string name in new[] { "assets/games/PROMPTS-2.10.txt", "assets/games/PROMPT-RIFTBOUND-2.11.txt", "examples/torneio-completo.tdf", "licensing.mjs", "license-public-key.pem", "LICENCAS-TRIAL.txt" }) {
        string target = Path.GetFullPath(Path.Combine(folder, name.Replace('/', Path.DirectorySeparatorChar)));
        if (!target.StartsWith(Path.GetFullPath(folder) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new IOException("Destino de limpeza inválido.");
        if (File.Exists(target)) File.Delete(target);
      }
      string examples = Path.Combine(folder, "examples");
      if (Directory.Exists(examples) && !Directory.EnumerateFileSystemEntries(examples).Any()) Directory.Delete(examples);
    }
    void Install() {
      if (complete) { Process.Start(new ProcessStartInfo(Path.Combine(folder, "Avalon Tournament Store Manager.exe")) { UseShellExecute = false }); Close(); return; }
      if (Process.GetProcessesByName("Avalon Tournament Store Manager").Length > 0) { MessageBox.Show(this, "Feche o Avalon antes de instalar ou atualizar.", "Avalon"); return; }
      install.Enabled = false; UseWaitCursor = true;
      try {
        Directory.CreateDirectory(folder);
        using (var stream = Payload()) using (var archive = new ZipArchive(stream, ZipArchiveMode.Read)) {
          foreach (var entry in archive.Entries) {
            string relative = entry.FullName.Replace('\\', '/'); int slash = relative.IndexOf('/');
            if (slash < 0 || relative.EndsWith("/")) continue;
            relative = relative.Substring(slash + 1);
            string target = Path.GetFullPath(Path.Combine(folder, relative.Replace('/', Path.DirectorySeparatorChar)));
            if (!target.StartsWith(Path.GetFullPath(folder) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new Exception("Caminho inválido no pacote.");
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            using (var source = entry.Open()) using (var destination = File.Create(target)) source.CopyTo(destination);
          }
        }
        RemoveObsoleteFiles(folder);
        CompressRuntime(Path.Combine(folder, "runtime", "node.exe"));
        string programs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Avalon Tournament Store Manager");
        Directory.CreateDirectory(programs);
        Shortcut(Path.Combine(programs, "Avalon.lnk"), Path.Combine(folder, "Avalon Tournament Store Manager.exe"));
        Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Avalon Tournament Store Manager.lnk"), Path.Combine(folder, "Avalon Tournament Store Manager.exe"));
        using (var key = Registry.CurrentUser.CreateSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AvalonTournamentStoreManager")) {
          key.SetValue("DisplayName", "Avalon Tournament Store Manager 2.24.0"); key.SetValue("DisplayVersion", "2.24.0");
          key.SetValue("InstallLocation", folder); key.SetValue("DisplayIcon", Path.Combine(folder, "avalon.ico"));
          key.SetValue("UninstallString", "\"" + Path.Combine(folder, "Desinstalar Avalon.exe") + "\"");
          key.SetValue("NoModify", 1, RegistryValueKind.DWord); key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        complete = true; install.Text = "Abrir Avalon"; message.Text = "Instalação concluída.\n\nOs atalhos estão na área de trabalho e no menu Iniciar.\nSeu banco fica separado dos arquivos do programa e será preservado nas atualizações e na desinstalação.";
      } catch (Exception error) { MessageBox.Show(this, "A instalação não foi concluída.\n" + error.Message, "Avalon", MessageBoxButtons.OK, MessageBoxIcon.Error); }
      finally { install.Enabled = true; UseWaitCursor = false; }
    }
    static void Shortcut(string filename, string target) {
      Type type = Type.GetTypeFromProgID("WScript.Shell"); object shell = Activator.CreateInstance(type);
      object shortcut = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { filename });
      Type shortcutType = shortcut.GetType();
      shortcutType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { target });
      shortcutType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { Path.GetDirectoryName(target) });
      shortcutType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
    }
    [STAThread]
    static void Main(string[] args) {
      Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      if (args.Length > 0 && args[0] == "--verify-payload") {
        try {
          int files = 0; using (var stream = Payload()) using (var archive = new ZipArchive(stream, ZipArchiveMode.Read)) {
            foreach (var entry in archive.Entries.Where(e => !e.FullName.EndsWith("/"))) { using (var source = entry.Open()) source.CopyTo(Stream.Null); files++; }
            if (!archive.Entries.Any(e => e.FullName.Replace('\\', '/').EndsWith("runtime/node.exe"))) throw new Exception("Runtime ausente.");
            if (!archive.Entries.Any(e => e.FullName.EndsWith("Avalon Tournament Store Manager.exe"))) throw new Exception("Aplicativo ausente.");
          }
          File.WriteAllText(args[1], "PASS: " + files + " arquivos verificados no instalador nativo.");
        } catch (Exception e) { File.WriteAllText(args[1], e.ToString()); Environment.ExitCode = 1; }
        return;
      }
      Application.Run(new Setup());
    }
  }
}
