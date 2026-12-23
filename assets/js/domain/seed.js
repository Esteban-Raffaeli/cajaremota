import { DAY, sod } from '../core/formato.js';
import { CFGDEF, cobro } from './medios-pago.js';
import { mkCierre } from './cierres.js';

export const SEED = [
  ['7790001000011', 'Gaseosa cola 500 ml', 'Bebidas', 'u', 1100, 700, 48, 10, '🥤', 9],
  ['7790001000028', 'Agua mineral 500 ml', 'Bebidas', 'u', 800, 450, 60, 12, '💧', 8],
  ['7790001000035', 'Cerveza lata 473 ml', 'Bebidas', 'u', 1600, 1050, 36, 12, '🍺', 6],
  ['7790001000042', 'Jugo en polvo', 'Bebidas', 'u', 350, 180, 40, 10, '🧃', 3],
  ['7790002000010', 'Alfajor triple', 'Golosinas', 'u', 900, 520, 4, 8, '🍫', 10],
  ['7790002000027', 'Chicles', 'Golosinas', 'u', 600, 300, 30, 10, '🍬', 5],
  ['7790002000034', 'Chocolate 80 g', 'Golosinas', 'u', 1250, 800, 18, 6, '🍫', 4],
  ['7790003000019', 'Papas fritas 80 g', 'Snacks', 'u', 950, 600, 30, 8, '🍟', 5],
  ['7790004000018', 'Yerba mate 1 kg', 'Almacén', 'u', 3900, 2900, 14, 5, '🧉', 4],
  ['7790004000025', 'Azúcar 1 kg', 'Almacén', 'u', 1300, 950, 20, 6, '🍚', 3],
  ['7790004000032', 'Fideos 500 g', 'Almacén', 'u', 1100, 700, 26, 8, '🍝', 3],
  ['7790004000049', 'Aceite 900 ml', 'Almacén', 'u', 2600, 1950, 3, 5, '🫒', 2],
  ['7790004000056', 'Leche 1 L', 'Almacén', 'u', 1400, 1050, 24, 10, '🥛', 6],
  ['7790005000017', 'Cigarrillos x20', 'Cigarrillos', 'u', 3800, 3300, 40, 10, '🚬', 7],
  ['2000001', 'Pollo entero', 'Pollería', 'kg', 4200, 3000, 35, 8, '🍗', 5],
  ['2000002', 'Pechuga', 'Pollería', 'kg', 7500, 5400, 12, 4, '🍗', 3],
  ['2000003', 'Milanesa de pollo', 'Pollería', 'kg', 8900, 6200, 9, 3, '🥩', 3],
  ['7790006000016', 'Huevos maple x30', 'Pollería', 'u', 6500, 5000, 8, 3, '🥚', 2],
];

export function rng(seedVal) {
  let s = seedVal;
  return () => {
    s |= 0;
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function pickW(list, weightFn, rand) {
  const s = list.reduce((a, x) => a + weightFn(x), 0);
  let r = rand() * s;
  for (const x of list) {
    r -= weightFn(x);
    if (r <= 0) return x;
  }
  return list[0];
}

export function generarDatosDemoCaja() {
  const R = rng(7);
  const now = Date.now();
  const t0 = sod(now);
  const cfg = CFGDEF();
  const sucs = [
    { id: 1, name: 'Casa central', addr: 'Av. San Martín 1234', pv: 1, emp: 'Juan' },
    { id: 2, name: 'Sucursal Norte', addr: 'Belgrano 560', pv: 2, emp: 'Sofía' },
  ];
  const P = [];
  let pid = 1;
  sucs.forEach((s, k) => SEED.forEach(a => P.push({
    id: pid++,
    suc: s.id,
    code: a[0],
    name: a[1],
    sec: a[2],
    unit: a[3],
    price: a[4],
    cost: a[5],
    stock: k ? Math.max(1, Math.round(a[6] * (0.4 + R() * 0.6))) : a[6],
    min: a[7],
    em: a[8],
    w: a[9],
  })));
  P.find(p => p.suc === 2 && p.code === '7790006000016').cost = null;

  const S = [];
  const C = [];
  const last = {};
  const num = {};
  const HW = [0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 4, 5, 8, 8, 5, 4, 4, 5, 7, 9, 8, 6, 3, 1];

  sucs.forEach((su, k) => {
    const PS = P.filter(p => p.suc === su.id);
    const vol = k ? 0.55 : 1;
    num[su.id] = 1240 + k * 300;

    for (let d = 29; d >= 0; d--) {
      const day = t0 - d * DAY;
      const wd = new Date(day).getDay();
      const n = Math.round((wd === 0 || wd === 6 ? 50 : 36) * vol * (0.8 + R() * 0.4));
      const ts = [];
      for (let i = 0; i < n; i++) {
        const h = pickW([...HW.keys()], idx => HW[idx], R);
        ts.push(day + h * 36e5 + Math.floor(R() * 36e5));
      }
      ts.sort((a, b) => a - b).forEach(t => {
        if (t > now) return;
        const kk = 1 + Math.floor(R() * R() * 4);
        const it = [];
        for (let j = 0; j < kk; j++) {
          const p = pickW(PS, x => x.w, R);
          if (it.find(x => x.code === p.code)) continue;
          const q = p.unit === 'kg' ? Math.round((0.5 + R() * 2) * 4) / 4 : 1 + Math.floor(R() * R() * 3);
          it.push({ code: p.code, name: p.name, sec: p.sec, unit: p.unit, qty: q, price: p.price, cost: p.cost });
        }
        const m = pickW([['cash', 40], ['debit', 20], ['transfer', 18], ['qr', 14], ['credit', 8]], x => x[1], R)[0];
        const cn = m === 'credit' ? [1, 3, 3, 6][Math.floor(R() * 4)] : 0;
        const sub = Math.round(it.reduce((a, i) => a + i.price * i.qty, 0));
        const c = cobro(sub, m, cn, cfg);
        S.push({ id: S.length + 1, suc: su.id, num: num[su.id]++, ts: t, items: it, ...c, method: m, user: su.emp });
      });

      if (d > 0) {
        const from = C.filter(c => c.suc === su.id).at(-1)?.ts || 0;
        const to = day + 22.5 * 36e5;
        const L = S.filter(s => s.suc === su.id && s.ts > from && s.ts <= to);
        const diff = [0, 0, 0, 0, -500, 200, -1200, 0, 100][Math.floor(R() * 9)];
        C.push(mkCierre(L, su.id, from, to, null, su.emp, C.length + 1, diff));
      }
    }
    last[su.id] = C.filter(c => c.suc === su.id).at(-1)?.ts || 0;
  });

  return {
    biz: {
      name: 'Kiosco Don Pepe',
      cuit: '20-12345678-9',
      addr: 'Av. San Martín 1234, CABA',
      tel: '11 2345-6789',
      foot: '¡Gracias por su compra!',
    },
    pw: '1234#',
    sucs,
    act: 1,
    prods: P,
    sales: S,
    cierres: C,
    lastClose: last,
    num,
    cfg,
    clientes: [
      { id: 'c1', name: 'Marta (la de la esquina)', tel: '11 5555-0101', tope: 30000, upd: 1 },
      { id: 'c2', name: 'Rubén, taller', tel: '', tope: 0, upd: 1 },
      { id: 'c3', name: 'Lucía Gómez', tel: '11 5555-0199', tope: 20000, upd: 1 },
    ],
    fiado: [
      ['f1', 'c1', 9, 'saldo', 8500, 'Cuaderno de noviembre'],
      ['f2', 'c1', 3, 'pago', 5000],
      ['f3', 'c2', 6, 'saldo', 12400],
      ['f4', 'c3', 8, 'saldo', 6000],
      ['f5', 'c3', 2, 'pago', 6000],
    ].map(([id, cli, d, tipo, monto, nota]) => ({
      id,
      cli,
      ts: t0 - d * DAY + 11 * 36e5,
      tipo,
      monto,
      method: tipo === 'pago' ? 'cash' : undefined,
      suc: 1,
      user: 'Juan',
      nota,
      upd: 1,
    })),
  };
}

export function generarDatosDemoAdmin() {
  const R = rng(11);
  const pick = a => a[Math.floor(R() * a.length)];
  const now = Date.now();
  const tipos = ['Kiosco', 'Maxikiosco', 'Despensa', 'Almacén', 'Pollería', 'Autoservicio', 'Minimercado', 'Distribuidora', 'Mayorista', 'Kiosco'];
  const noms = ['La Esquina', 'El Sol', 'Lo de Marta', 'San Cayetano', 'Los Amigos', 'El Trébol', 'La Estrella', 'Don Tito', 'El Puente', 'La Rueda', 'Mi Barrio', 'El Faro', 'Las Palmeras', 'Don Pepe', 'La Familia', 'El Paso', 'Los Hermanos', 'Santa Rita', 'La Placita', 'El Rincón', 'Del Centro', 'La Unión', 'El Galpón', 'Doña Rosa', 'El Ombú', 'La Parada', 'Los Pinos', 'Rivadavia', 'El Mirador', 'La Colonia', 'San Martín', 'El Tano', 'La Nona', 'Belgrano', 'El Molino', 'La Fortuna', 'Don Luis', 'El Cruce', 'Las Flores', 'Mitre', 'El Quincho', 'Lo de Juan', 'La Terminal', 'El Viejo Almacén', 'Santa Fe', 'Don Bosco', 'La Loma', 'El Arroyo'];
  const nn = ['Marta', 'Jorge', 'Carlos', 'Silvia', 'Luis', 'Ana', 'Diego', 'Laura', 'Pablo', 'Claudia', 'Sergio', 'Gabriela', 'Martín', 'Patricia', 'Hernán', 'Verónica', 'Ramón', 'Lucía', 'Oscar', 'Mónica', 'Daniel', 'Sofía', 'Gustavo', 'Natalia'];
  const ap = ['González', 'Rodríguez', 'Gómez', 'Fernández', 'López', 'Díaz', 'Martínez', 'Pérez', 'Romero', 'Sosa', 'Álvarez', 'Torres', 'Ruiz', 'Ramírez', 'Benítez', 'Acosta', 'Medina', 'Herrera', 'Suárez', 'Aguirre', 'Giménez', 'Molina'];
  const ciu = ['CABA', 'Rosario', 'Córdoba', 'La Plata', 'Mendoza', 'Mar del Plata', 'Tucumán', 'Quilmes', 'Lanús', 'Morón', 'Salta', 'Santa Fe', 'Neuquén', 'Bahía Blanca'];
  const C = [];
  const P = [];
  let pid = 1;

  noms.forEach((nom, i) => {
    const tipo = pick(tipos);
    const local = tipo + ' ' + nom;
    const d = nn[Math.floor(R() * nn.length)];
    const a = ap[Math.floor(R() * ap.length)];
    const alta = now - Math.floor(R() * R() * 330 + 2) * DAY;
    const edad = (now - alta) / DAY;
    const estado = edad < 30 ? 'prueba' : pick(['activa', 'activa', 'activa', 'activa', 'activa', 'morosa', 'pausada', 'cancelada', 'activa']);
    const sucs = tipo === 'Mayorista' || tipo === 'Distribuidora' ? 2 + Math.floor(R() * 3) : (R() < 0.15 ? 2 : 1);
    const fin = alta + 30 * DAY;
    let vence;
    if (estado === 'prueba') vence = fin;
    else {
      let v = fin;
      while (v < now) v += 30 * DAY;
      vence = estado === 'morosa' ? v - 30 * DAY - Math.floor(R() * 12) * DAY : v;
    }
    const user = (tipo + nom).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/gi, '').toLowerCase();
    const c = {
      id: i + 1,
      local,
      rubro: tipo,
      dueno: d + ' ' + a,
      mail: user + '@gmail.com',
      tel: '11 ' + (4000 + Math.floor(R() * 5999)) + '-' + (1000 + Math.floor(R() * 8999)),
      cuit: '20-' + (20000000 + Math.floor(R() * 25000000)) + '-' + Math.floor(R() * 9),
      ciudad: pick(ciu),
      alta,
      sucs,
      estado,
      vence,
      auto: estado === 'activa' ? R() < 0.75 : false,
      ult: now - Math.floor(R() * R() * 20 * DAY),
      notas: '',
      ventas: Math.floor(80 + R() * 220) * sucs,
    };
    if (estado === 'cancelada') {
      c.vence = now - Math.floor(R() * 40 + 2) * DAY;
      c.motivo = pick(['Cerró el local', 'Dice que es caro', 'Volvió al cuaderno', 'Se pasó a otro sistema']);
    }
    if (estado === 'pausada') c.motivo = 'Vacaciones / temporada baja';
    C.push(c);

    for (let t = fin; t < now && t <= (estado === 'cancelada' ? c.vence : now); t += 30 * DAY) {
      if (estado === 'morosa' && t > c.vence - 1) break;
      const st = R() < 0.06 ? 'rechazado' : 'aprobado';
      P.push({
        id: pid++,
        cli: c.id,
        local: c.local,
        ts: t + Math.floor(R() * 36e5 * 10),
        monto: 15000 + (sucs - 1) * 7000,
        medio: pick(['Tarjeta de crédito', 'Tarjeta de débito', 'Dinero en cuenta', 'Tarjeta de crédito']),
        estado: st,
        mp: String(7e10 + Math.floor(R() * 9e9)),
      });
      if (st === 'rechazado') {
        P.push({
          id: pid++,
          cli: c.id,
          local: c.local,
          ts: t + DAY + Math.floor(R() * 36e5 * 8),
          monto: 15000 + (sucs - 1) * 7000,
          medio: 'Dinero en cuenta',
          estado: 'aprobado',
          mp: String(7e10 + Math.floor(R() * 9e9)),
        });
      }
    }
    if (estado === 'morosa') {
      P.push({
        id: pid++,
        cli: c.id,
        local: c.local,
        ts: c.vence + 36e5 * 9,
        monto: 15000 + (sucs - 1) * 7000,
        medio: 'Tarjeta de crédito',
        estado: 'rechazado',
        mp: String(7e10 + Math.floor(R() * 9e9)),
      });
    }
  });

  const T = [
    { id: 'S261215-A3F1', cli: 3, tipo: '🐞 Algo no anda', asunto: 'No me deja cobrar con QR', msg: 'Cuando elijo QR se queda cargando y no avanza. Pasó dos veces hoy a la mañana.', ts: now - 3 * 36e5, estado: 'abierto', datos: 'Sucursal: Casa central\nQuién escribe: Juan (empleado)\nNavegador: Chrome/131\nErrores recientes: ninguno' },
    { id: 'S261214-9B20', cli: 7, tipo: '❓ Consulta', asunto: '¿Puedo cargar productos desde Excel?', msg: 'Tengo como 900 productos en una planilla, ¿hay forma de subirlos todos juntos?', ts: now - 26 * 36e5, estado: 'abierto', datos: 'Sucursal: Casa central\nQuién escribe: Dueño' },
    { id: 'S261212-77C4', cli: 12, tipo: '💳 Pago o plan', asunto: 'Me cobraron dos veces', msg: 'En el resumen de la tarjeta me aparecen dos cobros de CajaRemota este mes.', ts: now - 3 * DAY, estado: 'respondido', datos: 'Sucursal: Casa central\nQuién escribe: Dueño', resp: 'Hola! Revisamos y uno de los cobros fue rechazado por el banco, no se te cobró dos veces. Cualquier cosa avisanos.' },
    { id: 'S261210-1D8E', cli: 20, tipo: '💡 Sugerencia', asunto: 'Que se pueda vender por bulto', msg: 'Estaría bueno poder vender gaseosas por pack de 6 con un precio distinto.', ts: now - 5 * DAY, estado: 'respondido', datos: 'Sucursal: Sucursal Norte\nQuién escribe: Dueño', resp: '¡Gracias! Lo anotamos para una próxima versión.' },
  ];

  return {
    cfg: { precio: 15000, suc: 7000, prueba: 30, gracia: 5 },
    clientes: C,
    pagos: P.sort((a, b) => a.ts - b.ts),
    msgs: [{
      id: 1,
      ts: now - 9 * DAY,
      para: 'Todos los clientes',
      n: 44,
      tipo: '📢 Novedad',
      asunto: '¡Nueva función: categorías!',
      cuerpo: 'Ahora podés ordenar tus productos por categorías desde Productos.',
      canal: 'App y correo',
    }],
    tickets: T,
    log: [{ ts: now - 2 * DAY, txt: 'Aplazaste 7 días la suscripción de ' + C[5].local }],
  };
}
