export const UNIDAD_U = {
  codigo: 'u',
  etiqueta: 'Unidad',
  sufijoPrecio: '',
  sufijoStock: ' u.',
  esFraccionable: false,
  paso: 1,
  atajosCantidad: [],
};

export const UNIDAD_KG = {
  codigo: 'kg',
  etiqueta: 'Kilo (balanza)',
  sufijoPrecio: ' /kg',
  sufijoStock: ' kg',
  esFraccionable: true,
  paso: 0.005,
  atajosCantidad: [0.25, 0.5, 1, 1.5, 2],
};

export const UNIDAD_METRO = {
  codigo: 'm',
  etiqueta: 'Metro (por corte)',
  sufijoPrecio: ' /m',
  sufijoStock: ' m',
  esFraccionable: true,
  paso: 0.1,
  atajosCantidad: [0.5, 1, 2, 5, 10],
};

export const UNIDAD_LITRO = {
  codigo: 'l',
  etiqueta: 'Litro (suelto)',
  sufijoPrecio: ' /L',
  sufijoStock: ' L',
  esFraccionable: true,
  paso: 0.25,
  atajosCantidad: [0.5, 1, 2, 4, 5],
};

export const UNIDAD_PACK = {
  codigo: 'pack',
  etiqueta: 'Pack / Caja',
  sufijoPrecio: ' /pack',
  sufijoStock: ' pack',
  esFraccionable: false,
  paso: 1,
  atajosCantidad: [],
};

export const UNIDAD_BLISTER = {
  codigo: 'blister',
  etiqueta: 'Blíster',
  sufijoPrecio: ' /blíster',
  sufijoStock: ' bl.',
  esFraccionable: false,
  paso: 1,
  atajosCantidad: [],
};

/**
 * Crea un perfil de nicho inmutable compatible con NicheRegistry.
 */
export function definirNicho({
  id,
  nombre,
  patronTipo,
  unidades = [UNIDAD_U, UNIDAD_KG],
  categoriasIniciales = [],
  camposMeta = [],
}) {
  const unitMap = Object.fromEntries(unidades.map(u => [u.codigo, u]));
  return {
    id,
    nombre,
    patronTipo,
    unidades,
    categoriasIniciales,
    camposMeta,
    unidadDe(codigo) {
      return unitMap[codigo] || unitMap.u || unidades[0];
    },
    esFraccionable(codigo) {
      return !!this.unidadDe(codigo)?.esFraccionable;
    },
    sanitizarUnidad(codigo) {
      return unitMap[codigo] ? codigo : 'u';
    },
    limpiarMeta(raw) {
      if (!raw || typeof raw !== 'object' || !camposMeta.length) return null;
      const out = {};
      for (const campo of camposMeta) {
        const val = raw[campo.key];
        if (val === undefined || val === null || val === '') continue;
        if (campo.type === 'number') {
          const n = +val;
          if (Number.isFinite(n) && n >= (campo.min ?? 0)) out[campo.key] = n;
        } else if (campo.type === 'enum') {
          const s = String(val).trim();
          if ((campo.options || []).includes(s)) out[campo.key] = s;
        } else if (campo.type === 'date') {
          const s = String(val).trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) out[campo.key] = s;
        } else {
          const s = String(val).trim().slice(0, campo.max || 80);
          if (s) out[campo.key] = s;
        }
      }
      return Object.keys(out).length ? out : null;
    },
  };
}
