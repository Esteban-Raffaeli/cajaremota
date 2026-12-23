# Se corrió una sola vez (19/12/2026) para pasar el SEO a index.html, terminos.html y privacidad.html.
import re,json,html
W='https://cajaremota.com'
s=open('index.html',encoding='utf-8',newline='').read()
def r(a,b,n=1):
    global s
    assert s.count(a)==n,(s.count(a),a[:90]);s=s.replace(a,b)
D='Sistema de caja y stock para kioscos, almacenes y comercios de Argentina: cobrá con lectora, controlá el stock y mirá las ventas en el celular. 1 mes gratis.'
r('<html lang="es">','<html lang="es-AR">')
r('<title>CajaRemota · El sistema para tu local</title>','<title>Sistema de caja y stock para kioscos y almacenes | CajaRemota</title>')
s=re.sub(r'(<meta name="description" content=")[^"]*','\\g<1>'+D,s,count=1)
r('<meta property="og:type" content="website">','<link rel="canonical" href="'+W+'/">\n<meta name="robots" content="index, follow, max-image-preview:large">\n<meta property="og:type" content="website">')
# h1
r('<h1>Tu local, <em>bajo control</em> desde el primer día.</h1>','<h1>Sistema de caja y stock para tener tu local <em>bajo control</em></h1>')
r('Para kioscos, despensas, mayoristas y pollerías</div>','Para kioscos, almacenes, carnicerías y más</div>')
# un solo h1 en la página: los del registro pasan a h2
i=s.index('<div id="registro">');a,b=s[:i],s[i:];b=re.sub(r'<(/?)h1>',r'<\1h2>',b);s=a+b
r('form h1{font-size:34px;letter-spacing:-1px}','form h2{font-size:34px;letter-spacing:-1px;line-height:1.04}')
r('<h4>Carrito (3)</h4>','<b class="mt">Carrito (3)</b>');r('.mock-cart h4{font-size:12px;margin-bottom:8px}','.mock-cart .mt{display:block;font-size:12px;margin-bottom:8px}')
# rubros con enlace
for n,u in [('Kioscos','kioscos'),('Despensas y almacenes','almacenes'),('Mayoristas','mayoristas'),('Pollerías','pollerias'),('Carnicerías','carnicerias'),('Verdulerías','verdulerias')]:
    s,k=re.subn(r'<div class="rb">(<span>[^<]*</span>)<b>'+n+r'</b><small>([^<]*)</small></div>',r'<a class="rb" href="/sistema-para-'+u+r'">\1<b>'+n+r'</b><small>\2</small></a>',s);assert k==1,n
r('<small>Ventas grandes y por bulto</small>','<small>Bultos y cuentas corrientes</small>');r('<small>Venta por kilo con balanza</small>','<small>Venta por kilo y por unidad</small>')
r('.rb span{font-size:28px}','a.rb{transition:border-color .2s,transform .2s}a.rb:hover{border-color:var(--ac);transform:translateY(-3px)}\n.rb span{font-size:28px}')
r('<h2>Se adapta a lo que vendés.</h2>','<h2>Un sistema para cada tipo de comercio.</h2>')
# funciones que faltaban contar
def card(ic,t,p):return f'''        <div class="card">
          <div class="ic"><svg viewBox="0 0 24 24">{ic}</svg></div>
          <h3>{t}</h3>
          <p>{p}</p>
        </div>
'''
nuevas=card('<path d="M4 4h13a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM8 9h8M8 13h5"/>','Fiado y cuenta corriente','Anotás lo que debe cada cliente, le ponés un límite y registrás los pagos. Chau cuaderno.')
nuevas+=card('<path d="M14 3H6v18h12V7zM14 3v4h4M9 12l6 6M15 12l-6 6"/>','Productos desde Excel','Subís tu lista de productos y precios y queda cargada de una vez, sin escribir uno por uno.')
nuevas+=card('<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>','Aumento de precios en masa','Subís o bajás una categoría entera por porcentaje, con redondeo, y revisás todo antes de aplicarlo.')
nuevas+=card('<path d="M2 8.5a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16.3a5 5 0 0 1 6 0M12 20h.01"/>','Funciona sin internet','Si se corta la conexión, seguís vendiendo. Las ventas se suben solas cuando vuelve.')
nuevas+=card('<path d="M3 21V9l6-4 6 4v12M15 21V12h6v9M2 21h20M7 12h4M7 16h4"/>','Varias sucursales','Cada local con su stock y sus ventas, y todo junto en tu celular.')
nuevas+=card('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4"/>','Copia de seguridad diaria','Tus productos y ventas se guardan en la nube, con una copia automática por día.')
k=s.index('        <div class="card">',s.index('Venta por kilo</h3>')-900) if False else None
m=re.search(r'(<h3>Venta por kilo</h3>\s*<p>.*?</p>\s*</div>\n)',s,re.S);s=s[:m.end()]+nuevas+s[m.end():]
# guías
r('  <section id="soporte">','''  <section id="guias" style="padding:0 0 80px">
    <div class="wrap">
      <p class="eyebrow">Guías para tu negocio</p>
      <h2>Cuentas claras, sin vueltas.</h2>
      <div class="grid" style="margin-top:32px">
        <a class="card" href="/guia-cierre-de-caja"><h3>Cómo hacer el cierre de caja</h3><p>La cuenta del efectivo esperado, con un ejemplo y qué hacer si falta plata.</p></a>
        <a class="card" href="/guia-precio-de-venta"><h3>Cómo calcular el precio de venta</h3><p>Recargo y margen no son lo mismo. Con calculadora para usar en el momento.</p></a>
        <a class="card" href="/guia-control-de-stock"><h3>Cómo llevar el control de stock</h3><p>Por dónde empezar y cómo definir el stock mínimo de cada producto.</p></a>
      </div>
    </div>
  </section>

  <section id="soporte">''')
# preguntas nuevas
r('<details class="faq-i"><summary>¿Hace factura electrónica de ARCA?','<details class="faq-i"><summary>¿Puedo llevar el fiado de mis clientes?</summary><p>Sí. Cada cliente tiene su cuenta corriente con lo que debe y lo que pagó, y le podés poner un límite.</p></details><details class="faq-i"><summary>¿Puedo cargar mis productos desde un Excel?</summary><p>Sí. Bajás la plantilla, la completás y la subís. También acepta archivos CSV.</p></details><details class="faq-i"><summary>¿Hace factura electrónica de ARCA?')
# pie con enlaces
r('  <footer>\n    <div class="wrap">\n','''  <footer>
    <div class="wrap fl"><b>Sistema para:</b> <a href="/sistema-para-kioscos">Kioscos</a> <a href="/sistema-para-almacenes">Almacenes y despensas</a> <a href="/sistema-para-carnicerias">Carnicerías</a> <a href="/sistema-para-verdulerias">Verdulerías</a> <a href="/sistema-para-pollerias">Pollerías</a> <a href="/sistema-para-mayoristas">Mayoristas</a></div>
    <div class="wrap">
''')
r('footer .legal a{','footer .wrap.fl{justify-content:flex-start;gap:8px 18px;margin-bottom:20px}footer .fl a:hover{color:var(--ac);text-decoration:underline}\nfooter .legal a{')
r('<link rel="icon" href="icono.svg" type="image/svg+xml">','<link rel="icon" href="icono.svg" type="image/svg+xml">\n<link rel="icon" href="icono-192.png" sizes="192x192" type="image/png">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">')
# datos para Google
t=lambda x:html.unescape(re.sub(r'<[^>]+>','',x)).strip()
faq=[(t(q),t(a)) for q,a in re.findall(r'<details class="faq-i"><summary>(.*?)</summary><p>(.*?)</p></details>',s,re.S)];assert len(faq)==12,len(faq)
G={'@context':'https://schema.org','@graph':[
 {'@type':'Organization','@id':W+'/#org','name':'CajaRemota','url':W+'/','logo':W+'/icono-512.png','areaServed':'AR'},
 {'@type':'WebSite','@id':W+'/#web','name':'CajaRemota','alternateName':'Caja Remota','url':W+'/','inLanguage':'es-AR','publisher':{'@id':W+'/#org'}},
 {'@type':'SoftwareApplication','@id':W+'/#app','name':'CajaRemota','url':W+'/','description':D,'applicationCategory':'BusinessApplication','operatingSystem':'Windows, macOS, Linux, Android, iOS','inLanguage':'es-AR','image':W+'/og-cajaremota.png','publisher':{'@id':W+'/#org'},
  'featureList':['Caja con lectora de códigos de barras','Control de stock con avisos','Cierre de caja por turno','Fiado y cuenta corriente','Venta por kilo','Varias sucursales','Importar productos desde Excel','Funciona sin internet'],
  'offers':{'@type':'Offer','price':'11000','priceCurrency':'ARS','url':W+'/#planes','description':'Abono mensual. Primer mes gratis.','priceSpecification':{'@type':'UnitPriceSpecification','price':'11000','priceCurrency':'ARS','unitText':'mes'}}},
 {'@type':'FAQPage','mainEntity':[{'@type':'Question','name':q,'acceptedAnswer':{'@type':'Answer','text':a}} for q,a in faq]}]}
r('</head>','<script type="application/ld+json">'+json.dumps(G,ensure_ascii=False).replace('</','<\\/')+'</script>\n</head>')
assert len(re.findall(r'<h1',s))==1
open('index.html','w',encoding='utf-8',newline='').write(s)
for f in('terminos.html','privacidad.html'):
    x=open(f,encoding='utf-8',newline='').read();assert 'canonical' not in x
    x=x.replace('<html lang="es">','<html lang="es-AR">',1).replace('<link rel="icon"',f'<link rel="canonical" href="{W}/{f}">\n<link rel="icon"',1)
    open(f,'w',encoding='utf-8',newline='').write(x)
print('ok')
