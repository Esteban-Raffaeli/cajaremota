import {
  definirNicho,
  UNIDAD_BLISTER,
  UNIDAD_KG,
  UNIDAD_LITRO,
  UNIDAD_METRO,
  UNIDAD_PACK,
  UNIDAD_U,
} from './base.js';

const CATS_GENERALES = [
  ['Almacén', '🛒'],
  ['Bebidas', '🥤'],
  ['Golosinas', '🍬'],
  ['Snacks', '🍟'],
  ['Cigarrillos', '🚬'],
  ['Limpieza', '🧼'],
];

export const NICHOS_BASE = [
  definirNicho({
    id: 'ferreteria',
    nombre: 'Ferretería',
    patronTipo: /ferreter/i,
    unidades: [UNIDAD_U, UNIDAD_KG, UNIDAD_METRO, UNIDAD_LITRO, UNIDAD_PACK],
    categoriasIniciales: [
      ['Tornillería', '🔩'],
      ['Herramientas', '🔧'],
      ['Pinturería', '🎨'],
      ['Electricidad', '⚡'],
      ['Plomería', '🚿'],
      ['Construcción', '🧱'],
    ],
    camposMeta: [
      { key: 'marca', label: 'Marca', type: 'text', max: 60, placeholder: 'Ej: Stanley' },
      { key: 'medida', label: 'Medida', type: 'text', max: 40, placeholder: 'Ej: 3/8" × 2"' },
      { key: 'ubicacion', label: 'Ubicación / Estante', type: 'text', max: 40, placeholder: 'Ej: Pasillo 2 · B4' },
    ],
  }),
  definirNicho({
    id: 'farmacia',
    nombre: 'Farmacia',
    patronTipo: /farmac/i,
    unidades: [UNIDAD_U, UNIDAD_KG, UNIDAD_BLISTER],
    categoriasIniciales: [
      ['Venta libre', '💊'],
      ['Recetados', '📋'],
      ['Perfumería', '🧴'],
      ['Cuidado personal', '🧼'],
      ['Bebés', '🍼'],
      ['Accesorios', '🩹'],
    ],
    camposMeta: [
      { key: 'droga', label: 'Droga / Principio activo', type: 'text', max: 80, placeholder: 'Ej: Ibuprofeno 600 mg' },
      { key: 'laboratorio', label: 'Laboratorio', type: 'text', max: 60, placeholder: 'Ej: Bagó' },
      { key: 'lote', label: 'Lote', type: 'text', max: 40, placeholder: 'Ej: L2409A' },
      { key: 'vto', label: 'Vencimiento', type: 'date' },
      { key: 'receta', label: 'Condición de venta', type: 'enum', options: ['libre', 'simple', 'archivada'] },
    ],
  }),
  definirNicho({
    id: 'carniceria',
    nombre: 'Carnicería',
    patronTipo: /carnic/i,
    unidades: [UNIDAD_U, UNIDAD_KG],
    categoriasIniciales: [
      ['Vacuno', '🥩'],
      ['Cerdo', '🥓'],
      ['Pollo', '🍗'],
      ['Embutidos', '🌭'],
      ['Elaborados', '🍔'],
      ['Carbón y anexos', '🔥'],
    ],
  }),
  definirNicho({
    id: 'polleria',
    nombre: 'Pollería',
    patronTipo: /poller/i,
    unidades: [UNIDAD_U, UNIDAD_KG],
    categoriasIniciales: [
      ...CATS_GENERALES,
      ['Pollería', '🍗'],
    ],
  }),
  definirNicho({
    id: 'verduleria',
    nombre: 'Verdulería',
    patronTipo: /verduler/i,
    unidades: [UNIDAD_U, UNIDAD_KG],
    categoriasIniciales: [
      ['Frutas', '🍎'],
      ['Verduras', '🥬'],
      ['Bolsas / Cajones', '📦'],
      ['Huevos y granja', '🥚'],
      ['Almacén', '🛒'],
    ],
  }),
  definirNicho({
    id: 'mayorista',
    nombre: 'Mayorista',
    patronTipo: /mayorist/i,
    unidades: [UNIDAD_U, UNIDAD_KG],
    categoriasIniciales: CATS_GENERALES,
  }),
  definirNicho({
    id: 'almacen',
    nombre: 'Despensa / Almacén',
    patronTipo: /almac|despens/i,
    unidades: [UNIDAD_U, UNIDAD_KG],
    categoriasIniciales: CATS_GENERALES,
  }),
  definirNicho({
    id: 'kiosco',
    nombre: 'Kiosco',
    patronTipo: /kiosc/i,
    unidades: [UNIDAD_U, UNIDAD_KG],
    categoriasIniciales: CATS_GENERALES,
  }),
];
