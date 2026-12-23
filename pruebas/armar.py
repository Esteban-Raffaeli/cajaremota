# Arma una copia local de la web con SQLite y sin correos. Lo llama probar.py; no toca la web real.
import os, re, shutil, subprocess, sys

S = sys.argv[1]
R = S + '/rig'
W = R + '/www'
src = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
php = shutil.which('php') or sys.exit('No encuentro PHP para armar la base local.')

shutil.rmtree(R, ignore_errors=True)
shutil.copytree(
    src,
    W,
    ignore=shutil.ignore_patterns('capturas', 'paletas.html', 'pruebas', 'seo', '.git', 'GEMINI.md', 'config-cajaremota.php'),
)

cfg = f"""<?php
return [
  'db_driver'    => 'sqlite',
  'db_sqlite'    => __DIR__ . '/t.db',
  'mail_driver'  => 'file',
  'mail_archivo' => __DIR__ . '/correo.txt',
  'admins'       => ['admin@ejemplo.test'],
  'soporte_destino'   => 'soporte@ejemplo.test',
  'soporte_remitente' => 'no-reply@ejemplo.test',
];
"""
with open(R + '/config-cajaremota.php', 'w', encoding='utf-8') as f:
    f.write(cfg)

env_path = W + '/assets/js/core/env.js'
with open(env_path, encoding='utf-8') as f:
    env_src = f.read()
env_src, n1 = re.subn(r'export const REAL = [^;]*;', 'export const REAL = true;', env_src, count=1)
env_src, n2 = re.subn(r'export const REAL_ADMIN = [^;]*;', 'export const REAL_ADMIN = true;', env_src, count=1)
assert n1 == 1 and n2 == 1, (n1, n2)
with open(env_path, 'w', encoding='utf-8') as f:
    f.write(env_src)

res = subprocess.run([php, W + '/api/instalar.php'], capture_output=True, text=True)
if res.returncode != 0:
    print(res.stdout, res.stderr)
    sys.exit('Fallo al inicializar SQLite con api/instalar.php')

print('listo')
