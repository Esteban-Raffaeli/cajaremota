<?php
declare(strict_types=1);

namespace CajaRemota\Domain\Sync;

use CajaRemota\Domain\Niche\NicheDefinition;

/**
 * Política de sincronización para sesiones sin permiso de dueño (solo adición segura).
 */
final class EmployeeSyncPolicy
{
    public const PAYMENT_METHODS = ['cash', 'debit', 'credit', 'qr', 'transfer', 'fiado'];

    /**
     * Parte del estado guardado en el servidor y solo incorpora altas permitidas al empleado.
     *
     * @param array<string, mixed> $old
     * @param array<string, mixed> $incoming
     * @return array<string, mixed>
     */
    public function apply(
        array $old,
        array $incoming,
        bool $isUpToDate,
        ?NicheDefinition $niche = null
    ): array {
        $niche ??= new NicheDefinition('kiosco', 'Kiosco');
        $result = $old;
        $branches = [];
        foreach (($old['sucs'] ?? []) as $suc) {
            $branches[(int)$suc['id']] = (string)($suc['emp'] ?? 'Empleado');
        }
        $cfg = $old['cfg'] ?? [];
        $who = static function (int $suc, mixed $u) use ($branches): string {
            $txt = self::cleanText($u, 60);
            return ($txt === '' || $txt === 'Dueño') ? $branches[$suc] : $txt;
        };

        $usedIds = [];
        $usedCodes = [];
        $prodIndex = [];
        foreach (($result['prods'] ?? []) as $i => $p) {
            $usedIds['i' . $p['id']] = 1;
            $k = $p['suc'] . '|' . $p['code'];
            $usedCodes[$k] = 1;
            $prodIndex[$k] = $i;
        }
        foreach (($old['borrados'] ?? []) as $b) {
            $usedIds['i' . $b['id']] = 1;
        }

        $justAdded = [];
        $usedCats = [];
        foreach ((array)($incoming['prods'] ?? []) as $p) {
            if (!is_array($p) || !is_int($p['id'] ?? null) || isset($usedIds['i' . $p['id']])) {
                continue;
            }
            $suc = (int)($p['suc'] ?? 0);
            $code = self::cleanText($p['code'] ?? '', 60);
            $name = self::cleanText($p['name'] ?? '', 120);
            $price = self::cleanNumber($p['price'] ?? null);
            $k = $suc . '|' . $code;
            if (!isset($branches[$suc]) || $code === '' || $name === '' || !($price > 0) || isset($usedCodes[$k])) {
                continue;
            }
            $sec = self::cleanText($p['sec'] ?? '', 30) ?: 'Sin categoría';
            $cleanProd = [
                'id' => $p['id'],
                'suc' => $suc,
                'em' => self::cleanEmoji($p['em'] ?? ''),
                'w' => 1,
                'code' => $code,
                'name' => $name,
                'sec' => $sec,
                'unit' => $niche->sanitizeUnit($p['unit'] ?? 'u'),
                'price' => self::formatNumber($price),
                'stock' => self::formatNumber(self::cleanNumber($p['stock'] ?? null) ?? 0.0),
                'min' => self::formatNumber(max(0.0, self::cleanNumber($p['min'] ?? null) ?? 0.0)),
                'upd' => (int)(self::cleanNumber($p['upd'] ?? null) ?? 0),
                'cost' => null,
            ];
            $meta = $niche->sanitizeProductMeta($p['meta'] ?? null);
            if ($meta !== null) {
                $cleanProd['meta'] = $meta;
            }
            $result['prods'][] = $cleanProd;
            $usedIds['i' . $p['id']] = 1;
            $usedCodes[$k] = 1;
            $prodIndex[$k] = array_key_last($result['prods']);
            $justAdded[$k] = 1;
            $usedCats[$sec] = 1;
        }

        if (isset($incoming['cats']) && is_array($incoming['cats'])) {
            $existingCats = [];
            foreach (($result['cats'] ?? []) as $c) {
                $existingCats[mb_strtolower((string)$c['name'])] = 1;
            }
            foreach ($incoming['cats'] as $c) {
                $catName = is_array($c) ? self::cleanText($c['name'] ?? '', 30) : '';
                if ($catName === '' || isset($existingCats[mb_strtolower($catName)]) || (!$isUpToDate && !isset($usedCats[$catName]))) {
                    continue;
                }
                $result['cats'][] = ['name' => $catName, 'em' => self::cleanEmoji($c['em'] ?? '')];
                $existingCats[mb_strtolower($catName)] = 1;
            }
        }

        $clients = [];
        foreach (($result['clientes'] ?? []) as $c) {
            $clients[(string)$c['id']] = $c;
        }
        foreach ((array)($incoming['clientes'] ?? []) as $c) {
            if (!is_array($c)) {
                continue;
            }
            $id = self::cleanId($c['id'] ?? '');
            $name = self::cleanText($c['name'] ?? '', 60);
            if ($id === '' || $name === '' || isset($clients[$id])) {
                continue;
            }
            $clients[$id] = [
                'id' => $id,
                'tope' => 0,
                'name' => $name,
                'tel' => self::cleanText($c['tel'] ?? '', 30),
                'upd' => (int)(self::cleanNumber($c['upd'] ?? null) ?? 0),
            ];
            $result['clientes'][] = $clients[$id];
        }

        $seenSales = [];
        $usedSaleIds = [];
        $maxSaleId = 0;
        foreach (($result['sales'] ?? []) as $v) {
            $seenSales[CostProtector::saleKey($v)] = 1;
            $usedSaleIds[(int)$v['id']] = 1;
            $maxSaleId = max($maxSaleId, (int)$v['id']);
        }

        $creditSales = [];
        foreach ((array)($incoming['sales'] ?? []) as $v) {
            if (!is_array($v) || isset($seenSales[CostProtector::saleKey($v)])) {
                continue;
            }
            $suc = (int)($v['suc'] ?? 0);
            $num = (int)($v['num'] ?? 0);
            $ts = (int)(self::cleanNumber($v['ts'] ?? null) ?? 0);
            if (!isset($branches[$suc]) || $num < 1 || $ts < 1 || !is_array($v['items'] ?? null) || !$v['items']) {
                continue;
            }
            $items = [];
            $sub = 0.0;
            $invalid = false;
            $reviewFlags = [];
            foreach ($v['items'] as $item) {
                $qty = is_array($item) ? self::cleanNumber($item['qty'] ?? null) : null;
                $price = is_array($item) ? self::cleanNumber($item['price'] ?? null) : null;
                if (!($qty > 0) || $qty > 100000 || $price === null || $price < 0) {
                    $invalid = true;
                    break;
                }
                $code = self::cleanText($item['code'] ?? '', 60);
                $k = $suc . '|' . $code;
                $cleanItem = [
                    'code' => $code,
                    'name' => self::cleanText($item['name'] ?? '', 120),
                    'sec' => self::cleanText($item['sec'] ?? '', 30),
                    'unit' => $niche->sanitizeUnit($item['unit'] ?? 'u'),
                    'qty' => self::formatNumber($qty),
                    'price' => self::formatNumber($price),
                    'cost' => null,
                ];
                $orig = self::cleanNumber($item['orig'] ?? null);
                if ($orig !== null) {
                    $cleanItem['orig'] = self::formatNumber($orig);
                    $cleanItem['mot'] = self::cleanText($item['mot'] ?? '', 60);
                }
                $catalogProd = isset($prodIndex[$k]) ? $result['prods'][$prodIndex[$k]] : null;
                if (!$catalogProd) {
                    $reviewFlags['producto'] = 1;
                } elseif ($price < (float)$catalogProd['price'] && !isset($justAdded[$k])) {
                    if ($orig === null || $orig < (float)$catalogProd['price']) {
                        $cleanItem['orig'] = $catalogProd['price'];
                        $cleanItem['mot'] = $cleanItem['mot'] ?? 'Precio menor al de lista';
                    }
                    if ((int)($catalogProd['upd'] ?? 0) <= $ts) {
                        $reviewFlags['precio'] = 1;
                    }
                }
                $items[] = $cleanItem;
                $sub += $qty * $price;
            }
            if ($invalid) {
                continue;
            }
            $method = in_array($v['method'] ?? '', self::PAYMENT_METHODS, true) ? $v['method'] : 'cash';
            $total = self::cleanNumber($v['total'] ?? null) ?? 0.0;
            if ($total < $sub - 1) {
                $total = round($sub);
            }
            $saleId = (int)($v['id'] ?? 0);
            if ($saleId < 1 || isset($usedSaleIds[$saleId])) {
                $saleId = ++$maxSaleId;
            }
            $usedSaleIds[$saleId] = 1;
            $maxSaleId = max($maxSaleId, $saleId);
            $installments = max(0, (int)($v['n'] ?? 0));

            $cleanSale = [
                'id' => $saleId,
                'suc' => $suc,
                'num' => $num,
                'ts' => $ts,
                'items' => $items,
                'sub' => self::formatNumber($sub),
                'pct' => self::formatNumber(self::cleanNumber($v['pct'] ?? null) ?? 0.0),
                'rec' => self::formatNumber($total - $sub),
                'total' => self::formatNumber($total),
                'n' => $installments,
                'cuota' => $installments ? $total / $installments : 0,
                'method' => $method,
                'user' => $who($suc, $v['user'] ?? ''),
            ];
            if ($method === 'cash') {
                foreach (['paga', 'vuelto'] as $cashField) {
                    $cleanSale[$cashField] = self::formatNumber(self::cleanNumber($v[$cashField] ?? null) ?? 0.0);
                }
            }
            if ($method === 'fiado') {
                $cliId = self::cleanId($v['cli'] ?? '');
                if (!isset($clients[$cliId])) {
                    $reviewFlags['cliente'] = 1;
                    $cleanSale['cliN'] = self::cleanText($v['cliN'] ?? '', 60);
                } else {
                    $cleanSale['cli'] = $cliId;
                    $cleanSale['cliN'] = $clients[$cliId]['name'];
                    $cleanSale['debe'] = self::formatNumber(self::cleanNumber($v['debe'] ?? null) ?? 0.0);
                    $creditSales["$cliId|$suc|$num"] = count($result['sales'] ?? []);
                }
            }
            if ($reviewFlags !== []) {
                $cleanSale['rev'] = array_keys($reviewFlags);
            }
            $result['sales'][] = $cleanSale;
            $seenSales[CostProtector::saleKey($cleanSale)] = 1;
            foreach ($items as $item) {
                $k = $suc . '|' . $item['code'];
                if (isset($prodIndex[$k]) && !isset($justAdded[$k])) {
                    $idx = $prodIndex[$k];
                    $result['prods'][$idx]['stock'] = self::formatNumber(
                        round((float)($result['prods'][$idx]['stock'] ?? 0) - $item['qty'], 3)
                    );
                }
            }
            $result['num'][$suc] = max((int)($result['num'][$suc] ?? 1), $num + 1);
        }

        $seenMovs = [];
        $recordedCreditSales = [];
        foreach (($result['fiado'] ?? []) as $m) {
            $seenMovs[(string)$m['id']] = 1;
        }
        foreach ((array)($incoming['fiado'] ?? []) as $m) {
            if (!is_array($m)) {
                continue;
            }
            $id = self::cleanId($m['id'] ?? '');
            $cli = self::cleanId($m['cli'] ?? '');
            $suc = (int)($m['suc'] ?? 0);
            $monto = self::cleanNumber($m['monto'] ?? null);
            $tipo = $m['tipo'] ?? '';
            if (
                $id === '' || isset($seenMovs[$id]) || !isset($clients[$cli], $branches[$suc])
                || !($monto > 0) || !in_array($tipo, ['venta', 'saldo', 'pago'], true)
            ) {
                continue;
            }
            $cleanMov = [
                'id' => $id,
                'cli' => $cli,
                'ts' => (int)(self::cleanNumber($m['ts'] ?? null) ?? 0),
                'tipo' => $tipo,
                'monto' => self::formatNumber($monto),
                'suc' => $suc,
                'user' => $who($suc, $m['user'] ?? ''),
                'upd' => (int)(self::cleanNumber($m['upd'] ?? null) ?? 0),
            ];
            if ($tipo === 'venta') {
                $k = $cli . '|' . $suc . '|' . (int)($m['num'] ?? 0);
                if (!isset($creditSales[$k])) {
                    continue;
                }
                $cleanMov['num'] = (int)$m['num'];
                $cleanMov['monto'] = $result['sales'][$creditSales[$k]]['total'];
                $recordedCreditSales[$k] = 1;
            } elseif ($tipo === 'pago') {
                $cleanMov['method'] = in_array($m['method'] ?? '', self::PAYMENT_METHODS, true) && $m['method'] !== 'fiado'
                    ? $m['method']
                    : 'cash';
            }
            $nota = self::cleanText($m['nota'] ?? '', 80);
            if ($nota !== '') {
                $cleanMov['nota'] = $nota;
            }
            $result['fiado'][] = $cleanMov;
            $seenMovs[$id] = 1;
        }

        foreach ($creditSales as $k => $saleIdx) {
            $sale = $result['sales'][$saleIdx];
            if (empty($recordedCreditSales[$k])) {
                $result['fiado'][] = [
                    'id' => 'v' . bin2hex(random_bytes(6)),
                    'cli' => $sale['cli'],
                    'ts' => $sale['ts'],
                    'tipo' => 'venta',
                    'monto' => $sale['total'],
                    'num' => $sale['num'],
                    'suc' => $sale['suc'],
                    'user' => $sale['user'],
                    'upd' => $sale['ts'],
                ];
            }
        }

        foreach ($creditSales as $saleIdx) {
            $sale = $result['sales'][$saleIdx];
            $debt = 0.0;
            $limit = (float)($clients[$sale['cli']]['tope'] ?? 0);
            foreach ($result['fiado'] as $m) {
                if ($m['cli'] === $sale['cli'] && empty($m['anul']) && $m['ts'] <= $sale['ts']) {
                    $debt += $m['tipo'] === 'pago' ? -$m['monto'] : $m['monto'];
                }
            }
            if (($cfg['fiado'] ?? 'si') !== 'si' || ($limit > 0 && $debt > $limit)) {
                $result['sales'][$saleIdx]['rev'] = [...($sale['rev'] ?? []), 'fiado'];
            }
        }

        if (isset($result['sales'])) {
            usort($result['sales'], static fn(array $a, array $b): int => ($a['ts'] ?? 0) <=> ($b['ts'] ?? 0));
        }
        if (isset($result['fiado'])) {
            usort($result['fiado'], static fn(array $a, array $b): int => ($a['ts'] ?? 0) <=> ($b['ts'] ?? 0));
        }

        $closeKey = static fn(array $c): string => ($c['suc'] ?? 0) . '|' . ($c['id'] ?? 0) . '|' . ($c['ts'] ?? 0);
        $existingClosures = [];
        foreach (($result['cierres'] ?? []) as $c) {
            $existingClosures[$closeKey($c)] = 1;
        }
        $newClosures = array_filter(
            (array)($incoming['cierres'] ?? []),
            static fn(mixed $c): bool => is_array($c) && !isset($existingClosures[$closeKey($c)])
        );
        usort($newClosures, static fn(array $a, array $b): int => ($a['ts'] ?? 0) <=> ($b['ts'] ?? 0));

        foreach ($newClosures as $c) {
            $suc = (int)($c['suc'] ?? 0);
            $to = (int)(self::cleanNumber($c['ts'] ?? null) ?? 0);
            $counted = self::cleanNumber($c['contado'] ?? null);
            if (!isset($branches[$suc]) || $to < 1 || $to > (time() + 86400) * 1000 || $counted === null || $counted < 0) {
                continue;
            }
            $lastClose = (int)($result['lastClose'][$suc] ?? 0);
            $from = $lastClose < $to ? $lastClose : (int)(self::cleanNumber($c['from'] ?? null) ?? 0);
            $byMethod = array_fill_keys(self::PAYMENT_METHODS, 0);
            $countSales = 0;
            $tot = 0;
            foreach (($result['sales'] ?? []) as $v) {
                if ((int)$v['suc'] === $suc && $v['ts'] > $from && $v['ts'] <= $to) {
                    $byMethod[$v['method']] = ($byMethod[$v['method']] ?? 0) + $v['total'];
                    $countSales++;
                    $tot += $v['total'];
                }
            }
            $fcob = 0;
            $fcash = 0;
            foreach (($result['fiado'] ?? []) as $m) {
                if ($m['tipo'] === 'pago' && empty($m['anul']) && (int)$m['suc'] === $suc && $m['ts'] > $from && $m['ts'] <= $to) {
                    $fcob += $m['monto'];
                    if (($m['method'] ?? '') === 'cash') {
                        $fcash += $m['monto'];
                    }
                }
            }
            $result['cierres'][] = [
                'id' => max(1, (int)($c['id'] ?? 1)),
                'suc' => $suc,
                'ts' => $to,
                'from' => $from,
                'n' => $countSales,
                'total' => $tot,
                'by' => $byMethod,
                'fcob' => $fcob,
                'fcash' => $fcash,
                'esperado' => $byMethod['cash'] + $fcash,
                'contado' => self::formatNumber($counted),
                'user' => $who($suc, $c['user'] ?? ''),
            ];
            $result['lastClose'][$suc] = max($lastClose, $to);
        }

        $seenNotices = array_filter(array_map(static fn($x): string => self::cleanId($x), (array)($incoming['vistos'] ?? [])));
        if ($seenNotices !== []) {
            $result['vistos'] = array_values(array_unique([...($result['vistos'] ?? []), ...$seenNotices]));
        }

        return $result;
    }

    /**
     * Determina si el estado resultante difiere del que envió la caja (para devolvérselo).
     *
     * @param array<string, mixed> $saved
     * @param array<string, mixed> $sent
     */
    public function hasDiverged(array $saved, array $sent): bool
    {
        $saved = CostProtector::stripCosts($saved);
        $sent = CostProtector::stripCosts($sent);
        foreach (['prods', 'cats', 'cfg', 'sucs', 'biz', 'clientes', 'borrados'] as $k) {
            if (($saved[$k] ?? []) != ($sent[$k] ?? [])) {
                return true;
            }
        }
        foreach (['cierres', 'fiado'] as $k) {
            if (count($saved[$k] ?? []) !== count($sent[$k] ?? [])) {
                return true;
            }
        }
        if (count($saved['sales'] ?? []) !== count($sent['sales'] ?? [])) {
            return true;
        }
        return array_sum(array_column($saved['sales'] ?? [], 'total')) != array_sum(array_column($sent['sales'] ?? [], 'total'));
    }

    private static function cleanText(mixed $v, int $max): string
    {
        return is_scalar($v) ? mb_substr(trim((string)$v), 0, $max) : '';
    }

    private static function cleanNumber(mixed $v): ?float
    {
        return (is_int($v) || is_float($v)) && is_finite((float)$v) ? (float)$v : null;
    }

    private static function formatNumber(float $n): int|float
    {
        return $n == floor($n) && abs($n) < 9e15 ? (int)$n : round($n, 3);
    }

    private static function cleanEmoji(mixed $v): string
    {
        $s = self::cleanText($v, 12);
        return ($s === '' || preg_match('/[<>&"\'\x00-\x7F]/', $s)) ? '📦' : $s;
    }

    private static function cleanId(mixed $v): string
    {
        $s = self::cleanText($v, 40);
        return preg_match('/^[A-Za-z0-9_-]{1,40}$/', $s) ? $s : '';
    }
}
