const root=document.querySelector('[data-player-profile]');
if(root){
  root.innerHTML=`<div class="profile-cover"><img data-profile-image="cover" alt="Sua capa de jogador" hidden><span class="profile-cover-label">SUA HISTÓRIA NO AVALON</span></div>
  <div class="profile-identity"><div class="profile-avatar"><span>EU</span><img data-profile-image="photo" alt="Sua foto de jogador" hidden></div><div><p class="eyebrow">PERFIL DO JOGADOR</p><h2>Meu perfil</h2><p>Deixe sua jornada com a sua cara.</p></div></div>
  <div class="profile-editors">${[['photo','Foto','Quadrada · JPEG, PNG ou WebP, até 5 MB.'],['cover','Capa','Panorâmica 3:1 · JPEG, PNG ou WebP, até 5 MB.']].map(([slot,label,hint])=>`<fieldset data-editor="${slot}" disabled><legend>${label}</legend><p>${hint}</p><label class="profile-file">Escolher ${label.toLowerCase()}<input type="file" data-file="${slot}" accept="image/jpeg,image/png,image/webp" aria-label="Escolher ${label.toLowerCase()}"></label><div class="profile-buttons"><button type="button" data-save="${slot}" hidden>Salvar ${label.toLowerCase()}</button><button type="button" data-cancel="${slot}" hidden>Cancelar</button><button type="button" data-remove="${slot}" hidden>Remover ${label.toLowerCase()}</button></div><p class="profile-feedback" data-feedback="${slot}" role="status" aria-live="polite"></p></fieldset>`).join('')}</div>
  <p class="profile-storage">As imagens ficam nesta conta do site. O recorte central ajusta a foto e a capa; elas não são sincronizadas com o programa do Windows.</p><p data-profile-status role="status" aria-live="polite">Carregando seu perfil…</p><button type="button" data-profile-retry hidden>Tentar novamente</button>`;
  const $=s=>root.querySelector(s),saved={photo:null,cover:null},pending={},previews={};
  function show(slot,url){const img=$(`[data-profile-image="${slot}"]`);img.hidden=!url;if(url)img.src=url;else img.removeAttribute('src');}
  function controls(slot){$(`[data-save="${slot}"]`).hidden=!pending[slot];$(`[data-cancel="${slot}"]`).hidden=!pending[slot];$(`[data-remove="${slot}"]`).hidden=!saved[slot];}
  function discard(slot){delete pending[slot];if(previews[slot])URL.revokeObjectURL(previews[slot]);delete previews[slot];$(`[data-file="${slot}"]`).value='';show(slot,saved[slot]);controls(slot);}
  async function request(url,options={}){const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',...options});const data=await response.json();if(!response.ok)throw Error(data.error||'Não foi possível salvar. Tente novamente.');return data;}
  async function load(){
    $('[data-profile-status]').textContent='Carregando seu perfil…';$('[data-profile-retry]').hidden=true;
    try{const data=await request('/api/player-profile');for(const slot of ['photo','cover']){saved[slot]=data[slot];discard(slot);$(`[data-editor="${slot}"]`).disabled=false;}$('[data-profile-status]').textContent='';}
    catch(error){$('[data-profile-status]').textContent=error.message;$('[data-profile-retry]').hidden=false;}
  }
  async function normalize(file,slot){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Escolha uma imagem JPEG, PNG ou WebP.');
    if(file.size>5*1024*1024)throw Error('Escolha uma imagem de até 5 MB.');
    const bitmap=await createImageBitmap(file);
    try{
      if(bitmap.width<32||bitmap.height<32||bitmap.width*bitmap.height>24000000)throw Error('Use uma imagem entre 32 pixels e 24 megapixels.');
      const canvas=document.createElement('canvas');canvas.width=slot==='photo'?512:1536;canvas.height=512;
      const g=canvas.getContext('2d');g.fillStyle='#ffffff';g.fillRect(0,0,canvas.width,canvas.height);
      const scale=Math.max(canvas.width/bitmap.width,canvas.height/bitmap.height),w=canvas.width/scale,h=canvas.height/scale;
      g.drawImage(bitmap,(bitmap.width-w)/2,(bitmap.height-h)/2,w,h,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.88));if(!blob)throw Error('Não foi possível preparar a imagem.');return blob;
    }finally{bitmap.close();}
  }
  for(const slot of ['photo','cover']){
    const editor=$(`[data-editor="${slot}"]`),feedback=$(`[data-feedback="${slot}"]`);
    $(`[data-file="${slot}"]`).addEventListener('change',async event=>{
      const file=event.target.files[0];if(!file)return;editor.disabled=true;
      try{const blob=await normalize(file,slot);discard(slot);pending[slot]=blob;previews[slot]=URL.createObjectURL(blob);show(slot,previews[slot]);controls(slot);feedback.textContent='Prévia pronta. Salve para confirmar.';}
      catch(error){feedback.textContent=error.message||'Não foi possível abrir a imagem.';event.target.value='';}
      finally{editor.disabled=false;}
    });
    $(`[data-cancel="${slot}"]`).onclick=()=>{discard(slot);feedback.textContent='Alteração cancelada.';};
    async function change(remove){
      editor.disabled=true;feedback.textContent=remove?'Removendo…':'Salvando…';
      try{const result=await request(`/api/player-profile/${slot}`,{method:remove?'DELETE':'PUT',headers:{'X-Profile-Edit':'1',...(!remove?{'Content-Type':'image/jpeg'}:{})},...(!remove?{body:pending[slot]}:{})});saved[slot]=result.url;discard(slot);feedback.textContent=remove?'Imagem removida.':'Imagem salva.';}
      catch(error){feedback.textContent=error.message;}
      finally{editor.disabled=false;}
    }
    $(`[data-save="${slot}"]`).onclick=()=>change(false);$(`[data-remove="${slot}"]`).onclick=()=>change(true);
  }
  $('[data-profile-retry]').onclick=load;
  window.addEventListener('pagehide',()=>Object.values(previews).forEach(url=>URL.revokeObjectURL(url)));
  window.addEventListener('pageshow',event=>{if(event.persisted)load();});
  load();
}
