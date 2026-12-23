export const THEMES = {
  tomate: { n: 'Crema y tomate', bg: '#fff8ee', card: '#fffdf9', soft: '#f7ead6', ln: '#eedfca', tan: '#cdb79c', mu: '#7a6656', ink: '#2a1a12', ac: '#e63b2e', ac2: '#c92f23', onac: '#fff', side: '#2a1a12', sidetx: '#cdb79c' },
  noche: { n: 'Noche y amarillo', bg: '#f6f7fb', card: '#ffffff', soft: '#eceff7', ln: '#dfe3ee', tan: '#b9c1d6', mu: '#5b6480', ink: '#0f1b3d', ac: '#ffc93c', ac2: '#f0b400', onac: '#0f1b3d', side: '#0f1b3d', sidetx: '#b9c1d6' },
  lima: { n: 'Grafito y lima', bg: '#f7f7f5', card: '#ffffff', soft: '#eeeeea', ln: '#e2e2de', tan: '#c4c4bc', mu: '#666666', ink: '#161616', ac: '#c6f432', ac2: '#b3e01f', onac: '#161616', side: '#161616', sidetx: '#b5b5b0' },
  verde: { n: 'Verde caja', bg: '#f1f8f3', card: '#ffffff', soft: '#e3f1e8', ln: '#d4e8db', tan: '#a9cbb6', mu: '#557063', ink: '#0e2e1f', ac: '#18a058', ac2: '#128548', onac: '#fff', side: '#0e5e3a', sidetx: '#bfe0cc' },
  violeta: { n: 'Violeta y coral', bg: '#f7f5ff', card: '#ffffff', soft: '#ece8fb', ln: '#e4def7', tan: '#c3b9e6', mu: '#6c6390', ink: '#21143f', ac: '#ff7a59', ac2: '#f2603d', onac: '#fff', side: '#2b1b4d', sidetx: '#c3b9e6' },
  oscuro: { n: 'Modo oscuro', bg: '#0e1420', card: '#151d2c', soft: '#1d2738', ln: '#263042', tan: '#3a4a63', mu: '#8b97ab', ink: '#eef2f8', ac: '#3ea6ff', ac2: '#2b8ff0', onac: '#06101e', side: '#0a0f18', sidetx: '#8b97ab' },
};

export function aplicarTema(k) {
  const t = THEMES[k] || THEMES.tomate;
  Object.entries(t).forEach(([a, b]) => {
    if (a !== 'n') document.documentElement.style.setProperty('--' + a, b);
  });
}
