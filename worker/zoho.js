// Shared Zoho sign-in for the Worker (Campaigns list adds and the dashboard).
//
// Cloudflare secrets: ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET (Self Client at api-console.zoho.com)
// and ZOHO_REFRESH_TOKEN (from the Self Client's one-time code).
// Returns null when the secrets are missing; throws when Zoho rejects them.

// Trim: pasted secrets often carry a stray space, newline or quotes.
const clean = (v) => (v || '').trim().replace(/^["']|["']$/g, '').trim();

export async function getZohoAccessToken(env) {
  const id = clean(env.ZOHO_CLIENT_ID), secret = clean(env.ZOHO_CLIENT_SECRET), refresh = clean(env.ZOHO_REFRESH_TOKEN);
  if (!id || !secret || !refresh) return null;
  const params = new URLSearchParams({ refresh_token: refresh, client_id: id, client_secret: secret, grant_type: 'refresh_token' });
  // Zoho documents these as query parameters; try that first, then a form body.
  let token = await (await fetch(`https://accounts.zoho.com/oauth/v2/token?${params}`, { method: 'POST' })).json();
  if (!token.access_token) {
    token = await (await fetch('https://accounts.zoho.com/oauth/v2/token', { method: 'POST', body: params })).json();
  }
  if (!token.access_token) {
    // Safe hints only (never the values): a refresh token looks like 1000.<32>.<32> (70 characters).
    const hint = `refresh token: ${refresh.length} chars, starts "${refresh.slice(0, 5)}", dots ${refresh.split('.').length - 1}; client id: ${id.length} chars, starts "${id.slice(0, 5)}"`;
    throw new Error(`token: ${JSON.stringify(token)} (${hint})`);
  }
  return token.access_token;
}

// All Campaigns mailing lists ({ listname, listkey, noofcontacts, ... }).
export async function getCampaignsLists(accessToken) {
  const res = await fetch('https://campaigns.zoho.com/api/v1.1/getmailinglists?resfmt=JSON&range=100', {
    headers: { Authorization: `Zoho-oauthtoken ${accessToken}` },
  });
  const data = await res.json();
  if (!Array.isArray(data.list_of_details)) throw new Error(`lists: ${JSON.stringify(data).slice(0, 300)}`);
  return data.list_of_details;
}
