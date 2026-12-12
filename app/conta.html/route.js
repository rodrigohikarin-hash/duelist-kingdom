// Keep old bookmarks in the Worker; a public conta.html asset would shadow /conta.
export function GET() {
  return new Response(null, {
    status: 302,
    headers: { Location: '/conta', 'Cache-Control': 'no-store' },
  });
}
