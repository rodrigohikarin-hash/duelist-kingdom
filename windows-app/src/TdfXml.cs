using System;
using System.Collections.Generic;
using System.IO;
using System.Xml;

namespace AvalonDesktop {
  // O leitor nativo respeita a codificação declarada no XML e nunca resolve DTDs,
  // arquivos externos ou endereços da internet. A conversão fica no JavaScript.
  public static class TdfXml {
    public static Dictionary<string, object> Read(string filename) {
      if (new FileInfo(filename).Length > 10000000)
        throw new Exception("O TDF excede o limite de 10 MB.");
      var settings = new XmlReaderSettings {
        DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null,
        MaxCharactersInDocument = 10000000, IgnoreComments = true,
        IgnoreProcessingInstructions = true
      };
      var document = new XmlDocument { XmlResolver = null };
      try {
        using (var reader = XmlReader.Create(filename, settings)) document.Load(reader);
      } catch (XmlException error) {
        throw new Exception("TDF/XML inválido na linha " + error.LineNumber + ": " + error.Message);
      }
      int count = 0;
      return ConvertNode(document.DocumentElement, 0, ref count);
    }
    static Dictionary<string, object> ConvertNode(XmlElement element, int depth, ref int count) {
      if (element == null || depth > 32 || ++count > 100000)
        throw new Exception("Estrutura XML vazia ou excessivamente complexa.");
      var attributes = new Dictionary<string, object>();
      foreach (XmlAttribute attribute in element.Attributes) {
        if (attribute.Prefix == "xmlns" || attribute.Name == "xmlns") continue;
        string key = attribute.LocalName.ToLowerInvariant();
        if (attributes.ContainsKey(key)) throw new Exception("Atributo XML ambíguo: " + key);
        attributes[key] = attribute.Value;
      }
      var children = new List<Dictionary<string, object>>();
      string text = "";
      foreach (XmlNode child in element.ChildNodes) {
        if (child is XmlElement) children.Add(ConvertNode((XmlElement)child, depth + 1, ref count));
        else if (child is XmlText || child is XmlCDataSection) text += child.Value;
      }
      return J.Map("name", element.LocalName.ToLowerInvariant(), "attrs", attributes,
        "text", text.Trim(), "children", children);
    }
  }
}
