# Arma una copia local de la web con SQLite y sin correos. Lo llama probar.py; no toca la web real.
import re,sys,os,shutil,sqlite3
S=sys.argv[1];R=S+'/rig';W=R+'/www';src=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
shutil.rmtree(R,ignore_errors=True);shutil.copytree(src,W,ignore=shutil.ignore_patterns('capturas','paletas.html','pruebas','seo','.git','config-cajaremota.php'))
open(R+'/config-cajaremota.php','w').write("<?php return ['db_host'=>'x','db_nombre'=>'x','db_usuario'=>'x','db_clave'=>'x'];")
b=open(W+'/api/_base.php',encoding='utf-8').read()
i=b.index("  try {\n    $pdo = new PDO(" if '\r' not in b else "  try {\r\n    $pdo = new PDO(");j=b.index('  return $pdo;',i)
b=b[:i]+"""  $pdo = new PDO('sqlite:' . __DIR__ . '/../../t.db', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  $pdo->sqliteCreateFunction('NOW', fn() => date('Y-m-d H:i:s'), 0);
"""+b[j:]
b=b.replace('function q(string $sql, array $p = []): PDOStatement {',r'''function q(string $sql, array $p = []): PDOStatement {
  $sql = preg_replace_callback('/DATE_ADD\(NOW\(\), INTERVAL (\d+) (DAY|MINUTE)\)/', fn($m) => "'" . date('Y-m-d H:i:s', strtotime("+$m[1] $m[2]")) . "'", $sql);
  $sql = str_replace(' FOR UPDATE', '', $sql); $sql = str_replace('INSERT IGNORE', 'INSERT OR IGNORE', $sql);
  if (str_contains($sql, 'INTO datos') && str_contains($sql, 'IF(')) $sql = 'INSERT OR REPLACE INTO datos (negocio_id, contenido) VALUES (?, ?)';
  $sql = str_replace('ON DUPLICATE KEY UPDATE contenido = VALUES(contenido), version = version + 1', 'ON CONFLICT(negocio_id) DO UPDATE SET contenido = excluded.contenido, version = version + 1', $sql);''')
open(W+'/api/_base.php','w',encoding='utf-8').write(b)
c=open(W+'/api/_correo.php',encoding='utf-8').read()
c=c.replace("  global $CFG;\n" if "  global $CFG;\n" in c else "  global $CFG;","  file_put_contents(__DIR__ . '/../../correo.txt', $asunto); return true;\n",1);open(W+'/api/_correo.php','w',encoding='utf-8').write(c)
for f in ('app.html','dueno.html'):
    t=open(W+'/'+f,encoding='utf-8').read();t,n=re.subn(r'const REAL=[^;]*;','const REAL=true;',t,count=1);assert n;open(W+'/'+f,'w',encoding='utf-8').write(t)
ins=open(W+'/api/instalar.php',encoding='utf-8').read();db=sqlite3.connect(R+'/t.db')
for m in re.finditer(r'"CREATE TABLE IF NOT EXISTS (\w+) \((.*?)\n\) ENGINE',ins,re.S):
    cols=[]
    for l in m[2].split('\n'):
        l=re.sub(r'--.*','',l).strip().rstrip(',')
        if not l or re.match(r'(KEY|CONSTRAINT)\b',l):continue
        u=re.match(r'UNIQUE KEY \w+ (\(.*\))',l)
        if u: cols.append('UNIQUE '+u[1]);continue
        l=re.sub(r'(INT|BIGINT|TINYINT(\(\d\))?) UNSIGNED','INTEGER',l).replace('INTEGER AUTO_INCREMENT PRIMARY KEY','INTEGER PRIMARY KEY AUTOINCREMENT').replace('INT AUTO_INCREMENT PRIMARY KEY','INTEGER PRIMARY KEY AUTOINCREMENT')
        l=re.sub(r' ON UPDATE CURRENT_TIMESTAMP','',l);cols.append(l)
    db.execute(f'CREATE TABLE {m[1]} ('+','.join(cols)+')')
for t,c,d in re.findall(r"agregar_columna\('(\w+)', '(\w+)', [\"'](.*?)[\"']\);",ins): db.execute(f'ALTER TABLE {t} ADD COLUMN {c} {d}')
db.commit();print('listo')
