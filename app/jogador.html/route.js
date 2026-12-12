export function GET() {
  return new Response(null, {
    status: 302,
    headers: { Location: '/jogador', 'Cache-Control': 'no-store' },
  });
}
