// ── RESUMEN del taller: pantalla de inicio (reemplaza el Dashboard viejo) ──
// Arriba "Para hoy": entregas, cotizaciones para dar seguimiento y solicitudes nuevas.
// Abajo el mes: ventas, cobros, ventas por mes y listas de por cerrar, por cobrar y para reactivar.

const R = { ordenes: [], pagos: [], leads: [] }
const SEGUIR_DESDE = 3, SEGUIR_HASTA = 21   // días desde que se envió la cotización

const corto = v => v >= 1000 ? '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : '$' + Math.round(v)

async function cargar() {
  const [ordenes, pagos, leads] = await Promise.all([
    cargarOrdenes(COLS_ORDEN + ',fecha_entrega,plazo:datos->>entrega,contacto:datos->>contacto'),
    traerTodo(() => db.from('pagos').select('monto,created_at')),
    traerTodo(() => db.from('leads').select('id,nombre,empresa,telefono,tipo,created_at').eq('estado', 'nuevo').order('created_at', { ascending: false })).catch(() => [])
  ])
  R.ordenes = ordenes
  R.pagos = pagos
  R.leads = leads
  render()
}

function render() {
  const hoy = new Date()
  const mes = claveMes(hoy)
  const mesPas = claveMes(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1))
  const ventas = R.ordenes.filter(o => o.compra)
  const delMes = k => ventas.filter(o => claveMes(new Date(o.fechaVenta)) === k)
  const suma = (l, f = o => o.total) => l.reduce((s, o) => s + f(o), 0)

  const vMes = delMes(mes), vPas = delMes(mesPas)
  const vendido = suma(vMes), vendidoPas = suma(vPas)
  // Comparación justa: el mes pasado hasta el mismo día
  const diaHoy = hoy.getDate()
  const vendidoPasMismoDia = suma(vPas.filter(o => new Date(o.fechaVenta).getDate() <= diaHoy))
  const cambio = vendidoPasMismoDia ? (vendido - vendidoPasMismoDia) / vendidoPasMismoDia * 100 : null

  const pagosMes = R.pagos.filter(p => claveMes(new Date(p.created_at)) === mes)
  const cobrado = pagosMes.reduce((s, p) => s + num(p.monto), 0)
  const conSaldo = R.ordenes.filter(o => o.saldoCobrable > 0)
  const porCobrar = suma(conSaldo, o => o.saldoCobrable)
  const taller = R.ordenes.filter(o => EN_TALLER.includes(o.estado))
  const listos = taller.filter(o => o.estado === 'listo').length

  // Cierre: cotizaciones enviadas en los últimos 90 días que terminaron en venta
  const enviadas90 = R.ordenes.filter(o => diasDesde(o.creada) <= 90 && !['borrador', 'eliminado'].includes(o.estado))
  const ganadas90 = enviadas90.filter(o => o.compra).length
  const cierre = enviadas90.length ? Math.round(ganadas90 / enviadas90.length * 100) : 0
  const abiertas = R.ordenes.filter(o => o.estado === 'enviada')
  const montoAbierto = suma(abiertas)

  const ceja = hoy.toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long' })

  document.getElementById('app').innerHTML = `
  <div class="cabeza">
    <div>
      <p class="ceja">${esc(ceja.charAt(0).toUpperCase() + ceja.slice(1))}</p>
      <h1 class="titulo">Para <em>hoy</em></h1>
      <div class="sub-cabeza">
        <span>Cierre de cotizaciones (90 días): <strong>${cierre} %</strong>, ${ganadas90} de ${enviadas90.length}</span><span class="sep"></span>
        <span>${dinero(montoAbierto)} cotizados esperando respuesta</span>
      </div>
    </div>
    <div class="cabeza-acciones">
      <a class="btn btn-oro" href="${COTIZADOR_URL}/" target="_blank" rel="noopener">${I.mas} Nueva orden</a>
    </div>
  </div>

  ${paraHoy(hoy)}

  <h2 class="seccion-titulo seccion-mes">Cómo va <em>${esc(nombreMes(hoy, true).toLowerCase())}</em></h2>
  <div class="kpis">
    <div class="kpi kpi-oscuro">
      <span class="kpi-label">${I.tendencia} Vendido este mes</span>
      <span class="kpi-valor num">${dinero(vendido)}</span>
      <span class="kpi-nota">${plural(vMes.length, 'orden', 'órdenes')}${cambio === null ? '' : ` · ${cambio >= 0 ? '+' : ''}${Math.round(cambio)} % vs. ${nombreMes(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1), true).toLowerCase()} a esta fecha`}</span>
    </div>
    <div class="kpi">
      <span class="kpi-label">${I.dolar} Cobrado este mes</span>
      <span class="kpi-valor num">${dinero(cobrado)}</span>
      <span class="kpi-nota">${plural(pagosMes.length, 'pago registrado', 'pagos registrados')}</span>
    </div>
    <a class="kpi" href="ordenes.html?vista=cobros">
      <span class="kpi-label">${I.billetera} Por cobrar</span>
      <span class="kpi-valor num">${dinero(porCobrar)}</span>
      <span class="kpi-nota">${plural(conSaldo.length, 'orden con saldo', 'órdenes con saldo')}</span>
    </a>
    <a class="kpi" href="ordenes.html?vista=produccion">
      <span class="kpi-label">${I.produccion} En el taller</span>
      <span class="kpi-valor num">${taller.length}</span>
      <span class="kpi-nota">${plural(listos, 'lista para entregar', 'listas para entregar')}</span>
    </a>
  </div>

  <div class="rejilla">
    <div class="col-principal">
      <section class="panel">
        <div class="panel-cab"><h3>Ventas por mes</h3><span class="nota-com">Mes pasado completo: ${dinero(vendidoPas)}</span></div>
        ${grafica(ventas, hoy)}
      </section>
      <section>
        <h2 class="seccion-titulo">Mejores clientes <span class="conteo">12 meses</span></h2>
        <div class="tabla-caja">${tablaTop(ventas)}</div>
      </section>
    </div>
    <aside class="lateral">
      ${panelLista('Por cerrar', I.orden,
        abiertas.slice().sort((a, b) => b.total - a.total).slice(0, 6),
        o => `<a href="${linkOrden(o.id)}"><div><strong>${esc(o.cliente)}</strong><span>${esc(o.numero)} · enviada ${hace(o.creada)}</span></div><span class="monto">${dinero(o.total)}</span></a>`,
        'No hay cotizaciones esperando respuesta.', 'ordenes.html', `Ver las ${abiertas.length} en Órdenes`)}
      ${panelLista('Por cobrar', I.billetera,
        conSaldo.filter(o => ['listo', 'entregado'].includes(o.estado)).sort((a, b) => b.saldoCobrable - a.saldoCobrable).slice(0, 6),
        o => `<a href="${linkOrden(o.id)}"><div><strong>${esc(o.cliente)}</strong><span>${esc(o.numero)} · ${o.estado === 'listo' ? 'lista para entregar' : 'entregada ' + hace(o.entregadaAt || o.fechaVenta)}</span></div><span class="monto saldo-pend">${dinero(o.saldoCobrable)}</span></a>`,
        'Nada entregado con saldo pendiente.', 'ordenes.html?vista=cobros', 'Ir a Cobros')}
      ${panelReactivar(ventas)}
    </aside>
  </div>`
}

function paraHoy(hoy) {
  const h0 = new Date(hoy); h0.setHours(0, 0, 0, 0)
  const enDias = f => Math.round((f - h0) / 86400000)
  const cuando = d => d < 0 ? `atrasada ${plural(-d, 'día', 'días')}` : d === 0 ? 'hoy' : 'mañana'

  const entregas = R.ordenes.filter(o => EN_TALLER.includes(o.estado))
    .map(o => ({ o, e: fechaEntrega(o) }))
    .filter(x => x.e && enDias(x.e.fecha) <= 1)
    .sort((a, b) => a.e.fecha - b.e.fecha)
  const seguir = R.ordenes.filter(o => o.estado === 'enviada' && diasDesde(o.creada) >= SEGUIR_DESDE && diasDesde(o.creada) <= SEGUIR_HASTA)
    .sort((a, b) => b.total - a.total)
  const conteo = n => n ? ` <span class="conteo">${n}</span>` : ''

  return `<div class="hoy-rejilla">
    ${panelLista('Entregar' + conteo(entregas.length), I.produccion, entregas.slice(0, 5),
      ({ o, e }) => `<a href="${linkOrden(o.id)}"><div><strong>${esc(o.cliente)}</strong><span>${esc(o.numero)} · ${esc(ETAPA[o.estado])}${e.aprox ? ' · fecha aproximada' : ''}</span></div><span class="cuando${enDias(e.fecha) < 0 ? ' txt-rojo' : ''}">${cuando(enDias(e.fecha))}</span></a>`,
      'Nada que entregar hoy ni mañana.', 'ordenes.html?vista=produccion', entregas.length > 5 ? `Ver las ${entregas.length} en Producción` : 'Ir a Producción')}
    ${panelLista('Dar seguimiento' + conteo(seguir.length), I.whatsapp, seguir.slice(0, 5),
      o => `<a href="${linkOrden(o.id)}"><div><strong>${esc(o.cliente)}</strong><span>${esc(o.numero)}${o.contacto ? ' · ' + esc(o.contacto) : ''} · enviada ${hace(o.creada)}</span></div><span class="monto">${dinero(o.total)}</span></a>`,
      `No hay cotizaciones de las últimas ${SEGUIR_HASTA / 7} semanas esperando respuesta.`, 'ordenes.html', 'Ir a Órdenes')}
    ${panelLista('Solicitudes nuevas' + conteo(R.leads.length), I.orden, R.leads.slice(0, 5),
      l => `<a href="leads.html?q=${encodeURIComponent(l.telefono || l.nombre || '')}"><div><strong>${esc(nombreLead(l))}</strong><span>${[l.empresa, l.tipo].filter(Boolean).map(esc).join(' · ') || 'Formulario de la web'} · ${hace(l.created_at)}</span></div></a>`,
      'Ninguna solicitud sin atender.', 'leads.html', 'Ir a Solicitudes')}
  </div>`
}

function grafica(ventas, hoy) {
  const meses = []
  for (let i = 11; i >= 0; i--) meses.push(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1))
  const tot = new Map(meses.map(d => [claveMes(d), 0]))
  for (const o of ventas) { const k = claveMes(new Date(o.fechaVenta)); if (tot.has(k)) tot.set(k, tot.get(k) + o.total) }
  const max = Math.max(...tot.values(), 1)
  const actual = claveMes(hoy)
  return `<div class="grafica" role="img" aria-label="Ventas de los últimos 12 meses">
    ${meses.map(d => {
      const k = claveMes(d), v = tot.get(k)
      return `<div class="g-col${k === actual ? ' actual' : ''}" title="${nombreMes(d, true)} ${d.getFullYear()}: ${dinero(v)}">
        <div class="g-pista"><span class="g-valor num">${v ? corto(v) : ''}</span><div class="g-barra" style="height:${Math.max(v / max * 100, v ? 2 : 0)}%"></div></div>
        <span class="g-mes">${nombreMes(d)}</span>
      </div>`
    }).join('')}
  </div>`
}

function tablaTop(ventas) {
  const desde = Date.now() - 365 * 86400000
  const por = new Map()
  for (const o of ventas) {
    if (!o.clienteId || new Date(o.fechaVenta) < desde) continue
    const r = por.get(o.clienteId) || { id: o.clienteId, nombre: o.cliente, monto: 0, n: 0, ultima: null }
    r.monto += o.total; r.n++
    if (!r.ultima || o.fechaVenta > r.ultima) r.ultima = o.fechaVenta
    por.set(o.clienteId, r)
  }
  const top = [...por.values()].sort((a, b) => b.monto - a.monto).slice(0, 8)
  if (!top.length) return '<div class="vacio"><strong>Sin ventas en los últimos 12 meses.</strong></div>'
  return `<div class="tabla-scroll"><table class="t t-compacta">
    <thead><tr><th>Cliente</th><th class="der">Órdenes</th><th class="der">Comprado</th><th>Última compra</th></tr></thead>
    <tbody>${top.map(r => `<tr class="fila" onclick="location.href='cliente-perfil.html?id=${encodeURIComponent(r.id)}'">
      <td><a class="cli-nombre" href="cliente-perfil.html?id=${encodeURIComponent(r.id)}" onclick="event.stopPropagation()">${esc(r.nombre)}</a></td>
      <td class="der num">${r.n}</td>
      <td class="der num"><strong>${dinero(r.monto)}</strong></td>
      <td class="num">${hace(r.ultima)}</td>
    </tr>`).join('')}</tbody>
  </table></div>`
}

// Clientes que compraron pero llevan más de 90 días sin hacerlo, por lo que han comprado
function panelReactivar(ventas) {
  const compras = comprasPorCliente(ventas)
  const nombre = new Map()
  for (const o of ventas) if (o.clienteId && !nombre.has(o.clienteId)) nombre.set(o.clienteId, o.cliente)
  const dormidos = [...compras.entries()]
    .filter(([, r]) => r.compras && diasDesde(r.ultima) > DIAS_DORMIDO)
    .sort((a, b) => b[1].comprado - a[1].comprado)
  return panelLista('Para reactivar', I.reloj, dormidos.slice(0, 6),
    ([id, r]) => `<a href="cliente-perfil.html?id=${encodeURIComponent(id)}"><div><strong>${esc(nombre.get(id))}</strong><span>última compra ${hace(r.ultima)}</span></div><span class="monto">${dinero(r.comprado)}</span></a>`,
    'Todos tus clientes compraron en los últimos 90 días.', 'clientes.html?filtro=dormidos', `Ver los ${dormidos.length} en Clientes`)
}

function panelLista(titulo, icono, items, filaHtml, vacio, enlace, txtEnlace) {
  return `<section class="panel">
    <div class="panel-cab"><h3>${icono} ${titulo}</h3></div>
    ${items.length ? `<ul class="lista-acc">${items.map(x => `<li>${filaHtml(x)}</li>`).join('')}</ul>` : `<p class="panel-cuerpo nota-com">${vacio}</p>`}
    ${items.length ? `<div class="panel-pie"><a class="btn-texto" href="${enlace}">${txtEnlace} →</a></div>` : ''}
  </section>`
}

async function iniciar() {
  const session = await requireAuth()
  if (!session) return
  pintarUsuario(session)
  try { await cargar() } catch (err) { errorCarga(err, 'el resumen') }
}

iniciar()
