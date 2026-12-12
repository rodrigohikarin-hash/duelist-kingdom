using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace AvalonDesktop {
  static class Program {
    [STAThread]
    static void Main(string[] args) {
      Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      if(args.Length>0 && (args[0]=="--gemini-appearance"||args[0]=="--gemini-appearance-verify")){
        bool verify=args[0]=="--gemini-appearance-verify";
        if(verify){Directory.CreateDirectory(args[1]);Appearance.TestFolder=Path.Combine(args[1],"gemini-form-settings");}else Appearance.Load();
        using(var form=new GeminiAppearanceForm(Appearance.Current??AppearanceTheme.Default(false),p=>{})){
          if(verify){var capture=new System.Windows.Forms.Timer{Interval=400};form.Shown+=(s,e)=>capture.Start();capture.Tick+=(s,e)=>{capture.Stop();try{using(var bitmap=new Bitmap(form.Width,form.Height)){form.DrawToBitmap(bitmap,new Rectangle(0,0,bitmap.Width,bitmap.Height));bitmap.Save(Path.Combine(args[1],"gemini-appearance-window.png"));}File.WriteAllText(Path.Combine(args[1],"gemini-form-verification.txt"),"PASS: painel Gemini renderizado sem chave real, sem acessar o banco e sem chamadas ao Google.");}catch(Exception error){Environment.ExitCode=1;File.WriteAllText(Path.Combine(args[1],"gemini-form-verification.txt"),error.ToString());}finally{form.Close();capture.Dispose();}};}
          Application.Run(form);
        }return;
      }
      if(args.Length>0 && (args[0]=="--player-area" || args[0]=="--player-area-verify")) {
        bool verify=args[0]=="--player-area-verify";
        string folder=verify?Path.Combine(args[1],"player-webview-test"):Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AvalonTournamentStoreManager","player-site-session");
        using(var area=new ConnectedPlayerForm(folder)) {
          if(verify){
            Directory.CreateDirectory(args[1]);
            var check=new System.Windows.Forms.Timer { Interval=500 }; var started=DateTime.UtcNow;
            check.Tick+=(s,e)=>{
              if(area.NavigationVerified || (DateTime.UtcNow-started).TotalSeconds>45){
                check.Stop();
                bool passed=area.Initialized && area.NavigationVerified;
                File.WriteAllText(Path.Combine(args[1],"player-area-verification.txt"),(passed?"PASS":"FAIL")+": WebView2 initialization="+area.Initialized+", HTTPS navigation="+area.NavigationVerified+", URL="+area.CurrentAddress+", "+area.NavigationResult+". No application database opened.");
                Environment.ExitCode=passed?0:1;area.Close();
              }
            };area.Shown+=(s,e)=>check.Start();area.FormClosed+=(s,e)=>check.Dispose();
          }
          Application.Run(area);
        }
        return;
      }
      bool test = args.Length > 0 && args[0] == "--self-test";
      string data = test ? Path.Combine(args[1], "native-self-test.sqlite") : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AvalonTournamentStoreManager", "avalon.sqlite");
      bool first;
      using (var mutex = new Mutex(true, test ? "AvalonNativeSelfTest" : "AvalonTournamentStoreManagerNative", out first)) {
        if (!first) { MessageBox.Show("O Avalon já está aberto nesta sessão Windows.", "Avalon"); return; }
        try {
          using (var form = new MainForm(data, test)) {
            if (test) {
              Directory.CreateDirectory(args[1]);
              form.StartPosition = FormStartPosition.Manual; form.Location = new Point(-20000, -20000); form.ShowInTaskbar = false;
              form.Shown += async (sender, e) => {
                try {
                  await form.Initialize(); form.PerformLayout();
                  using (var image = new Bitmap(form.Width, form.Height)) { form.DrawToBitmap(image, new Rectangle(0, 0, image.Width, image.Height)); image.Save(Path.Combine(args[1], "avalon-native-window.png")); }
                  await form.CaptureVerification(args[1]);
                  File.WriteAllText(Path.Combine(args[1], "native-self-test.txt"), "PASS: seleção dos oito jogos, imagens, temas claro/escuro, janela Windows Forms e carregamento das telas locais.");
                } catch (Exception error) { File.WriteAllText(Path.Combine(args[1], "native-self-test.txt"), error.ToString()); Environment.ExitCode = 1; }
                finally { form.Close(); }
              };
            }
            Application.Run(form);
          }
        } catch (Exception error) {
          if (test) { File.WriteAllText(Path.Combine(args[1], "native-self-test.txt"), error.ToString()); Environment.ExitCode = 1; }
          else MessageBox.Show("Não foi possível iniciar o Avalon.\n\n" + error.Message, "Avalon", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
      }
    }
  }
}
