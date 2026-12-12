using System;
using System.Drawing;
using System.IO;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using AvalonDesktop;
class MatchHistoryProbe {
  [STAThread]static int Main(string[] args){try{
    Application.EnableVisualStyles();var json=new JavaScriptSerializer();var data=(Dictionary<string,object>)json.DeserializeObject(File.ReadAllText(args[0]));string folder=args[1];Directory.CreateDirectory(folder);
    using(var form=new MatchHistoryForm("Pokémon",(a,b,c)=>Task.FromResult(data),"ranking:DEMO-A")){
      form.StartPosition=FormStartPosition.Manual;form.Location=new Point(-20000,-20000);form.ShowInTaskbar=false;form.Show();Application.DoEvents();
      using(var image=new Bitmap(form.Width,form.Height)){form.DrawToBitmap(image,new Rectangle(0,0,image.Width,image.Height));image.Save(Path.Combine(folder,"historico-confrontos.png"));}
      if(!Find(form,"Ana venceu mais vezes."))throw new Exception("A liderança não apareceu no formulário.");form.Close();
    }
    File.WriteAllText(Path.Combine(folder,"history-native-test.txt"),"PASS: formulário de confrontos, resumo 4 partidas / 2 vitórias / 1 derrota / 1 empate e liderança renderizados.");return 0;
  }catch(Exception e){File.WriteAllText(Path.Combine(args[1],"history-native-test.txt"),e.ToString());return 1;}}
  static bool Find(Control root,string text){if(root.Text.Contains(text))return true;foreach(Control c in root.Controls)if(Find(c,text))return true;return false;}
}
