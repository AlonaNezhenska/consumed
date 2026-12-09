/**
 * Cloudflare Pages Function: serves /api/* from the same search service the
 * dev server uses. Set the API keys as encrypted environment variables in the
 * Pages project (see .env.example); they never reach the browser.
 */
import { handleApi } from '../../src/lib/search/api';

interface Env {
  [key: string]: string | undefined;
}

export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleApi(context.request, {
    env: context.env,
    client: context.request.headers.get('CF-Connecting-IP') ?? undefined,
  });
