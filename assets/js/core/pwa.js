export function registrarServiceWorker(swPath = 'sw.js') {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register(swPath).catch(() => {});
  }
}

export function esAppInstalada() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function esIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function esWebViewInApp() {
  return /FBAN|FBAV|Instagram|Line\/|WhatsApp|wv\)/i.test(navigator.userAgent);
}
