using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;

namespace AvalonDesktop {
  // Arte própria em PNG, independente do tamanho da janela ou do tema da interface.
  // A paginação preserva todos os participantes e as posições calculadas no serviço.
  public static class SocialImages {
    const int Width = 1440, Height = 1800, PageSize = 15;
    static readonly Color Ink = Color.FromArgb(20, 43, 53), Gold = Color.FromArgb(214, 182, 109);
    public static List<string> Export(Dictionary<string, object> data, string folder) {
      Directory.CreateDirectory(folder);
      var files = new List<string>();
      using (var logo = Image.FromFile(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets", "avalon.png"))) {
        if (!J.Bool(data, "monthlyOnly")) Render(data, J.Rows(data, "eventStandings"), false, folder, logo, files);
        Render(data, J.Rows(J.Obj(data, "monthly"), "standings"), true, folder, logo, files);
      }
      return files;
    }
    static void Text(Graphics g, string value, float size, Color color, RectangleF rect, bool bold = false) {
      using (var font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel))
      using (var brush = new SolidBrush(color))
      using (var format = new StringFormat { Trimming = StringTrimming.EllipsisWord, FormatFlags = StringFormatFlags.LineLimit })
        g.DrawString(value, font, brush, rect, format);
    }
    static void FitText(Graphics g, string value, float size, Color color, RectangleF rect, bool bold = false) {
      while (size > 14) {
        using (var font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel))
          if (g.MeasureString(value, font, (int)rect.Width).Height <= rect.Height) break;
        size -= 1;
      }
      Text(g, value, size, color, rect, bold);
    }
    static void Fill(Graphics g, Color color, int x, int y, int w, int h) {
      using (var brush = new SolidBrush(color)) g.FillRectangle(brush, x, y, w, h);
    }
    static void Render(Dictionary<string, object> data, List<Dictionary<string, object>> rows, bool monthly,
      string folder, Image logo, List<string> files) {
      var e = J.Obj(data, "event"); var monthData = J.Obj(data, "monthly");
      int pages = Math.Max(1, (rows.Count + PageSize - 1) / PageSize);
      int perPage = Math.Max(1, (rows.Count + pages - 1) / pages);
      string date = DateTime.ParseExact(J.Text(e, "date"), "yyyy-MM-dd", CultureInfo.InvariantCulture).ToString("dd/MM/yyyy");
      string month = DateTime.ParseExact(J.Text(e, "date").Substring(0,7), "yyyy-MM", CultureInfo.InvariantCulture).ToString("MMMM 'de' yyyy", CultureInfo.GetCultureInfo("pt-BR"));
      string firstName = rows.Count > 0 ? J.Text(rows[0], "name") : "A classificação será exibida aqui";
      string champion = J.Text(data, "championName");
      bool cut = J.Text(e, "structure") == "swiss-cut";
      bool source = J.Text(J.Obj(e, "sourceImport"), "format") == "pokemon-tdf";
      for (int page = 0; page < pages; page++) {
        using (var image = new Bitmap(Width, Height, PixelFormat.Format24bppRgb))
        using (var g = Graphics.FromImage(image)) {
          g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
          using (var background = new LinearGradientBrush(new Rectangle(0,0,Width,Height), Ink, Color.FromArgb(9,22,35), 45f))
            g.FillRectangle(background, 0,0,Width,Height);
          // Circuitos discretos ficam no fundo; números e nomes mantêm contraste.
          using (var pen = new Pen(Color.FromArgb(35, 90, 218, 231), 2))
            for (int i=0;i<8;i++) {
              int x = 740+i*88, y = 20+i*23;
              g.DrawLines(pen, new[] { new Point(x,0), new Point(x,y), new Point(x+75,y+75), new Point(Width,y+75) });
              g.DrawEllipse(pen,x-5,y-5,10,10);
            }
          Fill(g, Gold, 0,0,Width,9);
          g.DrawImage(logo, new Rectangle(72,65,126,126));
          Text(g,"AVALON · TOURNAMENT STORE MANAGER",25,Gold,new RectangleF(225,68,1100,40),true);
          FitText(g,J.Text(data,"storeName"),42,Color.White,new RectangleF(225,112,1110,106),true);
          Text(g,J.Text(data,"gameName").ToUpperInvariant(),24,Gold,new RectangleF(80,236,1280,36),true);
          Text(g,monthly ? "TEMPORADA · CLASSIFICAÇÃO" : "EVENTO · CLASSIFICAÇÃO FINAL",18,Color.FromArgb(100,222,232),new RectangleF(875,241,480,32),true);
          Text(g,monthly ? "RANKING MENSAL" : "TORNEIO DO DIA",58,Color.White,new RectangleF(76,286,1300,82),true);
          FitText(g,monthly ? month.ToUpperInvariant() : J.Text(e,"name"),32,Color.White,new RectangleF(80,377,1280,74),true);
          string meta = monthly ? J.Int(monthData,"eventCount") + (J.Int(monthData,"eventCount")==1 ? " torneio encerrado · " : " torneios encerrados · ") + rows.Count + " participantes no ranking"
            : date + " · " + rows.Count + " participantes · " + (J.Int(e,"completedSwissRounds") > 0 ? J.Int(e,"completedSwissRounds") : J.Int(e,"rounds")) + (J.Int(e,"rounds")==1 ? " rodada suíça" : " rodadas suíças");
          if (monthly && J.Int(monthData,"doublePointEvents") > 0) meta += " · " + J.Int(monthData,"doublePointEvents") + " evento(s) 2x";
          if (!monthly && J.Int(e,"monthlyPointsMultiplier") == 2) meta += " · Pontuação mensal 2x";
          Text(g,meta,24,Color.FromArgb(184,204,215),new RectangleF(80,449,1280,38));
          Fill(g,Color.FromArgb(37,59,70),80,511,1280,100); Fill(g,Gold,80,511,6,100);
          string highlightLabel = !monthly && source ? "CLASSIFICAÇÃO ORIGINAL POR CATEGORIA" : monthly ? "LIDERANÇA ATUAL DO MÊS" : cut && champion.Length>0 ? "CAMPEÃO DO TOP CUT" : "DESTAQUE DA CLASSIFICAÇÃO";
          Text(g,highlightLabel,18,Gold,new RectangleF(106,526,1220,28),true);
          FitText(g,!monthly && cut && champion.Length>0 ? champion : firstName,32,Color.White,new RectangleF(106,558,1220,45),true);
          Fill(g,Gold,80,644,1280,48);
          Text(g,"POS.",20,Ink,new RectangleF(99,655,105,30),true);
          Text(g,"JOGADOR",20,Ink,new RectangleF(218,655,570,30),true);
          Text(g,"PTS",20,Ink,new RectangleF(804,655,110,30),true);
          Text(g,"V / E / D",20,Ink,new RectangleF(932,655,170,30),true);
          bool official = J.Text(e,"game")=="magic" || J.Text(e,"game")=="riftbound" || J.Text(e,"game")=="gundam";
          string lastHeader = !monthly && official ? (J.Text(e,"game")=="gundam" ? "MW% / OMW%" : "OMW / GW / OGW") : !monthly && source ? "CATEGORIA" : monthly ? "TÍTULO DO MÊS" : J.Text(e,"game")=="yugioh" ? "BBB / CCC · DDD" : "BUCHHOLZ / SB";
          Text(g,lastHeader,18,Ink,new RectangleF(1110,655,238,30),true);
          int start = page * perPage, end = Math.Min(start + perPage, rows.Count);
          for(int index=start; index<end; index++) {
            var row=rows[index]; int y=692+(index-start)*60;
            bool leader = J.Int(row,"rank")==1;
            Fill(g,leader ? Color.FromArgb(48,65,69) : index%2==0 ? Color.FromArgb(28,48,60) : Color.FromArgb(23,41,53),80,y,1280,60);
            if(leader) Fill(g,Gold,80,y,4,60);
            Text(g,J.Int(row,"rank").ToString("00"),27,leader ? Gold : Color.White,new RectangleF(100,y+13,100,40),true);
            FitText(g,J.Text(row,"name"),23,Color.White,new RectangleF(218,y+3,566,56),leader);
            Text(g,J.Int(row,"points").ToString(),28,Gold,new RectangleF(804,y+13,110,40),true);
            Text(g,J.Int(row,"wins")+" / "+J.Int(row,"draws")+" / "+J.Int(row,"losses"),22,Color.White,new RectangleF(932,y+17,168,35));
            string last = !monthly && official ? J.Text(row,"tb1") + " / " + J.Text(row,"tb2") + "\n" + J.Text(row,"tb3") : !monthly && source ? "Categoria " + J.Text(row,"sourceCategory") : monthly ? J.Text(J.Obj(row,"monthlyTitle"),"label") : J.Text(e,"game")=="yugioh"
              ? J.Text(row,"bbb")+" / "+J.Text(row,"ccc")+"\nDDD "+J.Text(row,"ddd")
              : J.Text(row,"buchholz")+" / "+J.Text(row,"sb");
            Text(g,last,19,Color.FromArgb(204,217,224),new RectangleF(1110,y+7,238,51));
          }
          if(rows.Count==0) Text(g,"Nenhum resultado disponível.",28,Color.White,new RectangleF(110,740,1200,70));
          string scope = !monthly && source ? "Posições originais por categoria · Estatísticas das partidas importadas" : monthly ? "Pontos dos eventos encerrados · Top Cut não soma pontos mensais"
            : cut ? "Tabela da fase suíça · Campeão definido no Top Cut" : "Classificação final da fase suíça";
          Text(g,scope,22,Color.FromArgb(184,204,215),new RectangleF(80,1626,1280,36));
          Text(g,"V: vitórias · E: empates · D: derrotas · PTS: pontos",20,Color.FromArgb(184,204,215),new RectangleF(80,1668,1280,32));
          string range = rows.Count==0 ? "0 participantes" : "Participantes "+(start+1)+"–"+end+" de "+rows.Count;
          Text(g,range+" · Página "+(page+1)+" de "+pages,22,Gold,new RectangleF(80,1720,1000,36),true);
          Text(g,"AVALON",23,Gold,new RectangleF(1200,1720,160,36),true);
          Fill(g,Color.FromArgb(41,71,85),80,1770,1280,4);
          Fill(g,Color.FromArgb(100,222,232),80,1770,1280*(page+1)/pages,4);
          string filename = Path.Combine(folder,(monthly ? "ranking-mensal" : "torneio")+"-"+(page+1).ToString("00")+".png");
          image.Save(filename,ImageFormat.Png); files.Add(filename);
        }
      }
    }
  }
}
