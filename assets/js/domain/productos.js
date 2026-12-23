import { r3 } from '../core/formato.js';

export const sinCosto = p => p.cost == null || p.cost === '';

export const costoItem = i => (i.cost == null ? i.price : i.cost);

export function margenProducto(p) {
  if (sinCosto(p) || !(p.price > 0)) return null;
  return (p.price - p.cost) / p.price;
}

export const esStockBajo = p => p.stock <= p.min;

export function formatearStock(p) {
  if (p.unit === 'kg' || p.unit === 'm' || p.unit === 'l') {
    return `${r3(p.stock)} ${p.unit}`;
  }
  return `${p.stock} u.`;
}

export function nuevoIdProducto(prods) {
  let id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  while (prods.some(p => p.id === id)) id++;
  return id;
}

export function completarCostoEnVentas(sales, prod) {
  sales.forEach(s => {
    if (s.suc === prod.suc) {
      s.items.forEach(i => {
        if (i.code === prod.code && i.cost == null) i.cost = prod.cost;
      });
    }
  });
}
