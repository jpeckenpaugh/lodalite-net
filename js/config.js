// Wire base URL: production Worker, local Wrangler dev, or ?wire= override.
function resolveWireUrl() {
  const params = new URLSearchParams(window.location.search);
  const override = params.get('wire');
  if (override) return override.replace(/\/+$/, '');
  const host = window.location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (local) return 'ws://localhost:8787';
  return 'wss://wire.lodalite.net';
}

export const WIRE_URL = resolveWireUrl();
export const SITE_URL = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}`;

export function tableShareUrl(game, tableId) {
  return `${SITE_URL}table.html?game=${encodeURIComponent(game)}&table=${encodeURIComponent(tableId)}`;
}
