using System;
using System.Web.Script.Serialization;
using AvalonDesktop;
class TdfProbe {
  static int Main(string[] args) {
    try {
      Console.OutputEncoding = System.Text.Encoding.UTF8;
      Console.Write(new JavaScriptSerializer { MaxJsonLength = 16000000 }.Serialize(TdfXml.Read(args[0])));
      return 0;
    } catch (Exception error) { Console.Error.Write(error.Message); return 1; }
  }
}
