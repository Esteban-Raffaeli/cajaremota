<?php
declare(strict_types=1);

namespace CajaRemota\Domain\Sync;

use CajaRemota\Domain\Niche\NicheDefinition;

/**
 * Une cambios concurrentes de múltiples cajas/dispositivos de dueño sin perder ventas ni costos.
 */
final class ConcurrentStoreMerger
{
    /**
     * @param array<string, mixed> $old
     * @param array<string, mixed> $new
     * @return array<string, mixed>
     */
    public function merge(array $old, array $new, ?NicheDefinition $niche = null): array
    {
        $saleKey = static fn(array $v): string => ($v['suc'] ?? 0) . '|' . ($v['num'] ?? 0) . '|' . ($v['ts'] ?? 0);
        $closeKey = static fn(array $c): string => ($c['suc'] ?? 0) . '|' . ($c['id'] ?? 0) . '|' . ($c['ts'] ?? 0);

        $oldSales = $old['sales'] ?? [];
        $newSales = $new['sales'] ?? [];
        $onlyNewSold = $this->soldNotIn($newSales, $oldSales, $saleKey);
        $onlyOldSold = $this->soldNotIn($oldSales, $newSales, $saleKey);

        $deleted = $this->mergeById($old['borrados'] ?? [], $new['borrados'] ?? [], 'ts');
        $deletedAt = [];
        foreach ($deleted as $b) {
            $deletedAt['i' . $b['id']] = $b['ts'] ?? 0;
        }

        $oldProds = [];
        foreach (($old['prods'] ?? []) as $p) {
            if (is_array($p) && isset($p['id'])) {
                $oldProds['i' . $p['id']] = $p;
            }
        }

        $subtractSales = static function (array $prod, array $salesMap): array {
            $q = $salesMap[($prod['suc'] ?? 0) . '|' . ($prod['code'] ?? '')] ?? 0;
            if ($q) {
                $prod['stock'] = round((float)($prod['stock'] ?? 0) - $q, 3);
            }
            return $prod;
        };

        $mergedProds = [];
        foreach (($new['prods'] ?? []) as $p) {
            if (!is_array($p) || !isset($p['id'])) {
                continue;
            }
            $k = 'i' . $p['id'];
            $prev = $oldProds[$k] ?? null;
            unset($oldProds[$k]);

            if ($prev) {
                $uo = $prev['upd'] ?? 0;
                $un = $p['upd'] ?? 0;
                if ($uo > $un) {
                    $final = $subtractSales($prev, $onlyNewSold);
                } elseif ($un > $uo) {
                    $final = $subtractSales($p, $onlyOldSold);
                } else {
                    $final = $p;
                    $final['stock'] = $prev['stock'] ?? 0;
                    $final = $subtractSales($final, $onlyNewSold);
                }
                $costWinner = ($prev['costTs'] ?? 0) > ($p['costTs'] ?? 0) ? $prev : $p;
                if (isset($costWinner['costTs'])) {
                    $final['cost'] = $costWinner['cost'] ?? null;
                    $final['costTs'] = $costWinner['costTs'];
                }
            } else {
                $final = $p;
            }

            if ($niche !== null) {
                $final['unit'] = $niche->sanitizeUnit($final['unit'] ?? 'u');
                if (array_key_exists('meta', $final)) {
                    $cleanMeta = $niche->sanitizeProductMeta($final['meta']);
                    if ($cleanMeta === null) {
                        unset($final['meta']);
                    } else {
                        $final['meta'] = $cleanMeta;
                    }
                }
            }

            if (($deletedAt[$k] ?? 0) > ($final['upd'] ?? 0)) {
                continue;
            }
            $mergedProds[] = $final;
        }

        foreach ($oldProds as $k => $prev) {
            if (($deletedAt[$k] ?? 0) <= ($prev['upd'] ?? 0)) {
                $mergedProds[] = $subtractSales($prev, $onlyNewSold);
            }
        }

        $new['prods'] = $mergedProds;
        if ($deleted !== []) {
            $new['borrados'] = $deleted;
        }

        if (isset($new['cats']) && is_array($new['cats'])) {
            $existingCats = array_column($new['cats'], 'name');
            $emojiMap = array_column($old['cats'] ?? [], 'em', 'name');
            foreach ($mergedProds as $p) {
                $sec = (string)($p['sec'] ?? '');
                if ($sec !== '' && !in_array($sec, $existingCats, true)) {
                    $existingCats[] = $sec;
                    $new['cats'][] = ['name' => $sec, 'em' => $emojiMap[$sec] ?? '📦'];
                }
            }
        }

        $sales = $this->mergeUniqueByKey($oldSales, $newSales, $saleKey);
        $maxId = 0;
        foreach ($sales as $v) {
            $maxId = max($maxId, (int)($v['id'] ?? 0));
        }
        $usedIds = [];
        foreach ($sales as $i => $v) {
            $id = (int)($v['id'] ?? 0);
            if (!$id || isset($usedIds[$id])) {
                $id = ++$maxId;
                $sales[$i]['id'] = $id;
            }
            $usedIds[$id] = true;
        }
        $new['sales'] = $sales;
        $new['cierres'] = $this->mergeUniqueByKey($old['cierres'] ?? [], $new['cierres'] ?? [], $closeKey);

        foreach (['clientes', 'fiado'] as $key) {
            if (!empty($old[$key]) || !empty($new[$key])) {
                $new[$key] = $this->mergeById($old[$key] ?? [], $new[$key] ?? []);
            }
        }
        if (!empty($new['fiado'])) {
            usort($new['fiado'], static fn(array $a, array $b): int => ($a['ts'] ?? 0) <=> ($b['ts'] ?? 0));
        }

        foreach (['num', 'lastClose'] as $key) {
            foreach (($old[$key] ?? []) as $suc => $val) {
                $new[$key][$suc] = max($val, $new[$key][$suc] ?? 0);
            }
        }

        return $new;
    }

    /**
     * @param array<int, mixed> $a
     * @param array<int, mixed> $b
     * @return array<int, array<string, mixed>>
     */
    private function mergeUniqueByKey(array $a, array $b, callable $keyFn): array
    {
        $map = [];
        foreach ($a as $item) {
            if (is_array($item)) {
                $map[$keyFn($item)] = $item;
            }
        }
        foreach ($b as $item) {
            if (is_array($item)) {
                $map[$keyFn($item)] = $item;
            }
        }
        $result = array_values($map);
        usort($result, static fn(array $x, array $y): int => ($x['ts'] ?? 0) <=> ($y['ts'] ?? 0));
        return $result;
    }

    /**
     * @param array<int, mixed> $a
     * @param array<int, mixed> $b
     * @return array<int, array<string, mixed>>
     */
    private function mergeById(array $a, array $b, string $field = 'upd'): array
    {
        $map = [];
        foreach ([$a, $b] as $list) {
            foreach ($list as $item) {
                if (!is_array($item) || !isset($item['id'])) {
                    continue;
                }
                $k = 'i' . $item['id'];
                if (!isset($map[$k]) || ($item[$field] ?? 0) >= ($map[$k][$field] ?? 0)) {
                    $map[$k] = $item;
                }
            }
        }
        return array_values($map);
    }

    /**
     * @param array<int, mixed> $a
     * @param array<int, mixed> $b
     * @return array<string, float>
     */
    private function soldNotIn(array $a, array $b, callable $keyFn): array
    {
        $seen = [];
        foreach ($b as $v) {
            if (is_array($v)) {
                $seen[$keyFn($v)] = true;
            }
        }
        $totals = [];
        foreach ($a as $v) {
            if (!is_array($v) || isset($seen[$keyFn($v)])) {
                continue;
            }
            foreach (($v['items'] ?? []) as $item) {
                $k = ($v['suc'] ?? 0) . '|' . ($item['code'] ?? '');
                $totals[$k] = ($totals[$k] ?? 0.0) + (float)($item['qty'] ?? 0);
            }
        }
        return $totals;
    }
}
