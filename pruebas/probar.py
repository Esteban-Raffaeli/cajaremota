"""Pruebas locales de CajaRemota. No toca la web real ni manda correos.

  python pruebas/probar.py          corre todas las pruebas del servidor
  python pruebas/probar.py --abrir  deja la web andando en http://127.0.0.1:8783 (Ctrl+C para cerrar)

Hace falta Python 3 y PHP 8.3.
"""
import os,shutil,socket,subprocess,sys,time
A=os.path.dirname(os.path.abspath(__file__));L=os.path.join(A,'_local').replace('\\','/');PUERTO=8783
php=shutil.which('php') or sys.exit('No encuentro PHP. En Windows: winget install PHP.PHP.8.3')
with socket.socket() as s:
    if s.connect_ex(('127.0.0.1',PUERTO))==0: sys.exit(f'El puerto {PUERTO} está ocupado: cerrá la otra prueba y volvé a correr.')
def corre(f): return subprocess.run([sys.executable,'-X','utf8',os.path.join(A,f),L]).returncode
os.makedirs(L,exist_ok=True)
if corre('armar.py'): sys.exit('No se pudo armar la copia local.')
hay=subprocess.run([php,'-m'],capture_output=True,text=True).stdout.lower().split()
cmd=[php]
if os.name=='nt': cmd+=['-d','extension_dir='+os.path.join(os.path.dirname(os.path.realpath(php)),'ext')]
for e in ('pdo_sqlite','mbstring','openssl','curl','fileinfo'):
    if e not in hay: cmd+=['-d','extension='+e]
log=open(L+'/php.log','w');srv=subprocess.Popen(cmd+['-S',f'127.0.0.1:{PUERTO}','-t',L+'/rig/www',A+'/ruta.php'],stdout=log,stderr=log)
fin=0
try:
    for _ in range(50):
        with socket.socket() as s:
            if s.connect_ex(('127.0.0.1',PUERTO))==0: break
        time.sleep(.1)
    else: sys.exit('PHP no arrancó. Mirá pruebas/_local/php.log')
    if '--abrir' in sys.argv:
        print(f'Abierto en http://127.0.0.1:{PUERTO}/  (caja: /app, dueño: /dueno)\nLos correos no salen: el código queda en pruebas/_local/rig/correo.txt\nCtrl+C para cerrar.');srv.wait()
    else: fin=corre('ataque.py')
except KeyboardInterrupt: pass
finally: srv.terminate();srv.wait()
sys.exit(fin)
