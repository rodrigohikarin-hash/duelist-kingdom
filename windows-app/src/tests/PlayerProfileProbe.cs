using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using AvalonDesktop;
class PlayerProfileProbe {
  [STAThread]static int Main(string[] args){try{
    Application.EnableVisualStyles();string folder=args[0];Directory.CreateDirectory(folder);
    string original=Path.Combine(folder,"original.png");using(var bitmap=new Bitmap(480,270))using(var g=Graphics.FromImage(bitmap)){g.Clear(Color.DarkSlateBlue);g.FillEllipse(Brushes.Goldenrod,140,40,200,200);bitmap.Save(original);}
    string photo=PlayerProfileForm.Normalize(original,512,512),cover=PlayerProfileForm.Normalize(original,1536,512);
    foreach(var pair in new[]{new{Data=photo,Width=512},new{Data=cover,Width=1536}}){using(var stream=new MemoryStream(Convert.FromBase64String(pair.Data.Split(',')[1])))using(var image=Image.FromStream(stream)){if(image.Width!=pair.Width||image.Height!=512)throw new Exception("Dimensões incorretas");}}
    bool failed=false;string bad=Path.Combine(folder,"invalid.png");File.WriteAllText(bad,"invalid");try{PlayerProfileForm.Normalize(bad,512,512);}catch{failed=true;}if(!failed)throw new Exception("Imagem inválida aceita");
    using(var form=new PlayerProfileForm("Jogador de teste","AVALON-001",J.Map("photo",photo,"cover",cover),(a,b)=>System.Threading.Tasks.Task.FromResult(0))){form.StartPosition=FormStartPosition.Manual;form.Location=new Point(-20000,-20000);form.ShowInTaskbar=false;form.Show();Application.DoEvents();using(var bitmap=new Bitmap(form.Width,form.Height)){form.DrawToBitmap(bitmap,new Rectangle(0,0,bitmap.Width,bitmap.Height));bitmap.Save(Path.Combine(folder,"perfil-jogador.png"));}form.Close();}
    File.WriteAllText(Path.Combine(folder,"profile-native-test.txt"),"PASS: recorte 512x512 e 1536x512, imagem inválida rejeitada e formulário renderizado.");return 0;
  }catch(Exception e){File.WriteAllText(Path.Combine(args[0],"profile-native-test.txt"),e.ToString());return 1;}}
}
