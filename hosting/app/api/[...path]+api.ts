/** The search service (src/lib/search/api.ts), as it runs on Expo Hosting. Keys come from the project's environment there. */
import { handleApi } from '../../server/search.js';

/** Expo Hosting's fetch has to be called plainly, and refuses these two browser-only options. A server has no cookies or referrer to hold back anyway. */
const plainFetch = ((url: string, init: RequestInit = {}) => {
  const { credentials: _c, referrerPolicy: _r, ...rest } = init;
  return fetch(url, rest);
}) as typeof fetch;

async function answer(request: Request): Promise<Response> {
  // Inside, the request carries this deployment's own address; the app checks
  // questions against the address people actually use.
  const url = new URL(request.url);
  const host = request.headers.get('X-Forwarded-Host') ?? url.host;
  const local = /^localhost(:\d+)?$/.test(host);
  const body = request.method === 'POST' ? await request.arrayBuffer() : undefined;
  if (body && body.byteLength > 3_000_000) return new Response(null, { status: 413 });
  const headers = new Headers();
  for (const h of ['Content-Type', 'Origin', 'Authorization']) {
    const v = request.headers.get(h);
    if (v) headers.set(h, v);
  }
  return handleApi(new Request(`${local ? 'http' : 'https'}://${host}${url.pathname}${url.search}`, { method: request.method, headers, ...(body ? { body } : {}) }), {
    env: { ...process.env, REQUIRE_SIGN_IN: '1' },
    fetch: plainFetch,
    client: request.headers.get('X-Real-IP') ?? undefined,
  });
}

export const GET = answer;
export const POST = answer;
/** No other site may use the service: without this, Expo Hosting would allow them all. */
export const OPTIONS = () => new Response(null, { status: 204 });
