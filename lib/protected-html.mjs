import {env} from 'cloudflare:workers';
import {hostedAuth} from './avalon-auth.mjs';
export async function protectedHtml(request,html){
 const session=await hostedAuth(env).api.getSession({headers:request.headers});
 if(!session) return new Response(null,{status:302,headers:{Location:'/entrar?returnTo='+encodeURIComponent(new URL(request.url).pathname+new URL(request.url).search),'Cache-Control':'no-store'}});
 const init='<script>window.AVALON_ACCOUNT_ID='+JSON.stringify(session.user.id).replaceAll('<','\\u003c')+'</script><script src="/avalon-session.js"></script>';
 return new Response(html.replace('<head>','<head>'+init),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
