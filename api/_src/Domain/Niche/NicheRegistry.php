<?php
declare(strict_types=1);

namespace CajaRemota\Domain\Niche;

/**
 * Registro central de nichos soportados en CajaRemota.
 * Para incorporar un nuevo rubro (ej. Librería, Petshop), registrar su NicheDefinition acá.
 */
final class NicheRegistry
{
    /** @var array<string, NicheDefinition> */
    private array $definitions = [];

    public function __construct()
    {
        $this->registerDefaultDefinitions();
    }

    public function register(NicheDefinition $definition): void
    {
        $this->definitions[$definition->id()] = $definition;
    }

    public function forBusinessType(?string $businessType): NicheDefinition
    {
        $normalized = mb_strtolower(trim((string)$businessType));
        if (str_contains($normalized, 'ferreter')) {
            return $this->definitions['ferreteria'];
        }
        if (str_contains($normalized, 'farmac')) {
            return $this->definitions['farmacia'];
        }
        if (str_contains($normalized, 'carnic')) {
            return $this->definitions['carniceria'];
        }
        if (str_contains($normalized, 'poller')) {
            return $this->definitions['polleria'];
        }
        if (str_contains($normalized, 'verduler')) {
            return $this->definitions['verduleria'];
        }
        if (str_contains($normalized, 'mayorist')) {
            return $this->definitions['mayorista'];
        }
        if (str_contains($normalized, 'almac') || str_contains($normalized, 'despens')) {
            return $this->definitions['almacen'];
        }
        return $this->definitions['kiosco'];
    }

    private function registerDefaultDefinitions(): void
    {
        $kioscoSchema = [
            'vto' => ['type' => 'date'],
            'retornable' => ['type' => 'bool'],
        ];
        $this->register(new NicheDefinition('kiosco', 'Kiosco', ['u', 'kg'], $kioscoSchema));
        $this->register(new NicheDefinition('almacen', 'Despensa / Almacén', ['u', 'kg'], $kioscoSchema));
        $this->register(new NicheDefinition('carniceria', 'Carnicería', ['u', 'kg'], []));
        $this->register(new NicheDefinition('polleria', 'Pollería', ['u', 'kg'], []));
        $this->register(new NicheDefinition('verduleria', 'Verdulería', ['u', 'kg'], []));
        $this->register(new NicheDefinition('mayorista', 'Mayorista', ['u', 'kg'], [
            'bultoCant' => ['type' => 'number', 'min' => 1],
        ]));
        $this->register(new NicheDefinition('ferreteria', 'Ferretería', ['u', 'kg', 'm', 'l', 'pack'], [
            'marca' => ['type' => 'string', 'max' => 60],
            'medida' => ['type' => 'string', 'max' => 40],
            'ubicacion' => ['type' => 'string', 'max' => 40],
            'bultoCant' => ['type' => 'number', 'min' => 0],
        ]));
        $this->register(new NicheDefinition('farmacia', 'Farmacia', ['u', 'kg', 'blister'], [
            'lote' => ['type' => 'string', 'max' => 40],
            'vto' => ['type' => 'date'],
            'droga' => ['type' => 'string', 'max' => 80],
            'laboratorio' => ['type' => 'string', 'max' => 60],
            'receta' => ['type' => 'enum', 'values' => ['libre', 'simple', 'archivada']],
        ]));
    }
}
