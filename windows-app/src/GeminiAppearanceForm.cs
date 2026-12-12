using System;
using System.Diagnostics;
using System.Drawing;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
namespace AvalonDesktop {
  public sealed class GeminiAppearanceForm:Form {
    readonly TextBox key=new TextBox{Width=510,UseSystemPasswordChar=true,MaxLength=256},model=new TextBox{Width=280,Text="gemini-3.8-flash",MaxLength=80};
    readonly TextBox prompt=new TextBox{Multiline=true,Height=90,Width=720,MaxLength=3000,ScrollBars=ScrollBars.Vertical};
    readonly CheckBox remember=new CheckBox{Text="Salvar chave protegida neste usuário Windows",AutoSize=true};
    readonly Button generate=Button("Gerar prévia com Gemini"),apply=Button("Aplicar aparência"),cancel=Button("Cancelar geração"),undo=Button("Desfazer última aplicação"),reset=Button("Restaurar padrão claro");
    readonly Label feedback=new Label{Dock=DockStyle.Bottom,Height=64,Padding=new Padding(14,8,14,5)};
    readonly Panel preview=new Panel{Height=220,Width=720,BorderStyle=BorderStyle.FixedSingle};
    readonly Action<AppearanceTheme> onApply;
    AppearanceTheme candidate,current;
    CancellationTokenSource pending;
    bool busy;
    public GeminiAppearanceForm(AppearanceTheme initial,Action<AppearanceTheme> update){
      current=initial;onApply=update;Text="Avalon — Personalizar aparência com Gemini";ClientSize=new Size(790,850);MinimumSize=new Size(760,680);StartPosition=FormStartPosition.CenterParent;Font=new Font("Segoe UI",10);BackColor=Color.FromArgb(233,240,242);
      var body=new FlowLayoutPanel{Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true,Padding=new Padding(16)};
      Add(body,"Descreva como você quer o Avalon",16,true);
      Add(body,"O Gemini propõe cores, fonte, tamanho do texto, cantos e largura do menu. Confira a prévia antes de aplicar. As telas online mantêm o visual do site.");
      Add(body,"Chave da API Gemini");key.Text=Appearance.LoadKey();remember.Checked=key.Text.Length>0;body.Controls.Add(key);body.Controls.Add(remember);
      var forget=Button("Esquecer chave salva");forget.Click+=(s,e)=>{try{Appearance.ForgetKey();key.Clear();remember.Checked=false;feedback.Text="Chave salva removida deste usuário Windows.";}catch(Exception){feedback.Text="Não foi possível remover a chave salva. Confira as permissões.";}};body.Controls.Add(forget);
      var link=new LinkLabel{Text="Obter ou consultar minha chave no Google AI Studio",AutoSize=true};link.LinkClicked+=(s,e)=>Process.Start(new ProcessStartInfo("https://aistudio.google.com/apikey"){UseShellExecute=true});body.Controls.Add(link);
      Add(body,"Modelo Gemini");body.Controls.Add(model);
      Add(body,"Seu pedido visual");prompt.Text="Quero um tema escuro, com destaque roxo e dourado, texto bem legível e cantos arredondados.";body.Controls.Add(prompt);
      Add(body,"Ao gerar, o texto acima e o tema atual serão enviados à API do Google. O uso depende da sua chave e cota. Nenhum torneio, saldo ou cadastro é enviado.");
      var actions=new FlowLayoutPanel{Width=720,Height=48};actions.Controls.Add(generate);actions.Controls.Add(cancel);body.Controls.Add(actions);
      Add(body,"Prévia da aparência",12,true);body.Controls.Add(preview);
      var bottom=new FlowLayoutPanel{Dock=DockStyle.Bottom,Height=88,Padding=new Padding(14,3,14,3)};bottom.Controls.Add(apply);bottom.Controls.Add(undo);bottom.Controls.Add(reset);
      Controls.Add(body);Controls.Add(bottom);Controls.Add(feedback);apply.Enabled=cancel.Enabled=false;Render(initial);
      generate.Click+=async(s,e)=>await Generate();cancel.Click+=(s,e)=>{if(pending!=null)pending.Cancel();};
      foreach(var field in new[]{key,model,prompt})field.TextChanged+=(s,e)=>{candidate=null;apply.Enabled=false;};
      apply.Click+=(s,e)=>{if(candidate==null)return;Commit(candidate,"Aparência aplicada e salva. Você pode desfazer a última aplicação.");};
      undo.Click+=(s,e)=>{try{current=Appearance.Undo();candidate=null;apply.Enabled=false;Render(current);onApply(current);feedback.Text="Aparência anterior restaurada.";}catch(Exception error){feedback.Text=error.Message;}};
      reset.Click+=(s,e)=>Commit(AppearanceTheme.Default(false),"Aparência padrão restaurada.");
      FormClosing+=(s,e)=>{if(busy){if(pending!=null)pending.Cancel();e.Cancel=true;feedback.Text="Cancelando a geração. Feche novamente quando terminar.";}};
      Shown+=(s,e)=>{var area=Screen.FromControl(this).WorkingArea;Width=Math.Min(Width,area.Width-24);Height=Math.Min(Height,area.Height-24);Left=area.Left+(area.Width-Width)/2;Top=area.Top+(area.Height-Height)/2;};
    }
    static Button Button(string text){return new Button{Text=text,AutoSize=true,Height=38,MinimumSize=new Size(100,38),Margin=new Padding(3)};}
    static void Add(FlowLayoutPanel body,string text,float size=10,bool bold=false){body.Controls.Add(new Label{Text=text,AutoSize=true,MaximumSize=new Size(720,0),Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular),Margin=new Padding(0,7,0,5)});}
    void Render(AppearanceTheme p){
      while(preview.Controls.Count>0)preview.Controls[0].Dispose();preview.BackColor=p.Background;preview.ForeColor=p.Text;
      var sidebar=new Label{Dock=DockStyle.Left,Width=Math.Min(220,p.NavigationWidth),Text="AVALON\n\nTorneios\n\nRanking\n\nProdutos\n\nCréditos",BackColor=p.Sidebar,ForeColor=p.Text,Padding=new Padding(14),Font=new Font(p.FontFamily,p.FontSize)};
      var content=new Panel{Dock=DockStyle.Fill,BackColor=p.Background,Padding=new Padding(14)};
      var label=new Label{Text=p.Name+"\n\nPrévia de torneios e classificação",Dock=DockStyle.Top,Height=65,ForeColor=p.Text,Font=new Font(p.FontFamily,p.FontSize+2,FontStyle.Bold)};
      var field=new TextBox{Text="Buscar torneio…",Dock=DockStyle.Top,BackColor=p.Surface,ForeColor=p.Text,Font=new Font(p.FontFamily,p.FontSize)};
      var button=new ModernButton{Text="Novo torneio",Primary=true,Dock=DockStyle.Bottom,Height=44,PreviewTheme=p,Font=new Font(p.FontFamily,p.FontSize)};
      content.Controls.Add(field);content.Controls.Add(label);content.Controls.Add(button);preview.Controls.Add(content);preview.Controls.Add(sidebar);
    }
    void Commit(AppearanceTheme p,string message){try{Appearance.Save(p);current=p;onApply(p);candidate=null;apply.Enabled=false;Render(p);feedback.Text=message;}catch(Exception){feedback.Text="Não foi possível salvar a aparência. Confira as permissões da pasta de configurações.";}}
    async Task Generate(){
      if(busy)return;busy=true;candidate=null;apply.Enabled=false;generate.Enabled=undo.Enabled=reset.Enabled=false;cancel.Enabled=true;feedback.Text="Gerando uma proposta visual com Gemini…";
      key.ReadOnly=model.ReadOnly=prompt.ReadOnly=true;
      using(pending=new CancellationTokenSource()){
        pending.CancelAfter(TimeSpan.FromSeconds(70));
        try{using(var api=new GeminiThemeClient()){candidate=await api.Generate(key.Text.Trim(),model.Text.Trim(),prompt.Text,current,pending.Token);}
          if(remember.Checked)Appearance.SaveKey(key.Text.Trim());
          Render(candidate);apply.Enabled=true;feedback.Text="Prévia pronta. Clique em Aplicar aparência para usar no Avalon.";
        }catch(OperationCanceledException){feedback.Text="Geração cancelada ou tempo de espera esgotado. A aparência atual foi preservada.";}
        catch(System.Net.Http.HttpRequestException){feedback.Text="Não foi possível conectar à API Gemini. Confira a internet e tente novamente.";}
        catch(Exception error){feedback.Text=error is ArgumentException||error is InvalidOperationException?error.Message:"Não foi possível gerar a aparência. O tema atual foi preservado.";}
        finally{pending=null;busy=false;key.ReadOnly=model.ReadOnly=prompt.ReadOnly=false;generate.Enabled=undo.Enabled=reset.Enabled=true;cancel.Enabled=false;}
      }
    }
  }
}
