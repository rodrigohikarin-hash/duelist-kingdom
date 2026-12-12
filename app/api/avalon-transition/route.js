// The one-time identity transfer has finished. No administrative operation remains exposed.
export function POST() {
  return Response.json({error:'Não encontrado.'},{status:404,headers:{'Cache-Control':'no-store'}});
}
