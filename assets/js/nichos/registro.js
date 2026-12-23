import { NICHOS_BASE } from './catalogo.js';

export class NicheRegistry {
  constructor(initial = NICHOS_BASE) {
    this.perfiles = [];
    initial.forEach(p => this.registrar(p, { prioridad: false }));
  }

  registrar(perfil, { prioridad = true } = {}) {
    const idx = this.perfiles.findIndex(x => x.id === perfil.id);
    if (idx >= 0) {
      this.perfiles[idx] = perfil;
    } else if (prioridad) {
      this.perfiles.unshift(perfil);
    } else {
      this.perfiles.push(perfil);
    }
  }

  resolverPorTipo(tipo) {
    const texto = String(tipo || '').trim();
    return (
      this.perfiles.find(p => p.patronTipo.test(texto)) ||
      this.perfiles.find(p => p.id === 'kiosco') ||
      this.perfiles[0]
    );
  }

  categoriasIniciales(tipo) {
    const perfil = this.resolverPorTipo(tipo);
    return (perfil.categoriasIniciales || []).map(([name, em]) => ({ name, em }));
  }

  listar() {
    return [...this.perfiles];
  }
}

export const nicheRegistry = new NicheRegistry();
