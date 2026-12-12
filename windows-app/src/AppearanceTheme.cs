using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Security.Cryptography;

namespace AvalonDesktop {
  public sealed class AppearanceTheme {
    public string Name, FontFamily;
    public bool Dark;
    public Color Background, Surface, Text, Muted, Accent, AccentText, Border, Sidebar;
    public int Radius, FontSize, NavigationWidth;
    public static readonly string[] Keys={"name","dark","background","surface","text","muted","accent","accentText","border","sidebar","fontFamily","fontSize","radius","navigationWidth"};
    public Dictionary<string,object> Data() { return J.Map("name",Name,"dark",Dark,"background",Hex(Background),"surface",Hex(Surface),"text",Hex(Text),"muted",Hex(Muted),"accent",Hex(Accent),"accentText",Hex(AccentText),"border",Hex(Border),"sidebar",Hex(Sidebar),"fontFamily",FontFamily,"fontSize",FontSize,"radius",Radius,"navigationWidth",NavigationWidth); }
    static string Hex(Color c){return "#"+c.R.ToString("X2")+c.G.ToString("X2")+c.B.ToString("X2");}
    public static AppearanceTheme Default(bool dark) { return new AppearanceTheme {Name=dark?"Avalon escuro":"Avalon claro",Dark=dark,Background=ColorTranslator.FromHtml(dark?"#142B35":"#E9F0F2"),Surface=ColorTranslator.FromHtml(dark?"#1F3A45":"#F9FCFD"),Text=ColorTranslator.FromHtml(dark?"#E7F1F4":"#142B35"),Muted=ColorTranslator.FromHtml(dark?"#AEC7D0":"#526D7B"),Accent=ColorTranslator.FromHtml("#D6B66D"),AccentText=ColorTranslator.FromHtml("#142B35"),Border=ColorTranslator.FromHtml(dark?"#435D66":"#C4D2D8"),Sidebar=ColorTranslator.FromHtml(dark?"#11202B":"#E5EDF1"),FontFamily="Segoe UI",FontSize=10,Radius=16,NavigationWidth=205}; }
    static Color ColorValue(Dictionary<string,object> d,string key){string v=J.Text(d,key);if(!Regex.IsMatch(v,"^#[0-9a-fA-F]{6}$"))throw new ArgumentException("Cor inválida: "+key);return ColorTranslator.FromHtml(v);}
    static int Integer(Dictionary<string,object> d,string key,int min,int max){object v;if(!d.TryGetValue(key,out v)||!(v is int)||((int)v)<min||((int)v)>max)throw new ArgumentException("Valor fora do limite: "+key);return (int)v;}
    static double Channel(byte b){double x=b/255.0;return x<=.04045?x/12.92:Math.Pow((x+.055)/1.055,2.4);}
    static double Luminance(Color c){return .2126*Channel(c.R)+.7152*Channel(c.G)+.0722*Channel(c.B);}
    public static double Contrast(Color a,Color b){double x=Luminance(a),y=Luminance(b);return (Math.Max(x,y)+.05)/(Math.Min(x,y)+.05);}
    public static AppearanceTheme Parse(string text) {
      if(text==null||text.Length>12000)throw new ArgumentException("Tema inválido ou grande demais.");
      var d=new JavaScriptSerializer().DeserializeObject(text) as Dictionary<string,object>;
      if(d==null||d.Count!=Keys.Length||d.Keys.Any(k=>!Keys.Contains(k)))throw new ArgumentException("A resposta deve conter apenas as opções de aparência permitidas.");
      string name=J.Text(d,"name"),font=J.Text(d,"fontFamily");
      if(name.Length<1||name.Length>80||name.Any(Char.IsControl)||!new[]{"Segoe UI","Arial","Tahoma","Verdana"}.Contains(font)||!(d["dark"] is bool))throw new ArgumentException("Nome, fonte ou modo do tema inválido.");
      var p=new AppearanceTheme{Name=name,FontFamily=font,Dark=(bool)d["dark"],Background=ColorValue(d,"background"),Surface=ColorValue(d,"surface"),Text=ColorValue(d,"text"),Muted=ColorValue(d,"muted"),Accent=ColorValue(d,"accent"),AccentText=ColorValue(d,"accentText"),Border=ColorValue(d,"border"),Sidebar=ColorValue(d,"sidebar"),FontSize=Integer(d,"fontSize",9,12),Radius=Integer(d,"radius",2,24),NavigationWidth=Integer(d,"navigationWidth",180,260)};
      if(Contrast(p.Text,p.Background)<4.5||Contrast(p.Text,p.Surface)<4.5||Contrast(p.Text,p.Sidebar)<4.5||Contrast(p.AccentText,p.Accent)<4.5||Contrast(p.Muted,p.Background)<3||Contrast(p.Muted,p.Surface)<3)throw new ArgumentException("O tema não tem contraste suficiente para leitura. Peça ao Gemini para aumentar o contraste.");
      return p;
    }
  }
  public static class Appearance {
    internal static string TestFolder;
    public static AppearanceTheme Current;
    public static string Folder { get {return TestFolder??Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AvalonTournamentStoreManager","appearance");} }
    public static AppearanceTheme Get(bool dark){return Current!=null&&Current.Dark==dark?Current:AppearanceTheme.Default(dark);}
    public static void Load(){try{string file=Path.Combine(Folder,"theme.json");Current=File.Exists(file)?AppearanceTheme.Parse(File.ReadAllText(file)):null;}catch(Exception){Current=null;}}
    static void AtomicWrite(string file,byte[] content){Directory.CreateDirectory(Path.GetDirectoryName(file));string temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";try{File.WriteAllBytes(temp,content);if(File.Exists(file))File.Replace(temp,file,null);else File.Move(temp,file);}finally{if(File.Exists(temp))File.Delete(temp);}}
    public static void Save(AppearanceTheme theme){string file=Path.Combine(Folder,"theme.json");if(File.Exists(file))AtomicWrite(Path.Combine(Folder,"previous-theme.json"),File.ReadAllBytes(file));else AtomicWrite(Path.Combine(Folder,"previous-theme.json"),Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(AppearanceTheme.Default(false).Data())));AtomicWrite(file,Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(theme.Data())));Current=theme;}
    public static AppearanceTheme Undo(){string file=Path.Combine(Folder,"previous-theme.json");if(!File.Exists(file))throw new InvalidOperationException("Nenhuma aparência anterior salva.");var p=AppearanceTheme.Parse(File.ReadAllText(file));Save(p);return p;}
    public static string LoadKey(){try{string file=Path.Combine(Folder,"gemini-key.protected");return File.Exists(file)?Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(file),null,DataProtectionScope.CurrentUser)):"";}catch(Exception){return "";}}
    public static void SaveKey(string key){if(String.IsNullOrWhiteSpace(key))throw new ArgumentException("Informe sua chave Gemini.");AtomicWrite(Path.Combine(Folder,"gemini-key.protected"),ProtectedData.Protect(Encoding.UTF8.GetBytes(key),null,DataProtectionScope.CurrentUser));}
    public static void ForgetKey(){string file=Path.Combine(Folder,"gemini-key.protected");if(File.Exists(file))File.Delete(file);}
  }
}
