using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace AvalonDesktop {
  // A interface nunca executa SQL. Cada ação passa pelo serviço JavaScript local.
  public sealed class BackendClient : IDisposable {
    readonly Process process;
    readonly SemaphoreSlim gate = new SemaphoreSlim(1, 1);
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 16000000 };
    readonly StringBuilder errors = new StringBuilder();
    public BackendClient(string database) {
      string folder = AppDomain.CurrentDomain.BaseDirectory;
      var start = new ProcessStartInfo(Path.Combine(folder, "runtime", "node.exe"));
      start.Arguments = "\"" + Path.Combine(folder, "backend.mjs") + "\" \"" + database + "\"";
      start.WorkingDirectory = folder;
      start.UseShellExecute = false;
      start.CreateNoWindow = true;
      start.RedirectStandardInput = true;
      start.RedirectStandardOutput = true;
      start.RedirectStandardError = true;
      start.StandardOutputEncoding = Encoding.UTF8;
      start.StandardErrorEncoding = Encoding.UTF8;
      start.EnvironmentVariables["NODE_NO_WARNINGS"] = "1";
      process = Process.Start(start);
      process.ErrorDataReceived += (s, e) => { if (e.Data != null) lock (errors) { if (errors.Length > 4000) errors.Clear(); errors.AppendLine(e.Data); } };
      process.BeginErrorReadLine();
    }
    public async Task<Dictionary<string, object>> Call(Dictionary<string, object> message) {
      await gate.WaitAsync();
      try {
        string payload = json.Serialize(message);
        return await Task.Run(() => {
          // Usa bytes UTF-8 explicitamente para não depender da página de código do Windows.
          byte[] bytes = Encoding.UTF8.GetBytes(payload + "\n");
          process.StandardInput.BaseStream.Write(bytes, 0, bytes.Length);
          process.StandardInput.BaseStream.Flush();
          string line = process.StandardOutput.ReadLine();
          if (line == null) throw new Exception("O serviço local foi encerrado. " + errors.ToString());
          var response = (Dictionary<string, object>)json.DeserializeObject(line);
          if (!J.Bool(response, "ok")) throw new Exception(J.Text(response, "error"));
          return (Dictionary<string, object>)response["data"];
        });
      } finally { gate.Release(); }
    }
    public void Dispose() {
      try { process.StandardInput.Close(); if (!process.WaitForExit(5000)) process.Kill(); } catch { }
      process.Dispose();
    }
  }
  public static class J {
    public static Dictionary<string, object> Map(params object[] pairs) {
      var result = new Dictionary<string, object>();
      for (int i = 0; i < pairs.Length; i += 2) result[(string)pairs[i]] = pairs[i + 1];
      return result;
    }
    public static string Text(Dictionary<string, object> data, string key) {
      return data.ContainsKey(key) && data[key] != null ? Convert.ToString(data[key]) : "";
    }
    public static int Int(Dictionary<string, object> data, string key) {
      return data.ContainsKey(key) && data[key] != null ? Convert.ToInt32(data[key]) : 0;
    }
    public static bool Bool(Dictionary<string, object> data, string key) {
      return data.ContainsKey(key) && data[key] != null && Convert.ToBoolean(data[key]);
    }
    public static Dictionary<string, object> Obj(Dictionary<string, object> data, string key) {
      return data.ContainsKey(key) && data[key] is Dictionary<string, object> ? (Dictionary<string, object>)data[key] : new Dictionary<string, object>();
    }
    public static List<Dictionary<string, object>> Rows(Dictionary<string, object> data, string key) {
      var result = new List<Dictionary<string, object>>();
      if (data.ContainsKey(key) && data[key] is object[]) foreach (object row in (object[])data[key]) result.Add((Dictionary<string, object>)row);
      return result;
    }
  }
}
