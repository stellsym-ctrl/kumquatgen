/* The Cloudflare entry point: hands `handle` the D1 store, the clock and
 * who is asking. See server/app.ts for the API. */
import { handle, D1Store, type D1 } from './app.ts';

export default {
  fetch(req: Request, env: { DB: D1; SALT?: string }): Promise<Response> {
    return handle(req, new D1Store(env.DB), Date.now(), req.headers.get('cf-connecting-ip') ?? 'unknown', env.SALT ?? '');
  }
};
