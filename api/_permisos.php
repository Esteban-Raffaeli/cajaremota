<?php
/*
 * CajaRemota · qué puede guardar y ver cada uno. Se decide acá, en el servidor, no en la pantalla.
 *
 *  - La sesión de una caja es de EMPLEADO: puede sumar ventas, cierres, productos nuevos, clientes nuevos y
 *    movimientos de fiado. No puede tocar lo que ya estaba (precios, ventas viejas, ajustes…) ni ver los costos.
 *  - Con la contraseña del dueño la caja recibe un permiso temporal (cuenta.php "clave") y ahí puede todo.
 *  - Una venta nunca se rechaza por el precio: el producto ya salió del local. Se guarda y queda marcada para el dueño.
 */
declare(strict_types=1);

const METODOS = ['cash', 'debit', 'credit', 'qr', 'transfer', 'fiado'];

/** Los datos sin los costos: es lo que ve una caja sin permiso de dueño. */
function sin_costos(array $d): array {
  foreach (($d['prods'] ?? []) as $i => $p) unset($d['prods'][$i]['cost'], $d['prods'][$i]['costTs']);
  foreach (($d['sales'] ?? []) as $i => $v) foreach (($v['items'] ?? []) as $j => $_) unset($d['sales'][$i]['items'][$j]['cost']);
  return $d;
}

function clave_venta(array $v): string { return ($v['suc'] ?? 0) . '|' . ($v['num'] ?? 0) . '|' . ($v['ts'] ?? 0); }

/** Vuelve a poner los costos que la caja no conocía (y completa los de las ventas nuevas). */
function reponer_costos(array $viejo, array $nuevo): array {
  $vp = [];
  foreach (($viejo['prods'] ?? []) as $p) if (isset($p['id'])) $vp['i' . $p['id']] = $p;
  $costo = [];
  foreach (($nuevo['prods'] ?? []) as $i => $p) {
    if (!is_array($p) || !isset($p['id'])) continue;
    $o = $vp['i' . $p['id']] ?? null;
    if ($o && !array_key_exists('cost', $p)) {
      $p['cost'] = $o['cost'] ?? null;
      if (isset($o['costTs'])) $p['costTs'] = $o['costTs'];
      $nuevo['prods'][$i] = $p;
    }
    if (isset($p['cost'])) $costo[($p['suc'] ?? 0) . '|' . ($p['code'] ?? '')] = $p['cost'];
  }
  $vv = [];
  foreach (($viejo['sales'] ?? []) as $v) if (is_array($v)) $vv[clave_venta($v)] = $v;
  foreach (($nuevo['sales'] ?? []) as $i => $v) {
    if (!is_array($v)) continue;
    $o = $vv[clave_venta($v)] ?? null;
    foreach (($v['items'] ?? []) as $j => $it) {
      if (!is_array($it) || isset($it['cost'])) continue;
      $code = (string)($it['code'] ?? ''); $c = null;
      foreach (($o['items'] ?? []) as $oi) if ((string)($oi['code'] ?? '') === $code && isset($oi['cost'])) { $c = $oi['cost']; break; }
      $nuevo['sales'][$i]['items'][$j]['cost'] = $c ?? $costo[($v['suc'] ?? 0) . '|' . $code] ?? null;
    }
  }
  return $nuevo;
}

function p_txt($v, int $max): string { return is_scalar($v) ? mb_substr(trim((string)$v), 0, $max) : ''; }
function p_num($v): ?float { return is_int($v) || is_float($v) ? (is_finite((float)$v) ? (float)$v : null) : null; }
/** Número entero si no tiene decimales, para que el JSON quede igual que el de la caja. */
function p_val(float $n) { return $n == floor($n) && abs($n) < 9e15 ? (int)$n : round($n, 3); }
function p_emoji($v): string { $s = p_txt($v, 12); return $s === '' || preg_match('/[<>&"\'\x00-\x7F]/', $s) ? '📦' : $s; }
function p_id($v): string { $s = p_txt($v, 40); return preg_match('/^[A-Za-z0-9_-]{1,40}$/', $s) ? $s : ''; }

/**
 * Guarda lo que manda una caja sin permiso de dueño: parte de lo que hay en el servidor y solo SUMA lo permitido.
 * $alDia = la caja tenía la última versión.
 */
function guardar_como_caja(array $viejo, array $nuevo, bool $alDia): array {
  $r = $viejo;
  $sucs = [];
  foreach (($viejo['sucs'] ?? []) as $s) $sucs[(int)$s['id']] = (string)($s['emp'] ?? 'Empleado');
  $cfg = $viejo['cfg'] ?? [];
  $quien = fn(int $suc, $u) => (p_txt($u, 60) === '' || p_txt($u, 60) === 'Dueño') ? $sucs[$suc] : p_txt($u, 60);

  /* ---- Productos nuevos. Los que ya estaban no se tocan (el stock baja solo, con las ventas). ---- */
  $ids = []; $cods = []; $pos = [];
  foreach (($r['prods'] ?? []) as $i => $p) { $ids['i' . $p['id']] = 1; $k = $p['suc'] . '|' . $p['code']; $cods[$k] = 1; $pos[$k] = $i; }
  foreach (($viejo['borrados'] ?? []) as $b) $ids['i' . $b['id']] = 1;
  $recien = []; $catsUsadas = [];
  foreach ((array)$nuevo['prods'] as $p) {
    if (!is_array($p) || !is_int($p['id'] ?? null) || isset($ids['i' . $p['id']])) continue;
    $suc = (int)($p['suc'] ?? 0); $code = p_txt($p['code'] ?? '', 60); $nombre = p_txt($p['name'] ?? '', 120); $precio = p_num($p['price'] ?? null);
    $k = $suc . '|' . $code;
    if (!isset($sucs[$suc]) || $code === '' || $nombre === '' || !($precio > 0) || isset($cods[$k])) continue;
    $sec = p_txt($p['sec'] ?? '', 30) ?: 'Sin categoría';
    $r['prods'][] = ['id' => $p['id'], 'suc' => $suc, 'em' => p_emoji($p['em'] ?? ''), 'w' => 1, 'code' => $code, 'name' => $nombre, 'sec' => $sec,
      'unit' => ($p['unit'] ?? '') === 'kg' ? 'kg' : 'u', 'price' => p_val($precio), 'stock' => p_val(p_num($p['stock'] ?? null) ?? 0.0),
      'min' => p_val(max(0.0, p_num($p['min'] ?? null) ?? 0.0)), 'upd' => (int)(p_num($p['upd'] ?? null) ?? 0), 'cost' => null];
    $ids['i' . $p['id']] = 1; $cods[$k] = 1; $pos[$k] = array_key_last($r['prods']); $recien[$k] = 1; $catsUsadas[$sec] = 1;
  }

  /* ---- Categorías nuevas ---- */
  if (isset($nuevo['cats']) && is_array($nuevo['cats'])) {
    $hay = [];
    foreach (($r['cats'] ?? []) as $c) $hay[mb_strtolower((string)$c['name'])] = 1;
    foreach ($nuevo['cats'] as $c) {
      $n = is_array($c) ? p_txt($c['name'] ?? '', 30) : '';
      // Si la caja estaba atrasada, una categoría que no está puede ser una que el dueño borró: solo entra si se usa
      if ($n === '' || isset($hay[mb_strtolower($n)]) || (!$alDia && !isset($catsUsadas[$n]))) continue;
      $r['cats'][] = ['name' => $n, 'em' => p_emoji($c['em'] ?? '')]; $hay[mb_strtolower($n)] = 1;
    }
  }

  /* ---- Clientes nuevos (sin límite: el límite lo pone el dueño) ---- */
  $clis = [];
  foreach (($r['clientes'] ?? []) as $c) $clis[(string)$c['id']] = $c;
  foreach ((array)($nuevo['clientes'] ?? []) as $c) {
    if (!is_array($c)) continue;
    $id = p_id($c['id'] ?? ''); $n = p_txt($c['name'] ?? '', 60);
    if ($id === '' || $n === '' || isset($clis[$id])) continue;
    $clis[$id] = ['id' => $id, 'tope' => 0, 'name' => $n, 'tel' => p_txt($c['tel'] ?? '', 30), 'upd' => (int)(p_num($c['upd'] ?? null) ?? 0)];
    $r['clientes'][] = $clis[$id];
  }

  /* ---- Ventas nuevas. Las que ya estaban no cambian ni se borran. ---- */
  $vistas = []; $usados = []; $maxId = 0;
  foreach (($r['sales'] ?? []) as $v) { $vistas[clave_venta($v)] = 1; $usados[(int)$v['id']] = 1; $maxId = max($maxId, (int)$v['id']); }
  $fiadas = [];
  foreach ((array)$nuevo['sales'] as $v) {
    if (!is_array($v) || isset($vistas[clave_venta($v)])) continue;
    $suc = (int)($v['suc'] ?? 0); $num = (int)($v['num'] ?? 0); $ts = (int)(p_num($v['ts'] ?? null) ?? 0);
    if (!isset($sucs[$suc]) || $num < 1 || $ts < 1 || !is_array($v['items'] ?? null) || !$v['items']) continue;
    $items = []; $sub = 0.0; $mal = false; $rev = [];
    foreach ($v['items'] as $i) {
      $q = is_array($i) ? p_num($i['qty'] ?? null) : null; $pr = is_array($i) ? p_num($i['price'] ?? null) : null;
      if (!($q > 0) || $q > 100000 || $pr === null || $pr < 0) { $mal = true; break; }
      $code = p_txt($i['code'] ?? '', 60); $k = $suc . '|' . $code;
      $it = ['code' => $code, 'name' => p_txt($i['name'] ?? '', 120), 'sec' => p_txt($i['sec'] ?? '', 30), 'unit' => ($i['unit'] ?? '') === 'kg' ? 'kg' : 'u',
        'qty' => p_val($q), 'price' => p_val($pr), 'cost' => null];
      $orig = p_num($i['orig'] ?? null);
      if ($orig !== null) { $it['orig'] = p_val($orig); $it['mot'] = p_txt($i['mot'] ?? '', 60); }
      $lista = isset($pos[$k]) ? $r['prods'][$pos[$k]] : null;
      if (!$lista) $rev['producto'] = 1;
      elseif ($pr < (float)$lista['price'] && !isset($recien[$k])) { // más barato que la lista, sin la contraseña del dueño
        if ($orig === null || $orig < (float)$lista['price']) { $it['orig'] = $lista['price']; $it['mot'] = $it['mot'] ?? 'Precio menor al de lista'; }
        if ((int)($lista['upd'] ?? 0) <= $ts) $rev['precio'] = 1; // si el precio cambió después de la venta, no fue un descuento
      }
      $items[] = $it; $sub += $q * $pr;
    }
    if ($mal) continue;
    $met = in_array($v['method'] ?? '', METODOS, true) ? $v['method'] : 'cash';
    // El total nunca puede ser menor que lo que suman los productos
    $total = p_num($v['total'] ?? null) ?? 0.0; if ($total < $sub - 1) $total = round($sub);
    $id = (int)($v['id'] ?? 0); if ($id < 1 || isset($usados[$id])) $id = ++$maxId;
    $usados[$id] = 1; $maxId = max($maxId, $id);
    $n = max(0, (int)($v['n'] ?? 0));
    $s = ['id' => $id, 'suc' => $suc, 'num' => $num, 'ts' => $ts, 'items' => $items, 'sub' => p_val($sub), 'pct' => p_val(p_num($v['pct'] ?? null) ?? 0.0),
      'rec' => p_val($total - $sub), 'total' => p_val($total), 'n' => $n, 'cuota' => $n ? $total / $n : 0, 'method' => $met, 'user' => $quien($suc, $v['user'] ?? '')];
    if ($met === 'cash') foreach (['paga', 'vuelto'] as $c) $s[$c] = p_val(p_num($v[$c] ?? null) ?? 0.0);
    if ($met === 'fiado') {
      $cli = p_id($v['cli'] ?? '');
      if (!isset($clis[$cli])) { $rev['cliente'] = 1; $s['cliN'] = p_txt($v['cliN'] ?? '', 60); }
      else { $s['cli'] = $cli; $s['cliN'] = $clis[$cli]['name']; $s['debe'] = p_val(p_num($v['debe'] ?? null) ?? 0.0); $fiadas["$cli|$suc|$num"] = count($r['sales'] ?? []); }
    }
    if ($rev) $s['rev'] = array_keys($rev);
    $r['sales'][] = $s; $vistas[clave_venta($s)] = 1;
    foreach ($items as $i) { $k = $suc . '|' . $i['code']; if (isset($pos[$k]) && !isset($recien[$k])) $r['prods'][$pos[$k]]['stock'] = p_val(round((float)($r['prods'][$pos[$k]]['stock'] ?? 0) - $i['qty'], 3)); }
    $r['num'][$suc] = max((int)($r['num'][$suc] ?? 1), $num + 1);
  }

  /* ---- Fiado: compras, deudas anotadas y pagos nuevos. Anular lo hace el dueño. ---- */
  $mov = []; $hecha = [];
  foreach (($r['fiado'] ?? []) as $m) $mov[(string)$m['id']] = 1;
  foreach ((array)($nuevo['fiado'] ?? []) as $m) {
    if (!is_array($m)) continue;
    $id = p_id($m['id'] ?? ''); $cli = p_id($m['cli'] ?? ''); $suc = (int)($m['suc'] ?? 0); $monto = p_num($m['monto'] ?? null); $tipo = $m['tipo'] ?? '';
    if ($id === '' || isset($mov[$id]) || !isset($clis[$cli], $sucs[$suc]) || !($monto > 0) || !in_array($tipo, ['venta', 'saldo', 'pago'], true)) continue;
    $x = ['id' => $id, 'cli' => $cli, 'ts' => (int)(p_num($m['ts'] ?? null) ?? 0), 'tipo' => $tipo, 'monto' => p_val($monto), 'suc' => $suc,
      'user' => $quien($suc, $m['user'] ?? ''), 'upd' => (int)(p_num($m['upd'] ?? null) ?? 0)];
    if ($tipo === 'venta') { // tiene que corresponder a una venta de las que entraron recién, y por el mismo importe
      $k = $cli . '|' . $suc . '|' . (int)($m['num'] ?? 0);
      if (!isset($fiadas[$k])) continue;
      $x['num'] = (int)$m['num']; $x['monto'] = $r['sales'][$fiadas[$k]]['total']; $hecha[$k] = 1;
    } elseif ($tipo === 'pago') $x['method'] = in_array($m['method'] ?? '', METODOS, true) && $m['method'] !== 'fiado' ? $m['method'] : 'cash';
    if (($nota = p_txt($m['nota'] ?? '', 80)) !== '') $x['nota'] = $nota;
    $r['fiado'][] = $x; $mov[$id] = 1;
  }
  foreach ($fiadas as $k => $i) { // una venta fiada siempre deja la deuda anotada
    $v = $r['sales'][$i];
    if (empty($hecha[$k])) $r['fiado'][] = ['id' => 'v' . bin2hex(random_bytes(6)), 'cli' => $v['cli'], 'ts' => $v['ts'], 'tipo' => 'venta', 'monto' => $v['total'], 'num' => $v['num'], 'suc' => $v['suc'], 'user' => $v['user'], 'upd' => $v['ts']];
  }
  foreach ($fiadas as $i) {
    $v = $r['sales'][$i]; $debe = 0; $tope = (float)($clis[$v['cli']]['tope'] ?? 0);
    foreach ($r['fiado'] as $m) if ($m['cli'] === $v['cli'] && empty($m['anul']) && $m['ts'] <= $v['ts']) $debe += $m['tipo'] === 'pago' ? -$m['monto'] : $m['monto'];
    if (($cfg['fiado'] ?? 'si') !== 'si' || ($tope > 0 && $debe > $tope)) $r['sales'][$i]['rev'] = [...($v['rev'] ?? []), 'fiado'];
  }

  if (isset($r['sales'])) usort($r['sales'], fn($a, $b) => ($a['ts'] ?? 0) <=> ($b['ts'] ?? 0));
  if (isset($r['fiado'])) usort($r['fiado'], fn($a, $b) => ($a['ts'] ?? 0) <=> ($b['ts'] ?? 0));

  /* ---- Cierres nuevos: lo esperado lo calcula el servidor; de la caja solo se toma lo que contaron. ---- */
  $kc = fn($c) => ($c['suc'] ?? 0) . '|' . ($c['id'] ?? 0) . '|' . ($c['ts'] ?? 0);
  $ya = [];
  foreach (($r['cierres'] ?? []) as $c) $ya[$kc($c)] = 1;
  $cn = array_filter((array)($nuevo['cierres'] ?? []), fn($c) => is_array($c) && !isset($ya[$kc($c)]));
  usort($cn, fn($a, $b) => ($a['ts'] ?? 0) <=> ($b['ts'] ?? 0));
  foreach ($cn as $c) {
    $suc = (int)($c['suc'] ?? 0); $to = (int)(p_num($c['ts'] ?? null) ?? 0); $cont = p_num($c['contado'] ?? null);
    if (!isset($sucs[$suc]) || $to < 1 || $to > (time() + 86400) * 1000 || $cont === null || $cont < 0) continue;
    $ult = (int)($r['lastClose'][$suc] ?? 0);
    $from = $ult < $to ? $ult : (int)(p_num($c['from'] ?? null) ?? 0);
    $by = array_fill_keys(METODOS, 0); $n = 0; $tot = 0;
    foreach (($r['sales'] ?? []) as $v) if ((int)$v['suc'] === $suc && $v['ts'] > $from && $v['ts'] <= $to) { $by[$v['method']] = ($by[$v['method']] ?? 0) + $v['total']; $n++; $tot += $v['total']; }
    $fcob = 0; $fcash = 0;
    foreach (($r['fiado'] ?? []) as $m) if ($m['tipo'] === 'pago' && empty($m['anul']) && (int)$m['suc'] === $suc && $m['ts'] > $from && $m['ts'] <= $to) { $fcob += $m['monto']; if (($m['method'] ?? '') === 'cash') $fcash += $m['monto']; }
    $r['cierres'][] = ['id' => max(1, (int)($c['id'] ?? 1)), 'suc' => $suc, 'ts' => $to, 'from' => $from, 'n' => $n, 'total' => $tot, 'by' => $by,
      'fcob' => $fcob, 'fcash' => $fcash, 'esperado' => $by['cash'] + $fcash, 'contado' => p_val($cont), 'user' => $quien($suc, $c['user'] ?? '')];
    $r['lastClose'][$suc] = max($ult, $to);
  }

  // Avisos de CajaRemota ya leídos
  $vistos = array_filter(array_map(fn($x) => p_id($x), (array)($nuevo['vistos'] ?? [])));
  if ($vistos) $r['vistos'] = array_values(array_unique([...($r['vistos'] ?? []), ...$vistos]));
  return $r;
}

/** ¿Lo que quedó en el servidor es distinto de lo que tiene la caja? (entonces hay que devolvérselo) */
function quedo_distinto(array $quedo, array $caja): bool {
  $quedo = sin_costos($quedo); $caja = sin_costos($caja);
  foreach (['prods', 'cats', 'cfg', 'sucs', 'biz', 'clientes', 'borrados'] as $k) if (($quedo[$k] ?? []) != ($caja[$k] ?? [])) return true;
  foreach (['cierres', 'fiado'] as $k) if (count($quedo[$k] ?? []) !== count($caja[$k] ?? [])) return true;
  if (count($quedo['sales'] ?? []) !== count($caja['sales'] ?? [])) return true;
  return array_sum(array_column($quedo['sales'] ?? [], 'total')) != array_sum(array_column($caja['sales'] ?? [], 'total'));
}
