let id=window.AVALON_ACCOUNT_ID;
if(!id){const r=await fetch('/api/avalon-me',{cache:'no-store'});if(!r.ok){location.replace('/entrar?returnTo='+encodeURIComponent(location.pathname+location.search));throw Error('Entre na sua conta Avalon.');}id=(await r.json()).user.id;window.AVALON_ACCOUNT_ID=id;await import('./avalon-session.js');}
export const accountStorage=window.avalonStorage;
