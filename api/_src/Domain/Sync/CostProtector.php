<?php
declare(strict_types=1);

namespace CajaRemota\Domain\Sync;

/**
 * Oculta costos al rol empleado y los repone en servidor sin perder historial.
 */
final class CostProtector
{
    /** @param array<string, mixed> $data @return array<string, mixed> */
    public static function stripCosts(array $data): array
    {
        foreach (($data['prods'] ?? []) as $i => $p) {
            unset($data['prods'][$i]['cost'], $data['prods'][$i]['costTs']);
        }
        foreach (($data['sales'] ?? []) as $i => $v) {
            foreach (($v['items'] ?? []) as $j => $_) {
                unset($data['sales'][$i]['items'][$j]['cost']);
            }
        }
        return $data;
    }

    /**
     * Vuelve a poner los costos que la caja no conocía y completa los de ventas nuevas.
     *
     * @param array<string, mixed> $old
     * @param array<string, mixed> $new
     * @return array<string, mixed>
     */
    public static function restoreCosts(array $old, array $new): array
    {
        $oldProds = [];
        foreach (($old['prods'] ?? []) as $p) {
            if (is_array($p) && isset($p['id'])) {
                $oldProds['i' . $p['id']] = $p;
            }
        }

        $costByCode = [];
        foreach (($new['prods'] ?? []) as $i => $p) {
            if (!is_array($p) || !isset($p['id'])) {
                continue;
            }
            $prev = $oldProds['i' . $p['id']] ?? null;
            if ($prev && !array_key_exists('cost', $p)) {
                $p['cost'] = $prev['cost'] ?? null;
                if (isset($prev['costTs'])) {
                    $p['costTs'] = $prev['costTs'];
                }
                $new['prods'][$i] = $p;
            }
            if (isset($p['cost'])) {
                $costByCode[($p['suc'] ?? 0) . '|' . ($p['code'] ?? '')] = $p['cost'];
            }
        }

        $oldSales = [];
        foreach (($old['sales'] ?? []) as $v) {
            if (is_array($v)) {
                $oldSales[self::saleKey($v)] = $v;
            }
        }

        foreach (($new['sales'] ?? []) as $i => $v) {
            if (!is_array($v)) {
                continue;
            }
            $prevSale = $oldSales[self::saleKey($v)] ?? null;
            foreach (($v['items'] ?? []) as $j => $item) {
                if (!is_array($item) || isset($item['cost'])) {
                    continue;
                }
                $code = (string)($item['code'] ?? '');
                $cost = null;
                foreach (($prevSale['items'] ?? []) as $oldItem) {
                    if ((string)($oldItem['code'] ?? '') === $code && isset($oldItem['cost'])) {
                        $cost = $oldItem['cost'];
                        break;
                    }
                }
                $new['sales'][$i]['items'][$j]['cost'] = $cost ?? $costByCode[($v['suc'] ?? 0) . '|' . $code] ?? null;
            }
        }

        return $new;
    }

    /** @param array<string, mixed> $sale */
    public static function saleKey(array $sale): string
    {
        return ($sale['suc'] ?? 0) . '|' . ($sale['num'] ?? 0) . '|' . ($sale['ts'] ?? 0);
    }
}
