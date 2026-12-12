(()=>{
 const id=window.AVALON_ACCOUNT_ID;if(!id)return;
 const rawFetch=window.fetch.bind(window),prefix='avalon:'+id+':';
 window.avalonStorage={getItem:k=>localStorage.getItem(prefix+k),setItem:(k,v)=>localStorage.setItem(prefix+k,v),removeItem:k=>localStorage.removeItem(prefix+k)};
 window.fetch=(input,options={})=>{const url=new URL(typeof input==='string'?input:input.url,location.href);if(url.origin===location.origin&&url.pathname.startsWith('/api/')){const headers=new Headers(options.headers||(input instanceof Request?input.headers:undefined));headers.set('x-avalon-account',id);options={...options,headers};}return rawFetch(input,options);};
 const exit=()=>{document.body?.replaceChildren();location.replace('/entrar');};
 if('BroadcastChannel'in window)new BroadcastChannel('avalon-auth').onmessage=exit;
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 document.addEventListener('visibilitychange',async()=>{if(!document.hidden){try{const r=await rawFetch('/api/avalon-me',{cache:'no-store'}),d=await r.json();if(!r.ok||d.user?.id!==id)exit();}catch{exit();}}});
})();
