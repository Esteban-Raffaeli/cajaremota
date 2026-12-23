# -*- coding: utf-8 -*-
"""Arma las páginas de rubros y guías de cajaremota.com, el sitemap y la 404.
Uso: python -I seo/generar.py   (escribe los .html en la carpeta de arriba)
Para agregar una página: sumala a RUBROS o GUIAS y volvé a correrlo."""
import html, json, os, re

AQUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = 'https://cajaremota.com'
FECHA = '2026-12-19'

# ------------------------------------------------------------------ RUBROS
RUBROS = [
 dict(slug='sistema-para-kioscos', corto='Kioscos', emoji='🍬',
  title='Sistema para kioscos: caja, stock y ventas | CajaRemota',
  desc='Sistema para kioscos con lectora de códigos: cobrá rápido, controlá el stock de golosinas, bebidas y cigarrillos, y cerrá la caja. Primer mes gratis.',
  h1='Sistema para <em>kioscos</em>: caja rápida y stock al día',
  lead='En un kiosco se vende mucho, barato y apurado. CajaRemota te deja cobrar escaneando, saber qué falta reponer y ver si la caja dio justa en cada turno.',
  secs=[
   ('Cobrar rápido cuando hay fila', '<p>Pasás el producto por la lectora y entra solo al carrito, sin apretar Enter. Para lo que no tiene código o no lo lee, lo buscás por nombre. El sistema suma, calcula el vuelto y registra si te pagaron en efectivo, débito, crédito, QR o transferencia.</p><p>Las funciones de la caja tienen atajos de teclado que podés cambiar, así cobrás sin tocar el mouse.</p>'),
   ('Que no te falte lo que más se vende', '<p>Cada venta descuenta del stock. Le ponés un mínimo a cada producto y, cuando llega, te avisa que hay que reponer. En el panel ves qué productos salen más y en qué horario vendés más, para comprar con datos y no de memoria.</p>'),
   ('Varios turnos, varios empleados', '<p>Al terminar el turno, el empleado cuenta el efectivo y cierra la caja. Vos ves si dio justa, si sobró o si faltó. El empleado vende y cobra, pero para hacer un descuento, o editar o borrar un producto, hace falta tu contraseña. Los costos y la ganancia los ves solo vos.</p>'),
   ('Cuando cambian los precios', '<p>Subís todos los productos de una categoría por porcentaje y los redondeás, en vez de tocar uno por uno. Antes de aplicar ves cómo queda cada precio.</p>'),
  ],
  faq=[
   ('¿Sirve para un kiosco chico, atendido por su dueño?', 'Sí. Podés usarlo sin empleados: cobrás, cerrás la caja y mirás tus números en la misma cuenta.'),
   ('¿Puedo vender productos sin código de barras?', 'Sí. Les ponés un código corto inventado por vos y los buscás por nombre.'),
   ('¿Hay productos cargados para empezar?', 'Al crear la cuenta podés elegir que cargue productos típicos de kiosco. Después los editás o los borrás.'),
  ]),
 dict(slug='sistema-para-almacenes', corto='Almacenes y despensas', emoji='🛒',
  title='Sistema para almacenes y despensas con fiado | CajaRemota',
  desc='Sistema para almacenes y despensas: caja con lectora, control de stock, fiado por cliente, carga desde Excel y aumento de precios por categoría. Probalo gratis.',
  h1='Sistema para <em>almacenes y despensas</em>, con fiado incluido',
  lead='Cientos de productos, vecinos que pagan a fin de mes y precios que cambian seguido. CajaRemota junta la caja, el stock y el cuaderno del fiado en un solo lugar.',
  secs=[
   ('El cuaderno del fiado, pero ordenado', '<p>Cada cliente tiene su cuenta corriente: ves cuánto debe, qué se llevó y cuándo pagó. Le podés poner un límite. Si una venta lo pasa, el sistema pide la contraseña del dueño.</p>'),
   ('Cargar cientos de productos sin volverte loco', '<p>Si ya tenés tu lista en Excel, la subís y se cargan todos juntos. Si no, los vas creando a medida que los escaneás: código, nombre, categoría y precio. Podés armar tus propias categorías, como almacén, limpieza, lácteos o bebidas.</p>'),
   ('Aumentos por categoría', '<p>¿Llegó la lista nueva del proveedor? Elegís la categoría, ponés el porcentaje y el redondeo, y revisás los precios nuevos antes de aplicarlos.</p>'),
   ('Fiambres y sueltos por peso', '<p>Los productos que vendés por kilo se cobran por peso o por importe. Si alguien te pide "$2.000 de queso", ponés el importe y el sistema calcula los gramos y los descuenta del stock.</p>'),
  ],
  faq=[
   ('¿Cómo llevo el fiado?', 'Creás el cliente, y al cobrar elegís Fiado como medio de pago. La deuda queda anotada en su cuenta. Cuando te paga, cargás el pago y se descuenta.'),
   ('¿Puedo pasar mi lista de Excel?', 'Sí. Hay una plantilla para bajar, con las columnas que hacen falta. También acepta archivos CSV.'),
   ('¿El fiado funciona si se corta internet?', 'Sí. La caja sigue vendiendo y todo se sube solo cuando vuelve la conexión.'),
  ]),
 dict(slug='sistema-para-carnicerias', corto='Carnicerías', emoji='🥩',
  title='Sistema para carnicerías: venta por kilo y stock | CajaRemota',
  desc='Sistema para carnicerías: cobrá por peso o por importe, descontá el stock en kilos, actualizá los precios por corte y controlá la caja desde el celular.',
  h1='Sistema para <em>carnicerías</em>: vendé por kilo sin errores de cuenta',
  lead='Ponés el peso o el importe que pide el cliente y CajaRemota hace la cuenta. El stock de cada corte se descuenta en kilos.',
  secs=[
   ('Por peso o por importe', '<p>Elegís el corte y escribís lo que marca la balanza. Si te piden "$5.000 de picada", escribís el importe y el sistema calcula cuántos kilos corresponden. En la misma venta podés sumar productos por unidad, como carbón, pan o bebidas.</p>'),
   ('Stock en kilos, corte por corte', '<p>Cada corte es un producto con su precio por kilo y su stock. Cuando entra mercadería, actualizás los kilos. Con cada venta baja solo, y te avisa cuando llega al mínimo que le pusiste.</p>'),
   ('Cambiar los precios de un día para el otro', '<p>Si sube la media res, aumentás toda la categoría por porcentaje y con redondeo, sin entrar corte por corte.</p>'),
   ('Cuánto ganás de verdad', '<p>Si cargás lo que te cuesta cada corte, el panel te muestra la ganancia y el margen. Tené en cuenta la merma: el costo por kilo conviene calcularlo sobre lo que realmente vendés, sin el hueso ni la grasa que descartás. En la <a href="/guia-precio-de-venta">guía de precio de venta</a> está la cuenta explicada.</p>'),
  ],
  faq=[
   ('¿Se conecta con mi balanza?', 'Por ahora no. Mirás el peso en tu balanza y lo escribís en la caja. La ventaja es que sirve con cualquier balanza que ya tengas.'),
   ('¿Puedo cobrar por importe en vez de por peso?', 'Sí. Escribís la plata y el sistema calcula los kilos y los descuenta del stock.'),
   ('¿Necesito lectora de códigos?', 'Para los cortes podés buscar por nombre. La lectora conviene si además vendés productos envasados.'),
  ]),
 dict(slug='sistema-para-verdulerias', corto='Verdulerías', emoji='🥬',
  title='Sistema para verdulerías: precios por kilo y caja | CajaRemota',
  desc='Sistema para verdulerías: venta por kilo o por unidad, precios que cambian todos los días, control de caja y ventas en vivo desde el celular. Un mes gratis.',
  h1='Sistema para <em>verdulerías</em>, con precios que cambian todos los días',
  lead='Papa por kilo, lechuga por unidad y precios nuevos cada vez que vas al mercado. CajaRemota te deja actualizar rápido y cobrar sin hacer cuentas a mano.',
  secs=[
   ('Kilo y unidad en la misma venta', '<p>Cada producto se vende por kilo o por unidad, vos elegís. En el mismo ticket entran dos kilos de papa, una planta de lechuga y un maple de huevos, y el total sale solo.</p>'),
   ('Precios al día', '<p>Cambiás el precio de un producto en segundos desde la lista, o subís y bajás toda la categoría por porcentaje. Las ventas anteriores quedan con el precio al que se hicieron, así tus números no se mezclan.</p>'),
   ('Saber qué se mueve y qué se te queda', '<p>En lo fresco, lo que no se vende se tira. El panel te muestra los productos más vendidos y los horarios con más ventas, para que compres lo que de verdad sale.</p>'),
   ('La caja del día', '<p>Al cerrar, contás el efectivo y el sistema te dice si coincide con lo vendido. Si tenés empleados, lo ves desde tu celular sin estar en el local.</p>'),
  ],
  faq=[
   ('¿Puedo cargar el mismo producto por kilo y por cajón?', 'Sí, como dos productos distintos, cada uno con su precio. El stock de cada uno se lleva por separado.'),
   ('¿Tengo que escribir códigos para cada verdura?', 'Solo una vez, al crearla. Para vender la buscás por nombre.'),
   ('¿Funciona sin internet?', 'Sí. Seguís vendiendo, y las ventas se suben cuando vuelve la conexión.'),
  ]),
 dict(slug='sistema-para-pollerias', corto='Pollerías', emoji='🍗',
  title='Sistema para pollerías: caja, kilos y stock | CajaRemota',
  desc='Sistema para pollerías: vendé pollo entero, trozado y elaborados por kilo o por unidad, con stock en kilos, cierre de caja y control desde el celular.',
  h1='Sistema para <em>pollerías</em>: del pollo entero a la milanesa',
  lead='Pollo entero, suprema, pata muslo, milanesas, huevos: cada uno con su precio y su forma de venderse. CajaRemota te ordena la caja y el stock.',
  secs=[
   ('Trozado, elaborados y huevos', '<p>Armás tus categorías y cargás cada producto por kilo o por unidad: la suprema por kilo, el maple de huevos por unidad, las milanesas como prefieras. El empleado elige, escribe el peso y cobra.</p>'),
   ('Ofertas y precios, con control', '<p>Si querés vender una oferta, como tres kilos de pata muslo, la cargás como un producto más con su precio. El empleado no puede hacer descuentos por su cuenta: para bajar un precio en la venta hace falta la contraseña del dueño.</p>'),
   ('Stock que avisa antes de quedarte corto', '<p>Poné un mínimo en kilos para lo que más sale el fin de semana. Cuando baja de ahí, aparece en la lista de lo que hay que reponer.</p>'),
   ('Una o más sucursales', '<p>Si tenés más de un local, cada sucursal lleva su propio stock y sus ventas, y vos ves todo junto desde el celular.</p>'),
  ],
  faq=[
   ('Si trozo un pollo entero, ¿se ajusta solo el stock?', 'No. El pollo entero y las presas son productos distintos, así que al trozar corregís el stock de cada uno a mano.'),
   ('¿Puedo imprimir el ticket?', 'Sí, en tu impresora térmica de tickets. Es opcional: podés vender sin imprimir.'),
   ('¿Cuánto cuesta sumar otra sucursal?', 'Cada sucursal adicional tiene un costo mensual aparte, que está en la página principal, en Planes.'),
  ]),
 dict(slug='sistema-para-mayoristas', corto='Mayoristas', emoji='📦',
  title='Sistema para mayoristas: stock, ventas y cuentas | CajaRemota',
  desc='Sistema para mayoristas y distribuidoras chicas: ventas por bulto y por unidad, cuenta corriente de clientes, varias sucursales e importación desde Excel.',
  h1='Sistema para <em>mayoristas</em>: ventas grandes, stock claro',
  lead='Muchos productos, ventas grandes y clientes que pagan después. CajaRemota lleva el stock, las cuentas corrientes y la caja de tu mayorista o distribuidora chica.',
  secs=[
   ('Bultos y unidades', '<p>Cargás el bulto cerrado como un producto, con su propio código y su precio, y la unidad como otro. Así el mismo artículo tiene precio por bulto y precio suelto, y cada uno lleva su stock.</p>'),
   ('Cuenta corriente de clientes', '<p>Cada comercio que te compra tiene su cuenta: lo que debe, lo que pagó y su límite de crédito. Si una venta supera el límite, hace falta tu contraseña.</p>'),
   ('Listas largas, cargadas de una', '<p>Subís tu lista desde Excel y la actualizás cuando cambian los precios del proveedor. Para aumentos parejos, aplicás un porcentaje por categoría o a todo.</p>'),
   ('Recargos y cuotas', '<p>Configurás recargos por medio de pago y por cantidad de cuotas, y el total se calcula solo al cobrar. Las ventas quedan guardadas y podés reimprimir el ticket cuando haga falta.</p>'),
  ],
  faq=[
   ('¿Hace factura electrónica de ARCA?', 'No. Los tickets son comprobantes internos. Si tenés que facturar, lo seguís haciendo con tu sistema habitual.'),
   ('¿Al vender un bulto se descuentan las unidades sueltas?', 'No. El bulto y la unidad son productos separados. Cuando abrís un bulto, ajustás el stock de los dos.'),
   ('¿Puedo tener depósito y local por separado?', 'Sí, cargándolos como dos sucursales. Cada una tiene su stock.'),
  ]),
]

# ------------------------------------------------------------------ GUÍAS
GUIAS = [
 dict(slug='guia-cierre-de-caja', corto='Cómo hacer el cierre de caja',
  title='Cómo hacer el cierre de caja paso a paso | CajaRemota',
  desc='Cómo cerrar la caja de un kiosco o comercio: la cuenta del efectivo esperado, un ejemplo con números, qué hacer si falta plata y los errores más comunes.',
  h1='Cómo hacer el cierre de caja, paso a paso',
  lead='Cerrar la caja es comparar la plata que hay con la que tendría que haber. Con un método fijo lleva pocos minutos y te muestra los problemas el mismo día.',
  secs=[
   ('La cuenta que tenés que hacer', '<p class="formula">Efectivo esperado = fondo inicial + ventas en efectivo + otros ingresos − retiros y gastos</p><p>Después contás los billetes. La diferencia entre lo contado y lo esperado te dice si la caja dio justa, sobró o faltó.</p>'),
   ('Paso a paso', '<ol><li><b>Anotá el fondo inicial</b> al abrir: es la plata para dar vuelto, no es venta.</li><li><b>Registrá cada retiro en el momento.</b> Si pagaste a un proveedor con plata de la caja, anotá el monto y el motivo.</li><li><b>Separá las ventas por medio de pago.</b> El débito, el QR y las transferencias no están en el cajón.</li><li><b>Contá el efectivo</b> por tipo de billete, sin mirar antes cuánto tendría que dar.</li><li><b>Compará y anotá la diferencia</b>, aunque sea chica.</li><li><b>Dejá el fondo para mañana</b> y guardá el resto.</li></ol>'),
   ('Ejemplo con números', '<table><tr><td>Fondo inicial</td><td>$20.000</td></tr><tr><td>Ventas en efectivo</td><td>$145.000</td></tr><tr><td>Pago a un proveedor</td><td>−$35.000</td></tr><tr><th>Efectivo esperado</th><th>$130.000</th></tr><tr><td>Efectivo contado</td><td>$128.500</td></tr><tr><th>Diferencia</th><th>faltan $1.500</th></tr></table>'),
   ('Si la caja no da', '<p>Primero buscá lo más común: un vuelto mal dado, un retiro sin anotar o una venta con QR cargada como efectivo. Una diferencia chica y aislada es normal. Si se repite, mirá en qué turno pasa: por eso conviene cerrar la caja en cada cambio de turno y no una sola vez al día.</p>'),
   ('Cómo lo resuelve CajaRemota', '<p>El sistema ya sabe cuánto se vendió en efectivo. El empleado cuenta los billetes, carga el total y la diferencia queda guardada con fecha y responsable. El dueño la ve desde el celular.</p>'),
  ],
  faq=[
   ('¿Cada cuánto hay que cerrar la caja?', 'Como mínimo una vez por día. Si hay más de un turno, en cada cambio, para saber de quién es cada diferencia.'),
   ('¿Arqueo y cierre de caja son lo mismo?', 'El arqueo es contar el efectivo y compararlo con lo esperado, y lo podés hacer en cualquier momento. El cierre incluye el arqueo y además termina el turno o el día.'),
  ]),
 dict(slug='guia-precio-de-venta', corto='Cómo calcular el precio de venta',
  title='Cómo calcular el precio de venta y el margen | CajaRemota',
  desc='Calculadora y explicación simple para poner precios: la diferencia entre recargo y margen de ganancia, las fórmulas y ejemplos para kioscos y almacenes.',
  h1='Cómo calcular el precio de venta y tu margen de ganancia',
  lead='Recargar un 40% no es ganar un 40%. Es la confusión más común al poner precios, y se arregla con dos cuentas.',
  secs=[
   ('Calculadora de precio', '''<form class="calc" id="calc"><label>Lo que te cuesta<input id="c1" inputmode="decimal" type="number" min="0" step="any" value="1000"></label><label>Recargo (%)<input id="c2" inputmode="decimal" type="number" min="0" step="any" value="40"></label><label>Redondear a<select id="c3"><option value="1">Sin redondeo</option><option value="10" selected>$10</option><option value="50">$50</option><option value="100">$100</option></select></label><output id="co" aria-live="polite">Precio de venta: <b>$1.400</b> · Ganás $400 · Margen 28,6%</output></form>'''),
   ('Recargo y margen no son lo mismo', '<p>El <b>recargo</b> se calcula sobre lo que te costó. El <b>margen</b> se calcula sobre lo que cobraste.</p><p class="formula">Precio = costo × (1 + recargo ÷ 100)</p><p class="formula">Margen = (precio − costo) ÷ precio × 100</p><p>Si algo te cuesta $1.000 y lo vendés a $1.400, recargaste un 40%, pero de cada $100 que entran te quedan $28,60.</p>'),
   ('Tabla rápida', '<table><tr><th>Recargo</th><th>Margen</th><th>Si cuesta $1.000</th></tr><tr><td>20%</td><td>16,7%</td><td>$1.200</td></tr><tr><td>30%</td><td>23,1%</td><td>$1.300</td></tr><tr><td>40%</td><td>28,6%</td><td>$1.400</td></tr><tr><td>50%</td><td>33,3%</td><td>$1.500</td></tr><tr><td>100%</td><td>50%</td><td>$2.000</td></tr></table>'),
   ('Si querés un margen determinado', '<p class="formula">Precio = costo ÷ (1 − margen ÷ 100)</p><p>Para que te quede un 30% de lo que cobrás, con un costo de $1.000: 1.000 ÷ 0,70 = $1.429.</p>'),
   ('Lo que se suele olvidar', '<ul><li><b>Las comisiones</b> de débito, crédito y QR, que salen de tu ganancia.</li><li><b>La merma</b>: lo que se vence, se rompe o se tira. Si comprás 10 kilos y vendés 8, tu costo por kilo es el total dividido 8.</li><li><b>Los gastos fijos</b>: alquiler, luz y sueldos se pagan con el margen de todo lo que vendés.</li><li><b>El costo de reposición</b>: cuando los precios suben, calculá con lo que te va a costar volver a comprarlo.</li></ul>'),
   ('Cómo lo resuelve CajaRemota', '<p>Cargás el costo de cada producto y el panel te muestra la ganancia y el margen de tus ventas. Los empleados no ven esos datos. Y cuando hay que actualizar, subís los precios de toda una categoría por porcentaje.</p>'),
  ],
  faq=[
   ('¿Qué margen tiene que tener un kiosco?', 'No hay un número único: depende del producto, del barrio y de tus gastos fijos. Las golosinas suelen dejar más que los cigarrillos, por eso conviene mirarlo por producto y no como un promedio.'),
   ('¿Puedo tener un margen mayor al 100%?', 'No. El margen se calcula sobre el precio, así que siempre es menor al 100%. El recargo sí puede pasar el 100%.'),
  ]),
 dict(slug='guia-control-de-stock', corto='Cómo llevar el control de stock',
  title='Control de stock para un negocio chico: guía práctica | CajaRemota',
  desc='Cómo llevar el control de stock de un kiosco, almacén o comercio chico: por dónde empezar, cómo definir el stock mínimo y cómo detectar faltantes.',
  h1='Control de stock en un negocio chico: por dónde empezar',
  lead='No hace falta contar todo el local en un día. Empezá por lo que más se vende, anotá cada entrada y salida, y contá de a poco.',
  secs=[
   ('Empezá por los productos que más mueven', '<p>En casi todos los comercios, una parte chica de los productos hace la mayoría de las ventas. Cargá primero esos, con su cantidad real. El resto lo sumás a medida que lo vendés o lo reponés.</p>'),
   ('Los tres datos de cada producto', '<ul><li><b>Código</b>: el de barras, o uno corto inventado por vos si no tiene.</li><li><b>Stock actual</b>: lo que hay contando la góndola y el depósito.</li><li><b>Stock mínimo</b>: la cantidad en la que tenés que volver a comprar.</li></ul>'),
   ('Cómo definir el stock mínimo', '<p class="formula">Stock mínimo = venta por día × días que tarda el proveedor + un margen de seguridad</p><p>Si vendés 12 gaseosas por día y el proveedor viene cada 3 días, necesitás 36. Sumale el consumo de un día más, por si se atrasa: 48. Cuando quedan 48, hay que pedir.</p>'),
   ('Contá de a poco, todas las semanas', '<p>En vez de un inventario general, contá una categoría por semana: cigarrillos el lunes, bebidas el lunes siguiente. Compará con lo que dice el sistema y corregí. Empezá por lo más caro y lo más fácil de llevarse.</p>'),
   ('Por qué no coincide', '<ul><li>Mercadería que entró y no se cargó.</li><li>Ventas cobradas sin registrar.</li><li>Productos vencidos o rotos que nadie descontó.</li><li>Consumo propio sin anotar.</li><li>Robos, de afuera o de adentro.</li></ul><p>Si siempre falta en la misma categoría, ya sabés dónde mirar.</p>'),
   ('Cómo lo resuelve CajaRemota', '<p>Cada venta descuenta sola. Cuando un producto llega a su mínimo, te avisa y lo suma a la lista de lo que hay que reponer. El dueño la ve también desde el celular. Si ya tenés tu lista en Excel, la importás.</p>'),
  ],
  faq=[
   ('¿Se puede llevar el stock en Excel?', 'Sí, y para empezar sirve. El problema es que hay que descontar cada venta a mano. Cuando se te empieza a atrasar, conviene que lo descuente la caja.'),
   ('¿Cada cuánto hay que hacer inventario?', 'Si contás una categoría por semana, en uno o dos meses recorriste todo el local sin cerrar.'),
  ]),
]

LOGO = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>'
PRECIO_JS = "<script>fetch('/api/precio.php').then(r=>r.json()).then(j=>{if(!j.ok)return;const f=n=>'$'+Number(n).toLocaleString('es-AR');if(j.precio>0)document.getElementById('pmes').textContent=f(j.precio);if(j.suc>0)document.getElementById('psuc').textContent=f(j.suc)}).catch(()=>{})</script>"
CALC_JS = "<script>(()=>{const g=i=>document.getElementById(i),f=n=>'$'+n.toLocaleString('es-AR',{maximumFractionDigits:2}),h=()=>{const c=+g('c1').value,r=+g('c2').value,k=+g('c3').value;if(!(c>0)||!(r>=0)){g('co').textContent='Poné cuánto te cuesta y el recargo.';return}let p=c*(1+r/100);p=k>1?Math.ceil(+(p/k).toFixed(6))*k:Math.round(p*100)/100;g('co').innerHTML='Precio de venta: <b>'+f(p)+'</b> · Ganás '+f(p-c)+' · Margen '+((p-c)/p*100).toLocaleString('es-AR',{maximumFractionDigits:1})+'%'};g('calc').addEventListener('input',h);g('calc').addEventListener('submit',e=>e.preventDefault());h()})()</script>"

def plano(s): return html.unescape(re.sub(r'<[^>]+>', '', s))
def ld(o): return '<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False).replace('</', '<\\/') + '</script>'

def cabeza(p, noindex=False):
    e = lambda s: html.escape(s, quote=True)
    url = f"{WEB}/{p['slug']}"
    return f'''<!DOCTYPE html>
<html lang="es-AR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(p['title'])}</title>
<meta name="description" content="{e(p['desc'])}">
''' + ('<meta name="robots" content="noindex">\n' if noindex else f'''<link rel="canonical" href="{url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="{'article' if p in GUIAS else 'website'}">
<meta property="og:site_name" content="CajaRemota">
<meta property="og:locale" content="es_AR">
<meta property="og:title" content="{e(p['title'].split(' | ')[0])}">
<meta property="og:description" content="{e(p['desc'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{WEB}/og-cajaremota.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
''') + '''<meta name="theme-color" content="#e63b2e">
<link rel="icon" href="/icono.svg" type="image/svg+xml">
<link rel="icon" href="/icono-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/pagina.css">
'''

NAV = f'''<nav class="top"><div class="w"><a class="logo" href="/"><i>{LOGO}</i>CajaRemota</a><span><a href="/#funciones">Funciones</a><a href="/#planes">Planes</a><a class="btn" href="/#registro">Probar gratis</a></span></div></nav>'''
PIE = '<footer><div class="w cols"><div><b>Por rubro</b>' + ''.join(f'<a href="/{r["slug"]}">{r["corto"]}</a>' for r in RUBROS) + '</div><div><b>Guías</b>' + ''.join(f'<a href="/{g["slug"]}">{g["corto"]}</a>' for g in GUIAS) + '</div><div><b>CajaRemota</b><a href="/">Inicio</a><a href="/#planes">Planes</a><a href="/#preguntas">Preguntas frecuentes</a><a href="/#ayuda">Soporte</a><a href="/terminos.html">Términos y condiciones</a><a href="/privacidad.html">Privacidad</a></div></div><p class="w">© 2026 CajaRemota · Sistema de caja y stock para tu local</p></footer>'

def pagina(p):
    guia = p in GUIAS
    url = f"{WEB}/{p['slug']}"
    otras = [x for x in (GUIAS if guia else RUBROS) if x is not p]
    grafo = [{'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Inicio', 'item': WEB + '/'},
        {'@type': 'ListItem', 'position': 2, 'name': p['corto'], 'item': url}]},
      {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in p['faq']]}]
    org = {'@type': 'Organization', '@id': WEB + '/#org', 'name': 'CajaRemota', 'url': WEB + '/', 'logo': WEB + '/icono-512.png'}
    if guia:
        grafo.append({'@type': 'Article', 'headline': plano(p['h1']), 'description': p['desc'], 'inLanguage': 'es-AR', 'datePublished': FECHA, 'dateModified': FECHA, 'mainEntityOfPage': url, 'image': WEB + '/og-cajaremota.png', 'author': org, 'publisher': org})
    else:
        grafo.append({'@type': 'WebPage', '@id': url, 'url': url, 'name': p['title'], 'description': p['desc'], 'inLanguage': 'es-AR', 'about': {'@id': WEB + '/#app'}, 'publisher': org})
    secs = ''.join(f'<section><h2>{t}</h2>{c}</section>' for t, c in p['secs'])
    faq = ''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in p['faq'])
    precio = '' if guia else '<section class="precio"><h2>Cuánto cuesta</h2><p>El primer mes es gratis y no te pedimos tarjeta. Después son <b id="pmes">$11.000</b> por mes, con Mercado Pago y sin permanencia. Cada sucursal extra suma <b id="psuc">$7.000</b> por mes.</p><p>Necesitás una computadora. La lectora de códigos y la impresora de tickets no están incluidas, y la impresora es opcional.</p></section>'
    links = '<section><h2>' + ('Otras guías' if guia else 'También para otros rubros') + '</h2><p class="links">' + ''.join(f'<a href="/{x["slug"]}">{x["corto"]}</a>' for x in otras) + '</p>' + ('<p>Mirá también el sistema para <a href="/sistema-para-kioscos">kioscos</a> y para <a href="/sistema-para-almacenes">almacenes y despensas</a>.</p>' if guia else '<p>Guías que te pueden servir: ' + ', '.join(f'<a href="/{g["slug"]}">{g["corto"][0].lower()+g["corto"][1:]}</a>' for g in GUIAS) + '.</p>') + '</section>'
    return cabeza(p) + ld({'@context': 'https://schema.org', '@graph': grafo}) + f'''
</head>
<body>
{NAV}
<main class="w">
<p class="miga"><a href="/">Inicio</a> › {p['corto']}</p>
<header><h1>{p['h1']}</h1><p class="lead">{p['lead']}</p><p><a class="btn big" href="/#registro">Probar 1 mes gratis</a> <small>Sin tarjeta y sin permanencia.</small></p></header>
{secs}
{precio}
<section><h2>Preguntas frecuentes</h2>{faq}</section>
{links}
<aside><h2>Probalo en tu local</h2><p>Creás la cuenta, cargás tus productos y empezás a vender. El primer mes es gratis.</p><a class="btn big" href="/#registro">Crear mi cuenta</a></aside>
</main>
{PIE}
{CALC_JS if 'id="calc"' in secs else ''}{'' if guia else PRECIO_JS}
</body>
</html>
'''

CSS = ''':root{--bk:#2a1a12;--wh:#fff8ee;--g1:#f7ead6;--g2:#eedfca;--g4:#6f5c4d;--g5:#4a3428;--ac:#d9331f;--card:#fffdf9}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Segoe UI",Roboto,system-ui,sans-serif;background:var(--wh);color:var(--bk);line-height:1.6;font-size:17px;-webkit-font-smoothing:antialiased}
.w{max-width:820px;margin:0 auto;padding:0 22px}
a{color:var(--ac)}
.top{border-bottom:1px solid var(--g2);background:var(--wh);position:sticky;top:0;z-index:5}
.top .w,footer .w{max-width:1100px}
.top .w{display:flex;justify-content:space-between;align-items:center;height:66px;gap:16px}
.top a{text-decoration:none;color:var(--bk);font-size:15px}
.top span{display:flex;align-items:center;gap:22px}
.top .logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px}
.logo i{width:32px;height:32px;border-radius:9px;background:#e63b2e;display:grid;place-items:center}
.logo svg{width:18px;height:18px}
.btn,.top .btn{display:inline-flex;align-items:center;background:var(--ac);color:#fff;font-weight:600;border-radius:999px;padding:9px 18px;text-decoration:none;white-space:nowrap}
.btn:hover{background:#b92a18}
.btn.big{padding:13px 26px;font-size:17px;margin-right:10px}
a:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #cdb79c;outline-offset:2px}
.miga{font-size:14px;color:var(--g4);padding-top:28px}
header{padding:18px 0 12px}
h1{font-size:clamp(32px,5.4vw,50px);line-height:1.08;letter-spacing:-1.4px;text-wrap:balance}
h1 em{font-style:normal;color:var(--ac)}
.lead{font-size:20px;color:var(--g4);margin:18px 0 24px}
small{color:var(--g4);font-size:14px}
main section{padding:26px 0 8px}
h2{font-size:clamp(23px,3vw,29px);letter-spacing:-.6px;line-height:1.2;margin-bottom:10px;text-wrap:balance}
main p,main ul,main ol{margin-bottom:12px;color:var(--g5)}
main .lead{color:var(--g4)}
main ul,main ol{padding-left:22px;display:grid;gap:7px}
.formula{background:var(--g1);border-radius:12px;padding:14px 18px;font-weight:600;color:var(--bk)!important}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--g2);margin-bottom:12px;font-variant-numeric:tabular-nums}
td,th{padding:10px 14px;border-bottom:1px solid var(--g2);text-align:left}
td:not(:first-child),th:not(:first-child){text-align:right}
.precio{background:var(--card);border:1.5px solid var(--g2);border-radius:18px;padding:24px 26px 14px!important;margin-top:24px}
details{background:var(--card);border:1.5px solid var(--g2);border-radius:14px;padding:0 18px;margin-bottom:10px}
summary{cursor:pointer;font-weight:700;padding:14px 0}
.links{display:flex;flex-wrap:wrap;gap:10px}
.links a{border:1.5px solid var(--g2);border-radius:999px;padding:7px 16px;text-decoration:none;color:var(--bk);background:var(--card);font-weight:600;font-size:15px}
.links a:hover{border-color:var(--ac)}
aside{background:var(--bk);color:var(--wh);border-radius:22px;padding:34px 30px;margin:34px 0 56px}
aside p{color:#e3d2bb!important}
.calc{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;background:var(--card);border:1.5px solid var(--g2);border-radius:18px;padding:20px;margin-bottom:12px}
.calc label{font-size:14px;font-weight:600}
.calc input,.calc select{display:block;width:100%;height:46px;margin-top:6px;border:1.5px solid var(--g2);border-radius:12px;padding:0 12px;font:inherit;font-size:17px;background:#fff;color:var(--bk)}
.calc output{grid-column:1/-1;font-size:17px}
.calc output b{font-size:24px;color:var(--ac)}
footer{border-top:1px solid var(--g2);padding:36px 0 30px;font-size:14px;color:var(--g4)}
.cols{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-bottom:24px!important}
.cols div{display:grid;gap:7px;align-content:start}
.cols b{color:var(--bk)}
footer a{color:var(--g4);text-decoration:none}
footer a:hover{color:var(--ac);text-decoration:underline}
@media(max-width:640px){.top span a:not(.btn){display:none}.calc,.cols{grid-template-columns:1fr}.btn.big{margin-bottom:8px}}
'''

def escribir(nombre, s):
    with open(os.path.join(AQUI, nombre), 'w', encoding='utf-8', newline='\n') as f: f.write(s)

if __name__ == '__main__':
    for p in RUBROS + GUIAS:
        assert len(p['title']) <= 70 and 110 <= len(p['desc']) <= 165, (p['slug'], len(p['title']), len(p['desc']))
        escribir(p['slug'] + '.html', pagina(p))
    escribir('pagina.css', CSS)
    nf = dict(slug='404', title='Página no encontrada | CajaRemota', desc='Esta página no existe.')
    escribir('404.html', cabeza(nf, True) + f'</head>\n<body>\n{NAV}\n<main class="w"><header><h1>Esta página no existe</h1><p class="lead">Puede que el enlace esté mal escrito o que la hayamos movido.</p><p><a class="btn big" href="/">Ir al inicio</a> <a href="/app.html">Entrar a mi caja</a></p></header></main>\n{PIE}\n</body>\n</html>\n')
    urls = [''] + [p['slug'] for p in RUBROS + GUIAS] + ['terminos.html', 'privacidad.html']
    escribir('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{WEB}/{u}</loc><lastmod>{FECHA}</lastmod></url>\n' for u in urls) + '</urlset>\n')
    escribir('robots.txt', f'User-agent: *\nDisallow: /api/\nAllow: /api/precio.php\n\nSitemap: {WEB}/sitemap.xml\n')
    print('listo:', len(RUBROS + GUIAS), 'páginas')
