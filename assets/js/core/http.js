export function crearClienteApi({ baseUrl = 'api/', getToken = () => null, getDuenoHeader = () => null } = {}) {
  return async function api(ruta, datos) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    const dueno = getDuenoHeader(ruta);
    if (dueno) headers['X-Dueno'] = dueno;

    const r = await fetch(baseUrl + ruta, {
      method: datos ? 'POST' : 'GET',
      cache: 'no-store',
      headers,
      body: datos ? JSON.stringify(datos) : undefined,
    });

    let j;
    try {
      j = await r.json();
    } catch {
      j = { ok: false, error: 'El servidor no respondió bien. Probá de nuevo.' };
    }
    j.status = r.status;
    return j;
  };
}
