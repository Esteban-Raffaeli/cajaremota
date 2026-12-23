import json, sqlite3, sys, time, re, copy, urllib.request, urllib.error, urllib.parse

S = sys.argv[1]
B = 'http://127.0.0.1:8783/api/'
T = {}
N = [0, 0]


def api(f, d=None, tok=None, due=None):
    h = {'Content-Type': 'application/json'}
    if tok:
        h['Authorization'] = 'Bearer ' + tok
    if due:
        h['X-Dueno'] = due
    r = urllib.request.Request(B + f, json.dumps(d).encode() if d is not None else None, h)
    try:
        x = urllib.request.urlopen(r)
        c = x.status
    except urllib.error.HTTPError as e:
        x = e
        c = e.code
    t = x.read().decode()
    try:
        j = json.loads(t)
    except Exception:
        print('RESPUESTA ROTA', f, d and d.get('accion'), t[:600])
        raise
    j['_c'] = c
    return j


def post_form(f, fields):
    data = urllib.parse.urlencode(fields).encode()
    r = urllib.request.Request(B + f, data, {'Content-Type': 'application/x-www-form-urlencoded'})
    try:
        x = urllib.request.urlopen(r)
        c = x.status
    except urllib.error.HTTPError as e:
        x = e
        c = e.code
    j = json.loads(x.read().decode())
    j['_c'] = c
    return j


def ok(n, c, x=''):
    N[0 if c else 1] += 1
    print(('OK   ' if c else 'FALLA'), n, '' if c else x)


cod = lambda: re.search(r'(\d{6})$', open(S + '/rig/correo.txt', encoding='utf-8').read())[1]


def sql(q, *a):
    d = sqlite3.connect(S + '/rig/t.db')
    r = d.execute(q, a).fetchall()
    d.commit()
    d.close()
    return r


def reg(u, tipo='Kiosco'):
    return api('cuenta.php', dict(accion='registro', email=u + '@ejemplo.test', local='Local ' + u, nombre='Prueba', usuario=u, clave='prueba1', tipo=tipo, acepta=True, productos=False))


# --- 1. cuenta sin vencimiento
reg('uno')
api('cuenta.php', dict(accion='recuperar', email='uno@ejemplo.test'))
j = api('cuenta.php', dict(accion='restablecer', email='uno@ejemplo.test', codigo=cod(), clave='prueba2'))
v = sql("select prueba_hasta,estado from negocios where id=1")[0]
ok('activar con "recuperar" deja vencimiento a 30 dias', j['ok'] and v[0] and 29 < (time.mktime(time.strptime(v[0], '%Y-%m-%d %H:%M:%S')) - time.time()) / 86400 < 31, v)
t1 = j['token']
sql("update negocios set prueba_hasta=null,creado=datetime('now','-60 days') where id=1")
r = api('datos.php', tok=t1)
ok('cuenta vieja sin vencimiento, de hace 60 dias: bloqueada', r['_c'] == 402, r)
sql("update negocios set estado='prueba',prueba_hasta=null,creado=datetime('now','-5 days') where id=1")
ok('cuenta vieja de hace 5 dias: sigue en prueba y con fecha', api('datos.php', tok=t1)['_c'] == 200 and sql("select prueba_hasta from negocios where id=1")[0][0])
sql("update usuarios set verificado=1 where id=1")
pv = sql("select prueba_hasta from negocios where id=1")
api('cuenta.php', dict(accion='recuperar', email='uno@ejemplo.test'))
api('cuenta.php', dict(accion='restablecer', email='uno@ejemplo.test', codigo=cod(), clave='prueba2'))
ok('recuperar en una cuenta activa no regala dias', pv == sql("select prueba_hasta from negocios where id=1"))

# --- 2. permisos
reg('dos')
E = api('cuenta.php', dict(accion='verificar', email='dos@ejemplo.test', codigo=cod()))['token']
now = int(time.time() * 1000)
P = lambda i, c, p, co, st: dict(id=i, suc=1, code=c, name='P' + c, sec='Almacén', unit='u', price=p, cost=co, stock=st, min=2, em='🛒', upd=1)
D = dict(biz=dict(name='Dos'), sucs=[dict(id=1, name='Central', pv=1, emp='Juan')], act=1, prods=[P(1, 'A', 1000, 600, 50), P(2, 'B', 500, 300, 20)], cats=[dict(name='Almacén', em='🛒')], sales=[], cierres=[], lastClose={'1': 0}, num={'1': 1}, cfg=dict(fiado='si', rec={}), clientes=[dict(id='c1', name='Marta', tel='', tope=5000, upd=1)], fiado=[])
r = api('datos.php', dict(contenido=D, version=1), E)
ok('primer guardado', r['ok'], r)
g = api('datos.php', tok=E)
C = g['contenido']
V = g['version']
ok('la caja no recibe costos', g['rol'] == 'caja' and '"cost' not in json.dumps(C), C)


def venta(num, items, **k):
    tot = sum(q * p for _, q, p in items)
    return {**dict(id=num, suc=1, num=num, ts=now + num, items=[dict(code=c, name='P' + c, sec='Almacén', unit='u', qty=q, price=p, cost=None) for c, q, p in items], sub=tot, pct=0, rec=0, total=tot, n=0, cuota=0, method='cash', user='Juan', paga=tot, vuelto=0), **k}


def srv(nid=2):
    return json.loads(sql("select contenido from datos where negocio_id=?", nid)[0][0])


def ver(nid=2):
    return sql("select version from datos where negocio_id=?", nid)[0][0]


def emp(X, v=None, due=None, tok=None, nid=2):
    return api('datos.php', dict(contenido=X, version=ver(nid) if v is None else v), tok or E, due)


def base():
    return copy.deepcopy(api('datos.php', tok=E)['contenido'])


X = base()
X['sales'].append(venta(1, [('A', 2, 1000)]))
X['prods'][0]['stock'] = 48
X['num']['1'] = 2
r = emp(X)
s = srv()
ok('venta normal: entra, baja stock, guarda el costo y no devuelve nada', r['ok'] and 'contenido' not in r and s['prods'][0]['stock'] == 48 and s['sales'][0]['items'][0]['cost'] == 600 and 'rev' not in s['sales'][0], (r, s['sales']))
emp(X)
ok('reintentar no duplica', len(srv()['sales']) == 1 and srv()['prods'][0]['stock'] == 48)

X = base()
X['prods'][0].update(price=1, cost=1, costTs=now * 9, upd=now * 9, name='HACK', stock=9999)
X['prods'].pop(1)
X['borrados'] = [dict(id=2, ts=now * 9)]
X['cfg'] = {'fiado': 'no'}
X['biz'] = {'name': 'x'}
X['sucs'].append(dict(id=2, name='x'))
X['sales'] = []
X['clientes'][0]['tope'] = 0
X['lastClose']['1'] = now * 9
r = emp(X)
s = srv()
ok('empleado no puede cambiar precio, costo, stock, borrar productos/ventas, ajustes, sucursales ni limites', s['prods'][0]['price'] == 1000 and s['prods'][0]['cost'] == 600 and s['prods'][0]['stock'] == 48 and len(s['prods']) == 2 and s['cfg']['fiado'] == 'si' and s['biz']['name'] == 'Dos' and len(s['sucs']) == 1 and len(s['sales']) == 1 and s['clientes'][0]['tope'] == 5000 and s['lastClose']['1'] == 0, s)
ok('y la caja recibe los datos buenos, sin costos', 'contenido' in r and r['contenido']['prods'][0]['price'] == 1000 and '"cost' not in json.dumps(r['contenido']))
emp(X, 0)
ok('lo mismo con version vieja', srv()['prods'][0]['price'] == 1000 and len(srv()['sales']) == 1)

X = base()
X['sales'].append(venta(2, [('A', 1, 400)]))
X['sales'].append(venta(3, [('B', -5, 500)]))
X['sales'].append(venta(4, [('B', 2, 500)], total=10, user='Dueño'))
X['sales'][0]['total'] = 1
emp(X)
s = srv()
v = {q['num']: q for q in s['sales']}
ok('descuento sin contrasena: se guarda y queda marcado con el precio real', v[2].get('rev') == ['precio'] and v[2]['items'][0]['orig'] == 1000, v[2])
ok('cantidad negativa: no entra', 3 not in v)
ok('total falso se corrige y no firma como Dueño', v[4]['total'] == 1000 and v[4]['user'] == 'Juan', v[4])
ok('venta vieja no cambia', v[1]['total'] == 2000)

X = base()
X['prods'] += [
    dict(id=now * 1000, suc=1, code='N', name='Nuevo <b>', sec='Nueva', unit='u', price=300, cost=10, stock=10, min=1, em='<img src=x onerror=1>', upd=now),
    dict(id=now * 1000 + 1, suc=1, code='A', name='Copia', sec='x', unit='u', price=1, stock=1, upd=now),
]
X['cats'].append(dict(name='Nueva', em='🍬'))
X['clientes'].append(dict(id='c2', name='Pepe', tel='1', tope=0, upd=now))
X['sales'].append(venta(5, [('N', 1, 300)]))
X['prods'][2]['stock'] = 9
emp(X)
s = srv()
p = [q for q in s['prods'] if q['code'] == 'N']
ok('producto, categoria y cliente nuevos: entran, sin costo y con emoji limpio', len(p) == 1 and p[0]['cost'] is None and p[0]['em'] == '📦' and p[0]['stock'] == 9 and any(c['name'] == 'Nueva' for c in s['cats']) and len(s['clientes']) == 2, p)
ok('no deja duplicar un codigo con otro precio', sum(q['code'] == 'A' for q in s['prods']) == 1)

f = lambda i, n, m, **k: dict(id=i, cli='c1', ts=now + n, tipo='venta', monto=m, num=n, suc=1, user='Juan', upd=now, **k)
X = base()
X['sales'] += [venta(6, [('A', 4, 1000)], method='fiado', cli='c1', cliN='Marta', debe=4000), venta(7, [('A', 3, 1000)], method='fiado', cli='c1', cliN='Marta', debe=0)]
X['fiado'] = [f('f6', 6, 1)]
emp(X)
s = srv()
v = {q['num']: q for q in s['sales']}
deb = sum(m['monto'] for m in s['fiado'])
ok('fiado: deuda por el importe real aunque la caja mande otro o ninguno', deb == 7000 and len(s['fiado']) == 2, s['fiado'])
ok('pasarse del limite queda marcado, la primera no', 'rev' not in v[6] and v[7].get('rev') == ['fiado'], v[7])

X = base()
for m in X['fiado']:
    m['anul'] = True
    m['upd'] = now * 9
X['fiado'].append(dict(id='p1', cli='c1', ts=now + 20, tipo='pago', monto=1500, method='cash', suc=1, user='Juan', upd=now))
emp(X)
s = srv()
ok('no puede anular deudas; si cobrar', not any(m.get('anul') for m in s['fiado']) and len(s['fiado']) == 3)

X = base()
X['cierres'].append(dict(id=1, suc=1, ts=now + 50, **{'from': 0}, n=0, total=0, by={}, fcob=0, fcash=0, esperado=100, contado=100, user='Juan'))
X['lastClose']['1'] = now + 50
emp(X)
s = srv()
c = s['cierres'][0]
ok('cierre: lo esperado lo calcula el servidor', c['contado'] == 100 and c['esperado'] == 2000 + 400 + 1000 + 300 + 1500 and c['total'] == 2000 + 400 + 1000 + 300 + 7000 and s['lastClose']['1'] == now + 50, c)

# permiso
ok('clave incorrecta no da permiso', 'dueno' not in api('cuenta.php', dict(accion='clave', clave='nada1', modo='entrar'), E))
d = api('cuenta.php', dict(accion='clave', clave='prueba1', modo='accion'), E)['dueno']
g = api('datos.php', tok=E, due=d)
ok('permiso de accion: sigue sin ver costos', '"cost' not in json.dumps(g['contenido']))
X = g['contenido']
X['prods'][0].update(price=1200, upd=now + 60)
X['prods'] = [q for q in X['prods'] if q['id'] != 2]
X['borrados'] = [dict(id=2, ts=now + 60)]
r = emp(X, due=d)
s = srv()
ok('con contrasena cambia precio y borra, y los costos no se pierden', s['prods'][0]['price'] == 1200 and s['prods'][0]['cost'] == 600 and not any(q['id'] == 2 for q in s['prods']) and s['sales'][0]['items'][0]['cost'] == 600, s['prods'])
r = emp(X, 1, due=d)
s = srv()
ok('idem juntando con version vieja', s['prods'][0]['cost'] == 600 and 'contenido' in r and '"cost' not in json.dumps(r['contenido']))
ok('copias: accion puede crear, no ver', api('copias.php', dict(accion='crear', motivo='x'), E, d)['ok'] and api('copias.php', dict(accion='ver', id=1), E, d)['_c'] == 403)
d2 = api('cuenta.php', dict(accion='clave', clave='prueba1', modo='entrar'), E)['dueno']
ok('el permiso anterior deja de valer', api('datos.php', tok=E, due=d).get('dueno_vencido') == True)
g = api('datos.php', tok=E, due=d2)
ok('dueño ve costos', g['contenido']['prods'][0]['cost'] == 600)
X = g['contenido']
X['prods'][0].update(cost=700, costTs=now + 70, upd=now + 70)
X['sucs'].append(dict(id=2, name='Norte', pv=2, emp='Ana'))
emp(X, due=d2)
s = srv()
ok('dueño cambia costo y agrega sucursal', s['prods'][0]['cost'] == 700 and len(s['sucs']) == 2 and sql("select sucursales from negocios where id=2")[0][0] == 2)
ok('copias dueño: lista y ver', api('copias.php', tok=E, due=d2)['ok'] and api('copias.php', dict(accion='ver', id=1), E, d2)['ok'])
api('cuenta.php', dict(accion='soltar'), E)
r = emp(X, due=d2)
ok('al soltar, el permiso muere', r['_c'] == 403 and r.get('dueno_vencido'))
d3 = api('cuenta.php', dict(accion='clave', clave='prueba1', modo='entrar'), E)['dueno']
sql("update sesiones set dueno_hasta='2020-01-01 00:00:00'")
ok('permiso vencido se rechaza', api('datos.php', tok=E, due=d3)['_c'] == 403)
for a in ('crear', 'ver'):
    ok('empleado sin permiso: copias ' + a, api('copias.php', dict(accion=a, id=1), E)['_c'] == 403)
ok('empleado sin permiso: lista de copias y cancelar debito', api('copias.php', tok=E)['_c'] == 403 and api('pagar.php', dict(accion='cancelar_auto'), E)['_c'] == 403)
r = api('pagar.php', dict(accion='estado'), E)
ok('plan sin correo ni pagos para el empleado', r['ok'] and r['email'] == '' and r['pagos'] == [], r)
K = api('cuenta.php', dict(accion='ingresar', usuario='dos', clave='prueba1', vista='dueno'))
g = api('datos.php', tok=K['token'])
ok('celular del dueño: ve costos sin permiso extra', g['rol'] == 'dueno' and g['contenido']['prods'][0]['cost'] == 700)

# --- 3. Seguridad de instalar.php y optimización desde_version
ok('instalar.php bloqueado en web si la DB ya esta instalada', api('instalar.php')['_c'] == 403)
v_act = ver(2)
sc = api(f'datos.php?desde_version={v_act}', tok=E)
ok('datos.php?desde_version actual devuelve sin_cambios sin contenido', sc['ok'] and sc.get('sin_cambios') is True and 'contenido' not in sc and sc['version'] == v_act, sc)
cc = api(f'datos.php?desde_version={max(1, v_act - 1)}', tok=E)
ok('datos.php?desde_version vieja devuelve contenido completo', cc['ok'] and 'sin_cambios' not in cc and 'contenido' in cc, cc)

# --- 4. Extensibilidad Multi-Nicho (Ferretería / Farmacia / Kiosco)
reg('ferre', tipo='Ferretería')
F = api('cuenta.php', dict(accion='verificar', email='ferre@ejemplo.test', codigo=cod()))['token']
nid_f = sql("select id from negocios where tipo='Ferretería'")[0][0]
DF = dict(biz=dict(name='Ferretería El Tornillo'), sucs=[dict(id=1, name='Central', pv=1, emp='Luis')], act=1, prods=[P(1, 'T1', 500, 300, 10)], cats=[dict(name='Tornillería', em='🔩')], sales=[], cierres=[], lastClose={'1': 0}, num={'1': 1}, cfg=dict(fiado='si', rec={}), clientes=[], fiado=[])
api('datos.php', dict(contenido=DF, version=1), F)
XF = copy.deepcopy(api('datos.php', tok=F)['contenido'])
XF['prods'].append(dict(id=9001, suc=1, code='CABLE', name='Cable 2.5mm', sec='Electricidad', unit='m', price=1200, stock=50, min=5, em='⚡', upd=now, meta=dict(marca='Pirelli', medida='2.5mm', ubicacion='P1', hack='x')))
XF['sales'].append(dict(id=1, suc=1, num=1, ts=now + 100, items=[dict(code='CABLE', name='Cable 2.5mm', sec='Electricidad', unit='m', qty=2.5, price=1200, cost=None)], sub=3000, pct=0, rec=0, total=3000, n=0, cuota=0, method='cash', user='Luis', paga=3000, vuelto=0))
XF['prods'][1]['stock'] = 47.5
rf = emp(XF, tok=F, nid=nid_f)
sf = srv(nid_f)
cable = [x for x in sf['prods'] if x['code'] == 'CABLE'][0]
ok('nicho Ferretería acepta unidad metro y meta segura, limpiando claves ajenas', cable['unit'] == 'm' and cable['meta'] == {'marca': 'Pirelli', 'medida': '2.5mm', 'ubicacion': 'P1'} and 'contenido' in rf, cable)

reg('farma', tipo='Farmacia')
FA = api('cuenta.php', dict(accion='verificar', email='farma@ejemplo.test', codigo=cod()))['token']
nid_fa = sql("select id from negocios where tipo='Farmacia'")[0][0]
DFA = dict(biz=dict(name='Farmacia Sur'), sucs=[dict(id=1, name='Central', pv=1, emp='Ana')], act=1, prods=[P(1, 'IB', 2000, 1200, 20)], cats=[dict(name='Venta libre', em='💊')], sales=[], cierres=[], lastClose={'1': 0}, num={'1': 1}, cfg=dict(fiado='si', rec={}), clientes=[], fiado=[])
api('datos.php', dict(contenido=DFA, version=1), FA)
XFA = copy.deepcopy(api('datos.php', tok=FA)['contenido'])
XFA['prods'].append(dict(id=9002, suc=1, code='IBU', name='Ibuprofeno 600', sec='Venta libre', unit='blister', price=2500, stock=30, min=5, em='💊', upd=now, meta=dict(droga='Ibuprofeno', lote='L24', vto='2027-08-01', receta='libre', invalido='nope')))
emp(XFA, tok=FA, nid=nid_fa)
sfa = srv(nid_fa)
ibu = [x for x in sfa['prods'] if x['code'] == 'IBU'][0]
ok('nicho Farmacia acepta blister, lote, vto y receta validados', ibu['unit'] == 'blister' and ibu['meta'] == {'lote': 'L24', 'vto': '2027-08-01', 'droga': 'Ibuprofeno', 'receta': 'libre'}, ibu)

XK = base()
XK['prods'].append(dict(id=now * 2000, suc=1, code='BLI', name='Test', sec='Almacén', unit='blister', price=100, stock=5, min=1, upd=now, meta=dict(droga='x')))
emp(XK)
sk = srv()
bli = [x for x in sk['prods'] if x['code'] == 'BLI'][0]
ok('kiosco no admite unidad blister ni meta de farmacia', bli['unit'] == 'u' and 'meta' not in bli, bli)

# --- 5. Soporte unificado
sp_hp = post_form('soporte.php', dict(origen='web', correo='dos@ejemplo.test', mensaje='Spam automatizado', web='http://spam.test'))
ok('soporte ignora bot honeypot sin grabar ticket', sp_hp['ok'] and len(sql("select id from tickets")) == 0, sp_hp)
sp = post_form('soporte.php', dict(origen='app', tipo='consulta', asunto='Duda de stock', correo='dos@ejemplo.test', nombre='Prueba', mensaje='Necesito ayuda con la lectora USB por favor.'))
tk_rows = sql("select id, negocio_id, asunto from tickets")
ok('soporte guarda ticket vinculado al negocio y envia correo', sp['ok'] and sp['id'].startswith('S') and len(tk_rows) == 1 and tk_rows[0][1] == 2, (sp, tk_rows))

print('\nBien:', N[0], ' Mal:', N[1])
sys.exit(1 if N[1] else 0)
