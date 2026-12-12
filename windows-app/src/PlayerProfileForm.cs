using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace AvalonDesktop {
  public sealed class PlayerProfileForm : Form {
    readonly PictureBox photo = new PictureBox(), cover = new PictureBox();
    readonly Button save = new Button();
    readonly Func<string,string,Task> persist;
    string photoData, coverData;
    bool saving;
    public PlayerProfileForm(string name, string identity, Dictionary<string,object> profile, Func<string,string,Task> saveProfile) {
      persist=saveProfile; photoData=J.Text(profile,"photo"); coverData=J.Text(profile,"cover");
      Text="Perfil do jogador — Avalon 2.24"; Width=780; Height=710; MinimumSize=new Size(620,650);
      StartPosition=FormStartPosition.CenterParent; Font=new Font("Segoe UI",10); BackColor=Color.FromArgb(233,240,242);
      var page=new FlowLayoutPanel {Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true,Padding=new Padding(22)};
      page.Controls.Add(new Label {Text=name,Font=new Font(Font.FontFamily,20,FontStyle.Bold),AutoSize=true});
      page.Controls.Add(new Label {Text="ID: "+identity+" · Imagens salvas neste computador",AutoSize=true});
      cover.Size=new Size(690,230); cover.BackColor=Color.FromArgb(40,62,73); cover.SizeMode=PictureBoxSizeMode.Zoom; cover.AccessibleName="Capa do jogador";
      photo.Size=new Size(120,120); photo.BackColor=Color.FromArgb(214,182,109); photo.SizeMode=PictureBoxSizeMode.Zoom; photo.AccessibleName="Foto do jogador";
      page.Controls.Add(cover); page.Controls.Add(Buttons("capa",cover,()=>coverData,v=>coverData=v,1536,512));
      page.Controls.Add(photo); page.Controls.Add(Buttons("foto",photo,()=>photoData,v=>photoData=v,512,512));
      page.Controls.Add(new Label {Text="JPEG ou PNG, até 5 MB. O recorte central ajusta a imagem ao espaço.\nUse Salvar perfil para confirmar. As imagens acompanham o backup completo do banco.\nO site mantém suas próprias imagens; esta edição não sincroniza fotos e capas.",AutoSize=true,MaximumSize=new Size(690,0),Margin=new Padding(3,12,3,12)});
      save.Text="Salvar perfil"; save.AutoSize=true; save.Padding=new Padding(12,7,12,7);
      save.Click+=async (s,e)=>{if(saving)return;saving=true;page.Enabled=false;try{await persist(photoData,coverData);saving=false;DialogResult=DialogResult.OK;Close();}catch(Exception error){MessageBox.Show(this,error.Message,"Não foi possível salvar",MessageBoxButtons.OK,MessageBoxIcon.Information);}finally{saving=false;page.Enabled=true;}};
      var cancel=new Button {Text="Cancelar",AutoSize=true,Padding=new Padding(12,7,12,7)};cancel.Click+=(s,e)=>Close();
      var actions=new FlowLayoutPanel {AutoSize=true};actions.Controls.Add(save);actions.Controls.Add(cancel);page.Controls.Add(actions);Controls.Add(page);
      ShowImage(photo,photoData);ShowImage(cover,coverData);
      FormClosing+=(s,e)=>{if(saving)e.Cancel=true;};FormClosed+=(s,e)=>{if(photo.Image!=null)photo.Image.Dispose();if(cover.Image!=null)cover.Image.Dispose();};
      page.SizeChanged+=(s,e)=>{cover.Width=Math.Max(520,page.ClientSize.Width-52);cover.Height=cover.Width/3;};
    }
    FlowLayoutPanel Buttons(string label,PictureBox box,Func<string> get,Action<string> set,int width,int height){
      var row=new FlowLayoutPanel {AutoSize=true};var choose=new Button {Text="Escolher "+label,AutoSize=true};var remove=new Button {Text="Remover "+label,AutoSize=true};
      choose.Click+=(s,e)=>{using(var dialog=new OpenFileDialog {Title="Escolher "+label,Filter="Imagens JPEG e PNG|*.jpg;*.jpeg;*.png",CheckFileExists=true}){if(dialog.ShowDialog(this)!=DialogResult.OK)return;try{string data=Normalize(dialog.FileName,width,height);ShowImage(box,data);set(data);}catch(Exception error){MessageBox.Show(this,error.Message,"Imagem inválida",MessageBoxButtons.OK,MessageBoxIcon.Information);}}};
      remove.Click+=(s,e)=>{set("");ShowImage(box,"");};row.Controls.Add(choose);row.Controls.Add(remove);return row;
    }
    static void ShowImage(PictureBox box,string data){Image next=null;if(!string.IsNullOrEmpty(data)){using(var stream=new MemoryStream(Convert.FromBase64String(data.Substring(data.IndexOf(',')+1))))using(var source=Image.FromStream(stream)){next=new Bitmap(source);}}var previous=box.Image;box.Image=next;if(previous!=null)previous.Dispose();}
    public static string Normalize(string filename,int width,int height){
      var file=new FileInfo(filename);if(file.Length>5*1024*1024)throw new Exception("Escolha uma imagem de até 5 MB.");
      using(var source=Image.FromFile(filename)){
        if(source.Width<32||source.Height<32||(long)source.Width*source.Height>24000000)throw new Exception("Use uma imagem entre 32 pixels e 24 megapixels.");
        if(source.PropertyIdList!=null&&Array.IndexOf(source.PropertyIdList,0x112)>=0){int orientation=source.GetPropertyItem(0x112).Value[0];if(orientation==3)source.RotateFlip(RotateFlipType.Rotate180FlipNone);if(orientation==6)source.RotateFlip(RotateFlipType.Rotate90FlipNone);if(orientation==8)source.RotateFlip(RotateFlipType.Rotate270FlipNone);}
        using(var result=new Bitmap(width,height))using(var g=Graphics.FromImage(result))using(var output=new MemoryStream()){
          g.Clear(Color.White);g.InterpolationMode=InterpolationMode.HighQualityBicubic;
          float scale=Math.Max((float)width/source.Width,(float)height/source.Height);float sw=width/scale,sh=height/scale;
          g.DrawImage(source,new Rectangle(0,0,width,height),(source.Width-sw)/2,(source.Height-sh)/2,sw,sh,GraphicsUnit.Pixel);
          result.Save(output,ImageFormat.Jpeg);return "data:image/jpeg;base64,"+Convert.ToBase64String(output.ToArray());
        }
      }
    }
  }
}
