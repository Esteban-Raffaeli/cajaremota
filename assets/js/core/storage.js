export function leerJson(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function guardarJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function leerTexto(key, fallback = null) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function guardarTexto(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {}
}

export function borrarClaves(keys) {
  for (const k of keys) {
    try {
      localStorage.removeItem(k);
    } catch {}
  }
}
