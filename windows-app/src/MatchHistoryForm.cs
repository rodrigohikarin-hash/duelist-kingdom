using System;
using System.Collections.Generic;
using System.Drawing;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace AvalonDesktop {
  public sealed class MatchHistoryForm : Form {
    readonly Func<string,string,int,Task<Dictionary<string,object>>> query;
    readonly ComboBox players=new ComboBox(),opponents=new ComboBox();
    readonly Label summary=new Label(),note=new Label(),pagination=new Label();
    readonly DataGridView totals=Grid(),matches=Grid();
    readonly Button previous=new Button(),next=new Button(),refresh=new Button();
    readonly Panel filters=new Panel();
    string playerKey="",opponentKey="";int page=1,pages=1,generation;bool rendering;
    sealed class Choice {public string Id;public string Label;public override string ToString(){return Label;}}
    public MatchHistoryForm(string gameName,Func<string,string,int,Task<Dictionary<string,object>>> load,string initialPlayer="") {
      query=load;playerKey=initialPlayer;
      Text="Histórico de confrontos — Avalon 2.24";Width=1160;Height=840;MinimumSize=new Size(880,700);StartPosition=FormStartPosition.CenterParent;Font=new Font("Segoe UI",10);BackColor=Color.FromArgb(233,240,242);
      var heading=new Label {Text=gameName+" · Histórico de confrontos · Todos os meses",Dock=DockStyle.Top,Height=45,Padding=new Padding(14,10,0,0),Font=new Font(Font.FontFamily,14,FontStyle.Bold)};
      filters.Dock=DockStyle.Top;filters.Height=92;
      var grid=new TableLayoutPanel {Dock=DockStyle.Fill,ColumnCount=3,RowCount=2,Padding=new Padding(14,2,14,10)};
      grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,50));grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,50));grid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,165));
      grid.RowStyles.Add(new RowStyle(SizeType.Absolute,24));grid.RowStyles.Add(new RowStyle(SizeType.Absolute,42));
      grid.Controls.Add(new Label {Text="Jogador",AutoSize=true},0,0);grid.Controls.Add(new Label {Text="Adversário",AutoSize=true},1,0);
      foreach(var combo in new[]{players,opponents}){combo.DropDownStyle=ComboBoxStyle.DropDownList;combo.Dock=DockStyle.Fill;combo.DropDownWidth=600;}
      refresh.Text="Atualizar histórico";refresh.Dock=DockStyle.Fill;grid.Controls.Add(players,0,1);grid.Controls.Add(opponents,1,1);grid.Controls.Add(refresh,2,1);filters.Controls.Add(grid);
      summary.Dock=DockStyle.Top;summary.Height=88;summary.Padding=new Padding(14,6,14,6);summary.Font=new Font(Font.FontFamily,12,FontStyle.Bold);
      var sections=new TableLayoutPanel {Dock=DockStyle.Fill,ColumnCount=1,RowCount=4,Padding=new Padding(14,0,14,0)};
      sections.RowStyles.Add(new RowStyle(SizeType.Absolute,30));sections.RowStyles.Add(new RowStyle(SizeType.Percent,40));sections.RowStyles.Add(new RowStyle(SizeType.Absolute,30));sections.RowStyles.Add(new RowStyle(SizeType.Percent,60));
      sections.Controls.Add(new Label {Text="Confrontos por adversário — dê dois cliques para comparar",AutoSize=true},0,0);sections.Controls.Add(totals,0,1);sections.Controls.Add(new Label {Text="Partidas registradas",AutoSize=true},0,2);sections.Controls.Add(matches,0,3);
      var footer=new FlowLayoutPanel {Dock=DockStyle.Bottom,Height=42,Padding=new Padding(14,4,14,0)};previous.Text="Anterior";next.Text="Próxima";previous.AutoSize=next.AutoSize=true;pagination.AutoSize=true;pagination.Padding=new Padding(10,7,10,0);footer.Controls.Add(previous);footer.Controls.Add(pagination);footer.Controls.Add(next);
      note.Dock=DockStyle.Bottom;note.Height=75;note.Padding=new Padding(14,6,14,4);note.Text="Carregando histórico…";
      Controls.Add(sections);Controls.Add(summary);Controls.Add(filters);Controls.Add(heading);Controls.Add(footer);Controls.Add(note);
      players.SelectedIndexChanged+=async(s,e)=>{if(rendering)return;playerKey=Id(players);opponentKey="";page=1;await LoadHistory(false);};
      opponents.SelectedIndexChanged+=async(s,e)=>{if(rendering)return;opponentKey=Id(opponents);page=1;await LoadHistory(false);};
      refresh.Click+=async(s,e)=>await LoadHistory(true);previous.Click+=async(s,e)=>{if(page>1){page--;await LoadHistory(false);}};next.Click+=async(s,e)=>{if(page<pages){page++;await LoadHistory(false);}};
      totals.CellDoubleClick+=async(s,e)=>{if(e.RowIndex<0)return;opponentKey=Convert.ToString(totals.Rows[e.RowIndex].Tag);page=1;await LoadHistory(false);};
      Shown+=async(s,e)=>await LoadHistory(true);
    }
    static string Id(ComboBox box){var item=box.SelectedItem as Choice;return item==null?"":item.Id;}
    static string Label(Dictionary<string,object> p){return J.Text(p,"name")+" · "+(J.Text(p,"rankingId")!=""?J.Text(p,"rankingId"):"sem ID — "+J.Text(p,"eventName"));}
    static DataGridView Grid(){return new DataGridView {Dock=DockStyle.Fill,ReadOnly=true,AllowUserToAddRows=false,AllowUserToDeleteRows=false,RowHeadersVisible=false,AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.Fill,SelectionMode=DataGridViewSelectionMode.FullRowSelect,MultiSelect=false,BackgroundColor=Color.White,RowTemplate={Height=38},ColumnHeadersHeight=46,ColumnHeadersHeightSizeMode=DataGridViewColumnHeadersHeightSizeMode.DisableResizing,AutoSizeRowsMode=DataGridViewAutoSizeRowsMode.None};}
    async Task LoadHistory(bool autoSelect){
      int token=++generation;filters.Enabled=previous.Enabled=next.Enabled=false;note.Text="Consultando confrontos…";
      try{
        var data=await query(playerKey,opponentKey,page);if(IsDisposed||token!=generation)return;
        var all=J.Rows(data,"players");
        if(autoSelect&&playerKey==""&&all.Count>0){playerKey=J.Text(all[0],"id");data=await query(playerKey,opponentKey,1);if(IsDisposed||token!=generation)return;}
        rendering=true;
        try{
          var who=J.Obj(data,"player");var other=J.Obj(data,"opponent");playerKey=J.Text(who,"id");opponentKey=J.Text(other,"id");
          players.Items.Clear();opponents.Items.Clear();players.Items.Add(new Choice {Id="",Label="Escolha um jogador"});opponents.Items.Add(new Choice {Id="",Label="Todos os adversários"});
          foreach(var p in all){string id=J.Text(p,"id");players.Items.Add(new Choice {Id=id,Label=Label(p)});if(id!=playerKey)opponents.Items.Add(new Choice {Id=id,Label=Label(p)});}
          players.SelectedIndex=0;opponents.SelectedIndex=0;for(int i=0;i<players.Items.Count;i++)if(((Choice)players.Items[i]).Id==playerKey)players.SelectedIndex=i;for(int i=0;i<opponents.Items.Count;i++)if(((Choice)opponents.Items[i]).Id==opponentKey)opponents.SelectedIndex=i;
          var s=J.Obj(data,"summary");string leader=J.Text(s,"leader");
          summary.Text=playerKey==""?"Escolha um jogador para consultar seu histórico.":J.Text(who,"name")+" · "+J.Int(s,"total")+" confrontos · Vitórias: "+J.Int(s,"wins")+" · Vitórias dos adversários: "+J.Int(s,"losses")+" · Empates: "+J.Int(s,"draws")+" · Derrotas duplas: "+J.Int(s,"doubleLosses")+"\r\n"+(J.Int(s,"total")==0?"Nenhum confronto com resultado registrado.":opponentKey==""?"Escolha um adversário para comparar quem venceu mais.":leader=="tied"?"Mesmo número de vitórias dos dois lados.":(leader=="player"?J.Text(who,"name"):J.Text(other,"name"))+" venceu mais vezes.");
          totals.Rows.Clear();totals.Columns.Clear();foreach(string h in new[]{"Adversário","Confrontos","Vitórias do jogador","Vitórias do adversário","Empates","Derrotas duplas"})totals.Columns.Add("c"+totals.Columns.Count,h);
          foreach(var p in J.Rows(data,"opponents")){int row=totals.Rows.Add(Label(p),J.Int(p,"total"),J.Int(p,"wins"),J.Int(p,"losses"),J.Int(p,"draws"),J.Int(p,"doubleLosses"));totals.Rows[row].Tag=J.Text(p,"id");}
          matches.Rows.Clear();matches.Columns.Clear();foreach(string h in new[]{"Data","Torneio","Rodada / mesa","Adversário","Resultado","Placar de jogos"})matches.Columns.Add("c"+matches.Columns.Count,h);
          foreach(var m in J.Rows(data,"matches")){var rival=J.Obj(m,"opponent");string outcome=J.Text(m,"outcome");string result=outcome=="win"?J.Text(who,"name")+" venceu":outcome=="loss"?J.Text(rival,"name")+" venceu":outcome=="draw"?"Empate":"Derrota dupla";string score=m.ContainsKey("gamesFor")&&m["gamesFor"]!=null&&m["gamesAgainst"]!=null?J.Int(m,"gamesFor")+"–"+J.Int(m,"gamesAgainst")+(J.Int(m,"gameDraws")>0?" ("+J.Int(m,"gameDraws")+" E)":""):"—";matches.Rows.Add(J.Text(m,"date"),J.Text(m,"eventName"),(J.Text(m,"phase")=="cut"?"Top Cut · ":"")+J.Int(m,"round")+" / "+J.Int(m,"table"),J.Text(rival,"name"),result,score);}
          page=J.Int(data,"page");pages=J.Int(data,"pages");pagination.Text="Página "+page+" de "+pages+" · "+J.Int(data,"total")+" partida(s)";
          note.Text="Todos os meses do jogo e da loja selecionados. Byes e mesas pendentes não contam.\r\nO ID do ranking une o histórico entre torneios; sem ID, o registro é específico do torneio.\r\nO histórico acompanha o backup completo do banco e reflete correções de resultados.";
        }finally{rendering=false;}
      }catch(Exception error){if(!IsDisposed&&token==generation){totals.Rows.Clear();matches.Rows.Clear();summary.Text="Não foi possível consultar o histórico.";note.Text=error.Message+" Use Atualizar histórico para tentar novamente.";}}
      finally{if(!IsDisposed&&token==generation){filters.Enabled=true;previous.Enabled=page>1;next.Enabled=page<pages;opponents.Enabled=playerKey!="";}}
    }
  }
}
