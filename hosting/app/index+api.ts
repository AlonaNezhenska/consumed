/** The app itself, at the bare address. Written by build.mjs. */
import { headers, html } from '../server/page.js';

export const GET = () => new Response(html, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
