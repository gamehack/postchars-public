import { canonicalRedirectResponse, ensureSecurityHeaders, shouldSendHsts } from './canonical-request.js';

// Runs in front of static HTML. Asset routes are excluded in public/_routes.json
// so CSS, scripts and the isolated ad frames keep the static _headers pipeline.
export async function onRequest(context) {
  try {
    const redirect = canonicalRedirectResponse(context.request.url, context.request.headers);
    if (redirect) return redirect;
  } catch {
    // A redirect bug must not turn the static site into an error page.
  }

  const response = await context.next();
  try {
    return ensureSecurityHeaders(response, shouldSendHsts(context.request.url, context.request.headers));
  } catch {
    return response;
  }
}
