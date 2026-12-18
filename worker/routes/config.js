// GET /api/config   -> { googleClientId }
// Datos PÚBLICOS que necesita la web para arrancar (el Client ID de Google no es secreto: va en la página de todos modos).
// Así, si la web se compila sin VITE_GOOGLE_CLIENT_ID, lo pide aquí y el inicio de sesión sigue funcionando.
import { json, rejectMethod } from '../../server/http.js'

export default async function handler({ request, env }) {
  const notAllowed = rejectMethod(request, ['GET'])
  if (notAllowed) return notAllowed
  return json({ googleClientId: env.GOOGLE_CLIENT_ID?.trim() || null }, 200, { 'Cache-Control': 'public, max-age=3600' })
}
