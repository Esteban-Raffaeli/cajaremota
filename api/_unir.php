<?php
/*
 * CajaRemota · junta lo que guardaron dos cajas a la vez, sin perder nada.
 *  - Ventas, cierres, clientes y fiado: quedan los de las dos.
 *  - Productos: gana el que se editó último ("upd"); el stock se recalcula con las ventas que el otro no conocía.
 *  - Productos borrados: se recuerdan en "borrados" para que no vuelvan a aparecer.
 */
declare(strict_types=1);

/** Junta las listas de dos versiones sin repetir (para ventas y cierres). */
function unir(array $a, array $b, callable $clave): array {
  $m = [];
  foreach ($a as $x) if (is_array($x)) $m[$clave($x)] = $x;
  foreach ($b as $x) if (is_array($x)) $m[$clave($x)] = $x;
  $r = array_values($m);
  usort($r, fn($x, $y) => ($x['ts'] ?? 0) <=> ($y['ts'] ?? 0));
  return $r;
}

/** Junta listas con id propio (clientes, fiado): si está en las dos, queda el cambiado último. */
function unir_por_id(array $a, array $b, string $campo = 'upd'): array {
  $m = [];
  foreach ([$a, $b] as $l) foreach ($l as $x) {
    if (!is_array($x) || !isset($x['id'])) continue;
    $k = 'i' . $x['id'];
    if (!isset($m[$k]) || ($x[$campo] ?? 0) >= ($m[$k][$campo] ?? 0)) $m[$k] = $x;
  }
  return array_values($m);
}

/** Cantidad vendida por producto en las ventas de $a que no están en $b. */
function vendido_sin_contar(array $a, array $b, callable $clave): array {
  $ya = [];
  foreach ($b as $v) if (is_array($v)) $ya[$clave($v)] = true;
  $r = [];
  foreach ($a as $v) {
    if (!is_array($v) || isset($ya[$clave($v)])) continue;
    foreach (($v['items'] ?? []) as $i) { $k = ($v['suc'] ?? 0) . '|' . ($i['code'] ?? ''); $r[$k] = ($r[$k] ?? 0) + (float)($i['qty'] ?? 0); }
  }
  return $r;
}

/** $viejo = lo que hay en el servidor. $nuevo = lo que manda esta caja. */
function juntar(array $viejo, array $nuevo): array {
  $kv = fn($v) => ($v['suc'] ?? 0) . '|' . ($v['num'] ?? 0) . '|' . ($v['ts'] ?? 0);
  $kc = fn($c) => ($c['suc'] ?? 0) . '|' . ($c['id'] ?? 0) . '|' . ($c['ts'] ?? 0);
  $vs = $viejo['sales'] ?? []; $ns = $nuevo['sales'] ?? [];
  $soloNuevas = vendido_sin_contar($ns, $vs, $kv);
  $soloViejas = vendido_sin_contar($vs, $ns, $kv);

  // Productos
  $borrados = unir_por_id($viejo['borrados'] ?? [], $nuevo['borrados'] ?? [], 'ts');
  $baja = [];
  foreach ($borrados as $b) $baja['i' . $b['id']] = $b['ts'] ?? 0;
  $vp = [];
  foreach (($viejo['prods'] ?? []) as $p) if (is_array($p) && isset($p['id'])) $vp['i' . $p['id']] = $p;
  $resta = function (array $p, array $ventas): array {
    $q = $ventas[($p['suc'] ?? 0) . '|' . ($p['code'] ?? '')] ?? 0;
    if ($q) $p['stock'] = round((float)($p['stock'] ?? 0) - $q, 3);
    return $p;
  };
  $prods = [];
  foreach (($nuevo['prods'] ?? []) as $p) {
    if (!is_array($p) || !isset($p['id'])) continue;
    $k = 'i' . $p['id']; $o = $vp[$k] ?? null; unset($vp[$k]);
    if ($o) {
      $uo = $o['upd'] ?? 0; $un = $p['upd'] ?? 0;
      if ($uo > $un) $f = $resta($o, $soloNuevas);
      elseif ($un > $uo) $f = $resta($p, $soloViejas);
      else { $f = $p; $f['stock'] = $o['stock'] ?? 0; $f = $resta($f, $soloNuevas); }
      // El costo lo carga el dueño (en la caja o en el celular): queda el que se cargó último
      $c = ($o['costTs'] ?? 0) > ($p['costTs'] ?? 0) ? $o : $p;
      if (isset($c['costTs'])) { $f['cost'] = $c['cost'] ?? null; $f['costTs'] = $c['costTs']; }
    } else $f = $p;
    if (($baja[$k] ?? 0) > ($f['upd'] ?? 0)) continue;
    $prods[] = $f;
  }
  foreach ($vp as $k => $o) if (($baja[$k] ?? 0) <= ($o['upd'] ?? 0)) $prods[] = $resta($o, $soloNuevas);   // los cargó la otra caja
  $nuevo['prods'] = $prods;
  if ($borrados) $nuevo['borrados'] = $borrados;

  // Categorías que usan los productos que quedaron
  if (isset($nuevo['cats']) && is_array($nuevo['cats'])) {
    $hay = array_column($nuevo['cats'], 'name');
    $em = array_column($viejo['cats'] ?? [], 'em', 'name');
    foreach ($prods as $p) { $s = (string)($p['sec'] ?? ''); if ($s !== '' && !in_array($s, $hay, true)) { $hay[] = $s; $nuevo['cats'][] = ['name' => $s, 'em' => $em[$s] ?? '📦']; } }
  }

  // Ventas (con número interno sin repetir) y cierres
  $ventas = unir($vs, $ns, $kv);
  $max = 0; foreach ($ventas as $v) $max = max($max, (int)($v['id'] ?? 0));
  $usado = [];
  foreach ($ventas as $i => $v) { $id = (int)($v['id'] ?? 0); if (!$id || isset($usado[$id])) { $id = ++$max; $ventas[$i]['id'] = $id; } $usado[$id] = true; }
  $nuevo['sales'] = $ventas;
  $nuevo['cierres'] = unir($viejo['cierres'] ?? [], $nuevo['cierres'] ?? [], $kc);

  // Clientes y fiado
  foreach (['clientes', 'fiado'] as $k) if (!empty($viejo[$k]) || !empty($nuevo[$k])) $nuevo[$k] = unir_por_id($viejo[$k] ?? [], $nuevo[$k] ?? []);
  if (!empty($nuevo['fiado'])) usort($nuevo['fiado'], fn($x, $y) => ($x['ts'] ?? 0) <=> ($y['ts'] ?? 0));

  foreach (['num', 'lastClose'] as $k) foreach (($viejo[$k] ?? []) as $suc => $v) $nuevo[$k][$suc] = max($v, $nuevo[$k][$suc] ?? 0);
  return $nuevo;
}
