using System;
using System.Drawing;
using System.Drawing.Drawing2D;
namespace AvalonDesktop {
  // Emblemas vetoriais próprios para os novos cartões; sem imagens remotas.
  public static class GameEmblems {
    static void Poly(Graphics g, Color color, params Point[] points) { using(var b=new SolidBrush(color))g.FillPolygon(b,points); }
    public static Image Create(string id, bool world = false) {
      var bitmap=new Bitmap(512,512);
      using(var g=Graphics.FromImage(bitmap)) {
        g.SmoothingMode=SmoothingMode.AntiAlias;g.Clear(Color.Transparent);
        Color accent=id=="magic"?Color.FromArgb(244,131,52):id=="riftbound"?Color.FromArgb(128,109,242):Color.FromArgb(66,151,222);
        using(var b=new LinearGradientBrush(new Rectangle(0,0,512,512),Color.FromArgb(40,accent),Color.FromArgb(200,accent),45f))g.FillEllipse(b,38,38,436,436);
        using(var p=new Pen(Color.FromArgb(214,182,109),7))g.DrawEllipse(p,54,54,404,404);
        if(world){using(var p=new Pen(accent,5))for(int i=0;i<7;i++)g.DrawEllipse(p,40+i*24,40+i*24,432-i*48,432-i*48);return bitmap;}
        if(id=="magic") {
          Poly(g,Color.FromArgb(252,184,74),new Point(256,65),new Point(310,191),new Point(350,139),new Point(381,308),new Point(327,414),new Point(181,414),new Point(128,309),new Point(165,173),new Point(211,220));
          Poly(g,Color.FromArgb(224,76,48),new Point(256,173),new Point(322,320),new Point(293,399),new Point(212,399),new Point(184,323));
          Poly(g,Color.FromArgb(255,235,152),new Point(256,267),new Point(287,362),new Point(256,407),new Point(224,362));
        } else if(id=="riftbound") {
          Poly(g,Color.FromArgb(46,63,133),new Point(256,67),new Point(405,255),new Point(256,442),new Point(107,255));
          Poly(g,Color.FromArgb(173,165,255),new Point(256,108),new Point(356,255),new Point(256,405),new Point(156,255));
          Poly(g,Color.FromArgb(39,216,228),new Point(256,160),new Point(310,255),new Point(256,352),new Point(205,255));
          using(var p=new Pen(Color.FromArgb(246,215,141),10)){g.DrawArc(p,99,137,314,237,15,140);g.DrawArc(p,99,137,314,237,195,140);}
        } else {
          Poly(g,Color.FromArgb(32,63,105),new Point(137,176),new Point(375,176),new Point(411,363),new Point(318,422),new Point(193,422),new Point(100,363));
          Poly(g,Color.FromArgb(237,241,246),new Point(161,160),new Point(351,160),new Point(363,335),new Point(305,390),new Point(207,390),new Point(149,335));
          Poly(g,Color.FromArgb(240,192,74),new Point(105,84),new Point(256,207),new Point(407,84),new Point(327,221),new Point(185,221));
          Poly(g,Color.FromArgb(27,62,87),new Point(171,239),new Point(341,239),new Point(316,281),new Point(196,281));
          using(var p=new Pen(Color.FromArgb(109,246,195),10))g.DrawLine(p,193,256,319,256);
          Poly(g,Color.FromArgb(217,70,72),new Point(234,304),new Point(278,304),new Point(289,370),new Point(223,370));
        }
      }
      return bitmap;
    }
  }
}
