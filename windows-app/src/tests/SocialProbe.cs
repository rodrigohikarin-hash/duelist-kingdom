using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using AvalonDesktop;
class SocialProbe {
  static int Main(string[] args) {
    try {
      var data = (System.Collections.Generic.Dictionary<string, object>)new JavaScriptSerializer { MaxJsonLength = 16000000 }.DeserializeObject(File.ReadAllText(args[0]));
      var files = SocialImages.Export(data, args[1]);
      Console.OutputEncoding = Encoding.UTF8; Console.Write(new JavaScriptSerializer().Serialize(files)); return 0;
    } catch (Exception e) { Console.Error.Write(e); return 1; }
  }
}
