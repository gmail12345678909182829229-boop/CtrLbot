// Cloudflare Pages: copied to dist/_worker.js at build time.
import { relay } from './relay.mjs'

export default {
  fetch: (request, env) => (new URL(request.url).pathname.endsWith('/api.php') ? relay(request) : env.ASSETS.fetch(request))
}
