// Wire base URL: production Worker, local Wrangler dev, or ?wire= override.
const params = new URLSearchParams(window.location.search);
export const WIRE_OVERRIDE = params.get('wire');

function resolveWireUrl() {
  if (WIRE_OVERRIDE) return WIRE_OVERRIDE.replace(/\/+$/, '');
  const host = window.location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (local) return 'ws://localhost:8787';
  return 'wss://wire.lodalite.net';
}

export const WIRE_URL = resolveWireUrl();
export const SITE_URL = `${window.location.origin}/`;

export function appendWireOverride(url) {
  if (!WIRE_OVERRIDE) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}wire=${encodeURIComponent(WIRE_OVERRIDE)}`;
}

export function tableShareUrl(game, tableId) {
  const url = `${SITE_URL}table.html?game=${encodeURIComponent(game)}&table=${encodeURIComponent(tableId)}`;
  return appendWireOverride(url);
}
