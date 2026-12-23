<?php
declare(strict_types=1);

namespace CajaRemota\Domain\Niche;

/**
 * Define las capacidades permitidas para un rubro/nicho comercial (unidades y metadatos de producto).
 * Open/Closed: sumar un rubro nuevo implica registrar un nuevo NicheDefinition, sin tocar la lógica central.
 */
final class NicheDefinition
{
    private string $id;
    private string $label;
    /** @var string[] */
    private array $allowedUnits;
    /** @var array<string, array<string, mixed>> */
    private array $productMetaSchema;

    /**
     * @param string[]                            $allowedUnits
     * @param array<string, array<string, mixed>> $productMetaSchema
     */
    public function __construct(
        string $id,
        string $label,
        array $allowedUnits = ['u', 'kg'],
        array $productMetaSchema = []
    ) {
        $this->id = $id;
        $this->label = $label;
        $this->allowedUnits = $allowedUnits;
        $this->productMetaSchema = $productMetaSchema;
    }

    public function id(): string
    {
        return $this->id;
    }

    public function label(): string
    {
        return $this->label;
    }

    /** @return string[] */
    public function allowedUnits(): array
    {
        return $this->allowedUnits;
    }

    /** @return array<string, array<string, mixed>> */
    public function productMetaSchema(): array
    {
        return $this->productMetaSchema;
    }

    public function sanitizeUnit(mixed $unit): string
    {
        $u = is_scalar($unit) ? strtolower(trim((string)$unit)) : 'u';
        return in_array($u, $this->allowedUnits, true) ? $u : 'u';
    }

    /**
     * Valida y limpia metadatos específicos del nicho. Devuelve null si no hay claves válidas.
     *
     * @return array<string, mixed>|null
     */
    public function sanitizeProductMeta(mixed $raw): ?array
    {
        if (!is_array($raw) || $this->productMetaSchema === []) {
            return null;
        }
        $clean = [];
        foreach ($this->productMetaSchema as $key => $rule) {
            if (!array_key_exists($key, $raw)) {
                continue;
            }
            $val = $raw[$key];
            $type = $rule['type'] ?? 'string';
            if ($type === 'string') {
                if (!is_scalar($val)) {
                    continue;
                }
                $max = (int)($rule['max'] ?? 60);
                $str = mb_substr(trim((string)$val), 0, $max);
                if ($str !== '') {
                    $clean[$key] = $str;
                }
            } elseif ($type === 'date') {
                if (!is_scalar($val)) {
                    continue;
                }
                $str = trim((string)$val);
                if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $str)) {
                    $clean[$key] = $str;
                }
            } elseif ($type === 'bool') {
                $clean[$key] = (bool)$val;
            } elseif ($type === 'number') {
                if (!is_int($val) && !is_float($val)) {
                    continue;
                }
                $num = (float)$val;
                if (!is_finite($num)) {
                    continue;
                }
                if (isset($rule['min']) && $num < (float)$rule['min']) {
                    continue;
                }
                $clean[$key] = $num == floor($num) && abs($num) < 9e15 ? (int)$num : round($num, 3);
            } elseif ($type === 'enum') {
                if (!is_scalar($val)) {
                    continue;
                }
                $str = trim((string)$val);
                $allowed = $rule['values'] ?? [];
                if (in_array($str, $allowed, true)) {
                    $clean[$key] = $str;
                }
            }
        }
        return $clean === [] ? null : $clean;
    }
}
