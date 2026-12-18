/**
 * Client ID de Google (es público). Primero el que se metió al compilar (VITE_GOOGLE_CLIENT_ID);
 * si la web se compiló sin él, se le pide al servidor una sola vez (/api/config) y se recuerda.
 */
let pending = null
let known = import.meta.env.VITE_GOOGLE_CLIENT_ID || null

export function getGoogleClientId() {
  if (known) return Promise.resolve(known)
  pending ??= fetch('/api/config')
    .then((r) => (r.ok ? r.json() : {}))
    .then((d) => { known = d.googleClientId || null; return known })
    .catch(() => null)
    .finally(() => { if (!known) pending = null }) // si falló, se reintenta la próxima vez
  return pending
}
