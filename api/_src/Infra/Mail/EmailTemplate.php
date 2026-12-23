<?php
declare(strict_types=1);

namespace CajaRemota\Infra\Mail;

/**
 * Plantilla HTML unificada para los correos transaccionales de CajaRemota.
 */
final class EmailTemplate
{
    public static function render(string $title, string $contentHtml): string
    {
        return '<div style="background:#fff8ee;padding:28px 12px;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#2a1a12">'
            . '<div style="max-width:520px;margin:0 auto;background:#fffdf9;border:1px solid #eedfca;border-radius:18px;padding:30px">'
            . '<div style="font-weight:800;font-size:18px;margin-bottom:18px">'
            . '<span style="display:inline-block;background:#e63b2e;color:#fff;border-radius:8px;padding:2px 8px;margin-right:6px">▌▌▌</span>CajaRemota</div>'
            . '<h1 style="font-size:22px;margin:0 0 12px">' . htmlspecialchars($title, ENT_QUOTES, 'UTF-8') . '</h1>'
            . $contentHtml
            . '<p style="color:#7a6656;font-size:12.5px;margin-top:26px">Si no fuiste vos, ignorá este correo. · cajaremota.com</p>'
            . '</div></div>';
    }
}
