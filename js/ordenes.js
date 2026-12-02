// ── ÓRDENES · una orden, un número ──
// Si la migración ya corrió (existe v_ordenes) trabaja en modo "nuevo": lee y escribe.
// Si no, arma las órdenes con cotizaciones + pedidos + pagos en modo "vista previa"
// (solo lectura), con las mismas reglas que aplica migration_ordenes.sql.

const ETAPAS = ['borrador', 'enviada', 'aprobada', 'en_produccion', 'listo', 'entregado']
const ETAPA = {
  borrador: 'Borrador', enviada: 'Enviada', aprobada: 'Aprobada', en_produccion: 'En producción',
  listo: 'Listo', entregado: 'Entregado', rechazada: 'Rechazada', eliminado: 'Papelera'
}
const SIGUIENTE = { borrador: 'enviada', enviada: 'aprobada', aprobada: 'en_produccion', en_produccion: 'listo', listo: 'entregado' }
const TXT_AVANZAR = {
  borrador: 'Marcar enviada', enviada: 'Marcar aprobada', aprobada: 'Pasar a producción',
  en_produccion: 'Marcar listo', listo: 'Marcar entregado'
}
const EN_TALLER = ['aprobada', 'en_produccion', 'listo']
const COBRABLE  = ['aprobada', 'en_produccion', 'listo', 'entregado']
const MAPA_PEDIDO = {
  pendiente: 'aprobada', en_produccion: 'en_produccion', listo: 'listo',
  entregado: 'entregado', pagado: 'entregado', no_cobrable: 'entregado'
}
const TIPO_PAGO = { anticipo: 'Anticipo', abono: 'Abono', pago_final: 'Pago final', previo: 'Cobrado antes del nuevo CRM' }
const METODO = { transferencia: 'Transferencia', efectivo: 'Efectivo', cheque: 'Cheque', tarjeta: 'Tarjeta' }
const POR_PAGINA = 20
const COTIZADOR_URL = 'https://cotizador-both-company-production.up.railway.app'
// Paso 4: prendas editables dentro de la orden (las de gobierno tienen otro formato y se editan en el cotizador)
const EDITABLE_PRENDAS = ['borrador', 'enviada', 'aprobada', 'en_produccion', 'listo']
// Campos que /actualizar del cotizador reescribe; el resto de "datos" (origenWeb, etc.) se repone después
const CAMPOS_COTIZADOR = ['cliente', 'contacto', 'items', 'subtotal', 'iva', 'formaPago', 'formaPagoKey', 'entrega', 'validez', 'conIva', 'conBanco', 'conFirma', 'pdfDesactualizado']
// Comisión de Carlos: clientes que llegan por la página web desde el 15-sep-2026 (tabla mis_ventas)
const COMISION_PCT = 8.75
const INICIO_COMISION = '2026-09-15'
const ESTADO_COMISION = { cotizada: 'Cotizada', vendida: 'Vendida', cobrada: 'Cobrada', caida: 'Caída' }

const S = {
  modo: 'cargando', ordenes: [], porId: new Map(), eventos: new Map(), misVentasOk: false,
  filtro: 'todas', conSaldo: false, soloWeb: false, q: '', pagina: 1, tab: 'prendas', pagoAbierto: false,
  editPrendas: null
}

// ── Iconos (trazo, heredan color) ──
const svg = (d, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const I = {
  orden: svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 12h6M10 16h4"/>'),
  produccion: svg('<path d="M3 21V10l5 3v-3l5 3V6l8 4v11z"/><path d="M7 17h2M12 17h2M17 17h1"/>'),
  cobros: svg('<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M16 15h2"/><path d="M6 6V4h11v2"/>'),
  clientes: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20c-.5-2.6-1.9-4.3-3.8-5"/>'),
  caja: svg('<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'),
  buscar: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 2),
  mas: svg('<path d="M12 5v14M5 12h14"/>', 2.2),
  flecha: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 2),
  deshacer: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>', 2),
  izq: svg('<path d="M15 6l-6 6 6 6"/>', 2),
  der: svg('<path d="M9 6l6 6-6 6"/>', 2),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 2.4),
  alerta: svg('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>'),
  reloj: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  descarga: svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>'),
  pluma: svg('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>'),
  camisa: svg('<path d="M8 3l4 3 4-3 5 3-2 5-3-1v11H8V10l-3 1-2-5z"/>', 1.6),
  dolar: svg('<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.2 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.5 0-2.6-.6-3.1-1.6M12 6.5v11"/>'),
  billetera: svg('<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z"/><path d="M4 7l11-3v3"/><path d="M15.5 13.5h2"/>'),
  web: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/>'),
  filtro: svg('<path d="M4 6h16M7 12h10M10 18h4"/>', 2)
}

// ── Utilidades ──
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }
const r2 = n => Math.round(n * 100) / 100
const dinero = n => '$' + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sinAcentos = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const agrupar = (lista, clave) => lista.reduce((m, x) => ((m[x[clave]] ||= []).push(x), m), {})
const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
const fechaLocal = s => { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }
const sumarDias = (d, n) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x }
const difDias = (a, b) => Math.round((a - b) / 86400000)
const mesCorto = d => d.toLocaleDateString('es-SV', { month: 'short' }).replace('.', '')
const fechaCorta = d => d ? `${d.getDate()} ${mesCorto(d)}` : ''
const fechaISO = s => s ? fechaCorta(new Date(s)) : ''
const fechaLarga = d => d.toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const nombreCliente = o => o.cliente || o.empresa || o.datos?.cliente || 'Sin cliente'

// ── Carga de datos ──
async function traerTodo(armar) {
  let todo = [], desde = 0
  for (;;) {
    const { data, error } = await armar().range(desde, desde + 999)
    if (error) throw error
    todo = todo.concat(data || [])
    if (!data || data.length < 1000) return todo
    desde += 1000
  }
}

async function cargarDatos() {
  const prueba = await db.from('v_ordenes').select('id').limit(1)
  if (!prueba.error) { S.modo = 'nuevo'; await cargarNuevo() }
  else { S.modo = 'vista_previa'; await cargarVistaPrevia() }
  S.porId = new Map(S.ordenes.map(o => [o.id, o]))
  await cargarMisVentas()
}

// Marca "venta web": una fila en mis_ventas por cotización (la misma tabla del tracker Mis Ventas)
async function cargarMisVentas() {
  try {
    const filas = await traerTodo(() => db.from('mis_ventas').select('id, cotizacion_id, comision_pct, comision_pagada'))
    const por = new Map(filas.map(f => [f.cotizacion_id, { id: f.id, pct: num(f.comision_pct) || COMISION_PCT, pagada: !!f.comision_pagada }]))
    for (const o of S.ordenes) o.miVenta = por.get(o.id) || null
    S.misVentasOk = true
  } catch (err) {
    console.warn('mis_ventas no disponible', err)
    S.misVentasOk = false
    for (const o of S.ordenes) o.miVenta = null
  }
}

function comisionDe(o) {
  const neto = o.total / (o.datos?.conIva ? 1.13 : 1)
  const pct = o.miVenta?.pct || COMISION_PCT
  let estado = 'cotizada'
  if (['rechazada', 'eliminado'].includes(o.estado) || o.noCobrable) estado = 'caida'
  else if (COBRABLE.includes(o.estado)) estado = o.cobro === 'pagado' ? 'cobrada' : 'vendida'
  return { neto, pct, estado, monto: estado === 'caida' ? 0 : neto * pct / 100 }
}

// Otra orden del mismo cliente ya marcada como tuya (sus recompras también cuentan)
const clienteTuyo = o => o.clienteId ? S.ordenes.find(x => x.id !== o.id && x.clienteId === o.clienteId && x.miVenta) : null

const normPago = p => ({
  id: p.id, monto: num(p.monto), tipo: p.tipo, metodo: p.metodo,
  referencia: p.referencia || '', notas: p.notas || '', fecha: p.created_at
})

async function cargarNuevo() {
  const [filas, pagos] = await Promise.all([
    traerTodo(() => db.from('v_ordenes').select('*').order('created_at', { ascending: false })),
    traerTodo(() => db.from('pagos').select('*').not('cotizacion_id', 'is', null).order('created_at', { ascending: true }))
  ])
  const pagosPor = agrupar(pagos, 'cotizacion_id')
  S.ordenes = filas.map(f => armarOrden({
    id: f.id, numero: f.numero, legacy: f.numero_pedido_legacy, clienteId: f.cliente_id,
    cliente: f.cliente_nombre, empresa: f.cliente_empresa, telefono: f.cliente_telefono,
    estado: f.estado, total: num(f.total), noCobrable: !!f.no_cobrable, cobradoPrevio: num(f.cobrado_previo),
    fechaEntrega: f.fecha_entrega, notasProd: f.notas_produccion || '', notas: f.notas || '',
    datos: f.datos, pdfUrl: f.pdf_url, creada: f.created_at, aprobadaAt: f.aprobada_at, entregadaAt: f.entregada_at,
    pagos: (pagosPor[f.id] || []).map(normPago)
  }))
}

async function cargarVistaPrevia() {
  const [cots, peds, pagos] = await Promise.all([
    traerTodo(() => db.from('cotizaciones').select('*, clientes(nombre, empresa, telefono)').order('created_at', { ascending: false })),
    traerTodo(() => db.from('pedidos').select('id, numero, cotizacion_id, estado, total, notas, created_at').order('created_at', { ascending: false })),
    traerTodo(() => db.from('pagos').select('*').order('created_at', { ascending: true }))
  ])
  const pedPor = agrupar(peds, 'cotizacion_id')
  const pagosPorPed = agrupar(pagos, 'pedido_id')

  S.ordenes = cots.map(c => {
    const lista = pedPor[c.id] || []
    const activo = lista.find(p => p.estado !== 'eliminado') || null
    const ultimo = activo || lista[0] || null
    let estado = c.estado, total = num(c.total), noCobrable = false, aprobadaAt = null, notas = c.notas || ''

    if (activo) {
      estado = MAPA_PEDIDO[activo.estado] || 'aprobada'
      if (activo.total != null) total = num(activo.total)
      noCobrable = activo.estado === 'no_cobrable'
      aprobadaAt = activo.created_at
      if (activo.notas && activo.notas !== c.notas) notas = [c.notas, 'Notas del pedido: ' + activo.notas].filter(Boolean).join('\n')
    } else if (lista.length && estado === 'aprobada') {
      estado = 'eliminado'   // su pedido se anuló: misma regla que la migración
    }

    const pagosOrden = lista.flatMap(p => pagosPorPed[p.id] || []).map(normPago)
      .sort((a, b) => new Date(a.fecha) - new Date(b.fecha))
    let cobradoPrevio = 0
    if (activo && activo.estado === 'pagado') {
      const pagado = pagosOrden.reduce((s, p) => s + p.monto, 0)
      if (total - pagado > 0.009) cobradoPrevio = r2(total - pagado)
    }

    return armarOrden({
      id: c.id, numero: c.numero, legacy: ultimo?.numero || null, clienteId: c.cliente_id,
      cliente: c.clientes?.nombre, empresa: c.clientes?.empresa, telefono: c.clientes?.telefono,
      estado, total, noCobrable, cobradoPrevio, fechaEntrega: null, notasProd: '', notas,
      datos: c.datos, pdfUrl: c.pdf_url, creada: c.created_at, aprobadaAt, entregadaAt: null,
      pagos: pagosOrden
    })
  })
}

function plazoDias(txt) {
  if (!txt) return null
  const t = sinAcentos(txt)
  if (/hora/.test(t)) return 1
  const nums = (t.match(/\d+/g) || []).map(Number)
  if (!nums.length) return null
  let n = Math.max(...nums)
  if (/habil/.test(t)) n = Math.ceil(n * 7 / 5)
  return n
}

function calcularEntrega(o) {
  if (o.fechaEntrega) return { fecha: fechaLocal(o.fechaEntrega), aprox: false }
  if (!EN_TALLER.includes(o.estado)) return null
  const dias = plazoDias(o.datos?.entrega)
  if (!dias) return null
  return { fecha: sumarDias(new Date(o.aprobadaAt || o.creada), dias), aprox: true }
}

function armarOrden(o) {
  const pagado = r2(o.pagos.reduce((s, p) => s + p.monto, 0) + o.cobradoPrevio)
  const cobrable = COBRABLE.includes(o.estado) && !o.noCobrable
  const resto = o.total - pagado
  const saldo = resto > 0.0099 ? r2(resto) : 0   // fracciones de centavo (IVA) no cuentan como saldo
  const cobro = o.noCobrable ? 'no_cobrable' : pagado <= 0 ? 'sin_pago' : pagado < o.total - 0.009 ? 'parcial' : 'pagado'
  const d = o.datos || {}
  const items = (Array.isArray(d.items) ? d.items : []).map(i => {
    const cantidad = num(i.cantidad), precio = num(i.precioUnit)
    return { descripcion: i.descripcion || i.bien || 'Producto', tallas: i.tallas || i.talla || '', cantidad, precio, importe: r2(cantidad * precio) }
  })
  const subtotal = r2(items.reduce((s, i) => s + i.importe, 0))
  const iva = d.conIva ? r2(subtotal * 0.13) : 0
  const totalItems = r2(subtotal + iva)
  const diferencia = items.length ? r2(o.total - totalItems) : 0
  const orden = {
    ...o, pagado, saldo, cobro, cobrable, saldoCobrable: cobrable ? saldo : 0,
    items, subtotal, iva, totalItems, diferencia,
    prendas: items.reduce((s, i) => s + i.cantidad, 0),
    busqueda: sinAcentos([o.numero, o.legacy, o.cliente, o.empresa, d.cliente, d.contacto].filter(Boolean).join(' '))
  }
  orden.entrega = calcularEntrega(orden)
  return orden
}

async function cargarEventos(id) {
  if (S.modo !== 'nuevo') return
  const { data, error } = await db.from('orden_eventos').select('*').eq('cotizacion_id', id).order('created_at', { ascending: false })
  if (!error) S.eventos.set(id, data || [])
}

// ── Cálculos para las vistas ──
function conteos() {
  const c = { todas: 0 }
  for (const o of S.ordenes) {
    c[o.estado] = (c[o.estado] || 0) + 1
    if (o.estado !== 'eliminado' && o.estado !== 'rechazada') c.todas++
  }
  return c
}

function ordenesFiltradas() {
  const q = sinAcentos(S.q.trim())
  return S.ordenes.filter(o => {
    if (q && !o.busqueda.includes(q)) return false
    if (S.filtro === 'todas') {
      if (o.estado === 'eliminado') return false
      if (o.estado === 'rechazada' && !q) return false   // al buscar sí aparecen
    }
    else if (o.estado !== S.filtro) return false
    if (S.conSaldo && !(o.saldoCobrable > 0.009)) return false
    if (S.soloWeb && !o.miVenta) return false
    return true
  })
}

function porRevisar() {
  const lista = []
  for (const o of S.ordenes) {
    if (o.estado === 'eliminado' || o.estado === 'rechazada') continue
    if (o.items.length && Math.abs(o.diferencia) > 0.05) {
      lista.push({ o, txt: 'Total distinto a las prendas', monto: (o.diferencia > 0 ? '+' : '−') + dinero(Math.abs(o.diferencia)) })
    } else if (!o.items.length && COBRABLE.includes(o.estado)) {
      lista.push({ o, txt: 'Sin detalle de prendas', monto: '' })
    }
  }
  return lista
}

const ordenEntrega = (a, b) => {
  const fa = a.entrega?.fecha?.getTime() ?? Infinity, fb = b.entrega?.fecha?.getTime() ?? Infinity
  return fa - fb || new Date(a.aprobadaAt || a.creada) - new Date(b.aprobadaAt || b.creada)
}

function estadoEntrega(o) {
  if (!o.entrega) return null
  const dias = difDias(o.entrega.fecha, hoy0())
  return { dias, tarde: dias < 0 && EN_TALLER.includes(o.estado) }
}

// ── Piezas de interfaz ──
const chipEtapa = e => `<span class="etapa etapa-${esc(e)}">${esc(ETAPA[e] || e)}</span>`
const tagWeb = o => o.miVenta ? ` <span class="tag-web" title="Vino de la página web: cuenta para tu comisión">${I.web} Web</span>` : ''
const metaOrden = o => `${esc(o.numero)}${o.legacy ? ' · ' + esc(o.legacy) : ''}${tagWeb(o)}`

function entregaHTML(o) {
  if (o.estado === 'entregado') return o.entregadaAt ? `<span class="saldo-cero">${fechaISO(o.entregadaAt)}</span>` : '<span class="saldo-cero">Entregada</span>'
  if (!o.entrega) return EN_TALLER.includes(o.estado) ? '<span class="saldo-cero">Sin fecha</span>' : '<span class="saldo-cero">·</span>'
  const { dias, tarde } = estadoEntrega(o)
  const f = fechaCorta(o.entrega.fecha)
  const aprox = o.entrega.aprox ? '<span class="aprox">aprox.</span>' : ''
  if (tarde) return `<span class="entrega-tarde">Atrasada · ${f}</span>${aprox}`
  if (dias === 0) return `<span class="entrega-hoy">Hoy, ${f}</span>${aprox}`
  if (dias === 1) return `<span class="entrega-hoy">Mañana, ${f}</span>${aprox}`
  return `${f}${aprox}`
}

function saldoHTML(o) {
  if (o.noCobrable) return '<span class="saldo-cero">No se cobra</span>'
  if (!o.cobrable) return '<span class="saldo-cero">·</span>'
  if (o.saldo > 0.009) return `<span class="saldo-pend">${dinero(o.saldo)}</span>`
  return '<span class="saldo-cero">Pagado</span>'
}

function tileFecha(o) {
  if (!o.entrega) return '<span class="fecha-tile sin">SIN<br>FECHA</span>'
  return `<span class="fecha-tile"><span class="mes">${esc(mesCorto(o.entrega.fecha))}</span><span class="dia">${o.entrega.fecha.getDate()}</span></span>`
}

const linkOrden = (o, extra = '') => `ordenes.html?id=${encodeURIComponent(o.id)}${extra}`

// ── Vista: Mesa de órdenes ──
function vistaLista() {
  const enTaller = S.ordenes.filter(o => EN_TALLER.includes(o.estado))
  const porCobrar = S.ordenes.reduce((s, o) => s + o.saldoCobrable, 0)
  const nConSaldo = S.ordenes.filter(o => o.saldoCobrable > 0.009).length
  const agenda = enTaller.slice().sort(ordenEntrega).slice(0, 6)
  const revisar = porRevisar()

  return `
  <div class="cabeza">
    <div>
      <p class="ceja">${esc(fechaLarga(new Date()))}</p>
      <h1 class="titulo">Mesa de <em>órdenes.</em></h1>
    </div>
    <div class="cabeza-acciones">
      <a class="btn btn-oro" href="https://cotizador-both-company-production.up.railway.app/" target="_blank" rel="noopener">${I.mas} Nueva orden</a>
    </div>
  </div>

  <div class="kpis">
    <a class="kpi" href="ordenes.html?vista=produccion" onclick="return navegar(event, this.href)">
      <span class="kpi-label">${I.orden} Órdenes activas</span>
      <span class="kpi-valor num">${enTaller.length}</span>
      <span class="kpi-nota">Aprobadas, en máquina o listas</span>
    </a>
    <a class="kpi" href="ordenes.html?vista=produccion" onclick="return navegar(event, this.href)">
      <span class="kpi-label">${I.produccion} En producción</span>
      <span class="kpi-valor num">${enTaller.filter(o => o.estado === 'en_produccion').length}</span>
      <span class="kpi-nota">${enTaller.filter(o => o.estado === 'aprobada').length} esperando turno</span>
    </a>
    <a class="kpi" href="ordenes.html?vista=produccion" onclick="return navegar(event, this.href)">
      <span class="kpi-label">${I.caja} Listas para entrega</span>
      <span class="kpi-valor num">${enTaller.filter(o => o.estado === 'listo').length}</span>
      <span class="kpi-nota">Avisar al cliente</span>
    </a>
    <a class="kpi kpi-oscuro" href="ordenes.html?vista=cobros" onclick="return navegar(event, this.href)">
      <span class="kpi-label">${I.cobros} Saldo por cobrar</span>
      <span class="kpi-valor num">${dinero(porCobrar)}</span>
      <span class="kpi-nota">En ${nConSaldo} órdenes</span>
    </a>
  </div>

  <div class="rejilla">
    <section aria-labelledby="t-registro">
      <h2 class="seccion-titulo" id="t-registro">Registro de órdenes <span class="conteo" id="conteo-registro"></span></h2>
      <div class="filtros">
        <div class="fila-busqueda">
          <label class="buscar">
            ${I.buscar}
            <span class="oculto">Buscar</span>
            <input id="buscar" type="search" placeholder="Buscar cliente, COT o pedido anterior (PED)" value="${esc(S.q)}" oninput="buscar(this.value)" autocomplete="off">
          </label>
          <button type="button" class="toggle-saldo" id="toggle-saldo" aria-pressed="${S.conSaldo}" onclick="alternarSaldo()">${I.billetera} Con saldo</button>
          ${S.misVentasOk ? `<button type="button" class="toggle-saldo" id="toggle-web" aria-pressed="${S.soloWeb}" onclick="alternarWeb()">${I.web} Ventas web</button>` : ''}
        </div>
        <div class="chips" id="chips" role="group" aria-label="Filtrar por etapa"></div>
      </div>
      <div class="tabla-caja" id="zona-tabla"></div>
    </section>

    <aside class="lateral">
      <section class="panel">
        <div class="panel-foto" style="background-image:url('img/taller-cabezales.jpg')">
          <p class="ceja">Producción</p>
          <h3>Agenda de <em>entregas.</em></h3>
        </div>
        ${agenda.length ? `<ul class="lista-agenda">${agenda.map(o => {
          const ee = estadoEntrega(o)
          const cuando = !o.entrega ? ETAPA[o.estado]
            : ee.tarde ? 'Atrasada' : ee.dias === 0 ? 'Hoy' : ee.dias === 1 ? 'Mañana' : ETAPA[o.estado]
          return `<li><a href="${linkOrden(o)}" onclick="return navegar(event, this.href)">
            ${tileFecha(o)}
            <span class="agenda-txt"><strong>${esc(nombreCliente(o))}</strong><span>${esc(cuando)}${o.entrega?.aprox ? ' (aprox.)' : ''} · ${esc(o.numero)}</span></span>
            ${I.der.replace('<svg', '<svg class="chev"')}
          </a></li>`
        }).join('')}</ul>
        <div style="padding:0 20px 16px"><a class="btn-texto" href="ordenes.html?vista=produccion" onclick="return navegar(event, this.href)">Ver todo el taller →</a></div>`
        : '<p class="panel-vacio">No hay órdenes en el taller ahora.</p>'}
      </section>

      <section class="panel panel-revisar">
        <div class="panel-cab"><h3>${I.alerta} Por revisar</h3><small>${revisar.length} ${revisar.length === 1 ? 'orden' : 'órdenes'}</small></div>
        ${revisar.length ? `<ul class="lista-revisar">${revisar.slice(0, 6).map(r => `
          <li><a href="${linkOrden(r.o)}" onclick="return navegar(event, this.href)">${esc(r.o.numero)}</a><span>${esc(r.txt)}${r.monto ? ` <strong class="num" style="white-space:nowrap">${esc(r.monto)}</strong>` : ''}</span></li>`).join('')}
        </ul>${revisar.length > 6 ? `<p class="panel-vacio" style="padding-top:0">y ${revisar.length - 6} más.</p>` : ''}`
        : '<p class="panel-vacio">Todo cuadra.</p>'}
      </section>
    </aside>
  </div>`
}

function pintarTabla() {
  const zona = document.getElementById('zona-tabla')
  if (!zona) return
  const c = conteos()
  const opciones = [['todas', 'Todas'], ...ETAPAS.map(e => [e, ETAPA[e]]), ['rechazada', 'Rechazadas'], ['eliminado', 'Papelera']]
  document.getElementById('chips').innerHTML = opciones.map(([k, txt]) =>
    `<button type="button" class="chip-filtro${k === 'rechazada' || k === 'eliminado' ? ' sec' : ''}" aria-pressed="${S.filtro === k}" onclick="filtrar('${k}')">${esc(txt)} <span>${c[k] || 0}</span></button>`
  ).join('')
  document.getElementById('toggle-saldo').setAttribute('aria-pressed', String(S.conSaldo))
  document.getElementById('toggle-web')?.setAttribute('aria-pressed', String(S.soloWeb))

  const lista = ordenesFiltradas()
  document.getElementById('conteo-registro').textContent = lista.length
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA))
  if (S.pagina > paginas) S.pagina = paginas
  const desde = (S.pagina - 1) * POR_PAGINA
  const pagina = lista.slice(desde, desde + POR_PAGINA)

  if (!lista.length) {
    zona.innerHTML = `<div class="vacio"><strong>No hay órdenes con ese filtro.</strong>Prueba con otra etapa o borra la búsqueda.</div>`
    return
  }

  zona.innerHTML = `
  <div class="tabla-scroll">
    <table class="t">
      <thead><tr>
        <th scope="col">Cliente / orden</th><th scope="col">Etapa</th><th scope="col">Entrega</th>
        <th scope="col" class="der">Total</th><th scope="col" class="der">Saldo</th><th scope="col" class="der">Acciones</th>
      </tr></thead>
      <tbody>${pagina.map(o => {
        const ee = estadoEntrega(o)
        const urgente = EN_TALLER.includes(o.estado) && ee && ee.dias <= 1
        const puedePagar = o.cobrable && o.saldo > 0.009
        return `<tr class="fila${urgente ? ' urgente' : ''}" onclick="abrirOrden('${o.id}')">
          <td>
            <a class="cli-nombre" href="${linkOrden(o)}" onclick="event.stopPropagation(); return navegar(event, this.href)">${esc(nombreCliente(o))}</a>
            <div class="cli-meta">${metaOrden(o)}</div>
          </td>
          <td>${chipEtapa(o.estado)}</td>
          <td>${entregaHTML(o)}</td>
          <td class="der num">${dinero(o.total)}</td>
          <td class="der num">${saldoHTML(o)}</td>
          <td><div class="acciones-fila">
            <button type="button" class="btn-icono" title="Registrar pago" aria-label="Registrar pago de ${esc(o.numero)}" ${puedePagar ? '' : 'disabled'} onclick="event.stopPropagation(); abrirOrden('${o.id}', true)">${I.dolar}</button>
            <button type="button" class="btn-icono" title="Abrir orden" aria-label="Abrir ${esc(o.numero)}" onclick="event.stopPropagation(); abrirOrden('${o.id}')">${I.flecha}</button>
          </div></td>
        </tr>`
      }).join('')}</tbody>
    </table>
  </div>
  <div class="paginacion">
    <span>${desde + 1}–${desde + pagina.length} de ${lista.length} órdenes</span>
    <span class="paginacion-ctrl">
      <button type="button" class="btn-icono" aria-label="Página anterior" ${S.pagina <= 1 ? 'disabled' : ''} onclick="irPagina(-1)">${I.izq}</button>
      <span class="num">${S.pagina} / ${paginas}</span>
      <button type="button" class="btn-icono" aria-label="Página siguiente" ${S.pagina >= paginas ? 'disabled' : ''} onclick="irPagina(1)">${I.der}</button>
    </span>
  </div>`
}

function buscar(v) { S.q = v; S.pagina = 1; pintarTabla() }
function filtrar(k) { S.filtro = k; S.pagina = 1; pintarTabla() }
function alternarSaldo() { S.conSaldo = !S.conSaldo; S.pagina = 1; pintarTabla() }
function alternarWeb() { S.soloWeb = !S.soloWeb; S.pagina = 1; pintarTabla() }
function irPagina(d) { S.pagina += d; pintarTabla(); document.getElementById('t-registro')?.scrollIntoView({ block: 'start' }) }

// ── Vista: Producción ──
function vistaProduccion() {
  const columnas = EN_TALLER.map(e => ({ e, ords: S.ordenes.filter(o => o.estado === e).sort(ordenEntrega) }))
  return `
  <div class="cabeza">
    <div>
      <p class="ceja">${esc(fechaLarga(new Date()))}</p>
      <h1 class="titulo">Agenda del <em>taller.</em></h1>
      <div class="sub-cabeza">Lo aprobado, lo que está en máquina y lo que está listo para entregar. Ordenado por fecha de entrega.</div>
    </div>
  </div>
  <div class="tablero">
    ${columnas.map(({ e, ords }) => `
    <section class="columna" aria-label="${esc(ETAPA[e])}">
      <div class="columna-cab"><h3>${esc(ETAPA[e])}</h3><span class="conteo">${ords.length}</span></div>
      ${ords.length ? ords.map(o => tarjetaTaller(o)).join('') : '<p class="panel-vacio" style="padding:8px 4px">Nada aquí.</p>'}
    </section>`).join('')}
  </div>`
}

function tarjetaTaller(o) {
  const resumen = o.items.slice(0, 2).map(i => i.descripcion.split('\n')[0]).join(', ')
  const sig = SIGUIENTE[o.estado]
  return `
  <article class="tarjeta-orden">
    <div class="top-t">
      <div>
        <a class="cli-nombre" href="${linkOrden(o)}" onclick="return navegar(event, this.href)">${esc(nombreCliente(o))}</a>
        <div class="cli-meta">${esc(o.numero)}${tagWeb(o)}</div>
      </div>
      <span class="num" style="font-weight:700">${dinero(o.total)}</span>
    </div>
    ${o.prendas ? `<div class="prendas"><strong class="num">${o.prendas}</strong> ${o.prendas === 1 ? 'prenda' : 'prendas'} ·${esc(resumen.length > 70 ? resumen.slice(0, 70) + '…' : resumen)}</div>` : '<div class="prendas saldo-cero">Sin detalle de prendas</div>'}
    <div class="pie-t">
      <span>${I.reloj.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} ${entregaHTML(o)}</span>
      <span>${o.cobrable && o.saldo > 0.009 ? `Saldo <strong class="saldo-pend num">${dinero(o.saldo)}</strong>` : o.cobrable ? 'Pagado' : ''}</span>
    </div>
    ${sig ? `<button type="button" class="btn btn-chico" onclick="cambiarEtapa('${o.id}', '${sig}')">${esc(TXT_AVANZAR[o.estado])} ${I.flecha}</button>` : ''}
  </article>`
}

// ── Vista: Cobros ──
function vistaCobros() {
  const con = S.ordenes.filter(o => o.saldoCobrable > 0.009).sort((a, b) => b.saldo - a.saldo)
  const total = con.reduce((s, o) => s + o.saldo, 0)
  const entregadas = con.filter(o => o.estado === 'entregado')
  const ahora = new Date()
  const cobradoMes = S.ordenes.flatMap(o => o.pagos).filter(p => {
    const f = new Date(p.fecha); return f.getMonth() === ahora.getMonth() && f.getFullYear() === ahora.getFullYear()
  }).reduce((s, p) => s + p.monto, 0)
  const mes = ahora.toLocaleDateString('es-SV', { month: 'long' })

  return `
  <div class="cabeza">
    <div>
      <p class="ceja">${esc(fechaLarga(ahora))}</p>
      <h1 class="titulo">Por <em>cobrar.</em></h1>
      <div class="sub-cabeza">Órdenes aprobadas o entregadas que todavía tienen saldo. La más grande primero.</div>
    </div>
  </div>
  <div class="kpis">
    <div class="kpi kpi-oscuro"><span class="kpi-label">${I.cobros} Saldo por cobrar</span><span class="kpi-valor num">${dinero(total)}</span><span class="kpi-nota">En ${con.length} órdenes</span></div>
    <div class="kpi"><span class="kpi-label">${I.caja} Entregadas con saldo</span><span class="kpi-valor num">${dinero(entregadas.reduce((s, o) => s + o.saldo, 0))}</span><span class="kpi-nota">${entregadas.length} órdenes ya en manos del cliente</span></div>
    <div class="kpi"><span class="kpi-label">${I.produccion} En el taller con saldo</span><span class="kpi-valor num">${dinero(total - entregadas.reduce((s, o) => s + o.saldo, 0))}</span><span class="kpi-nota">Se cobra al entregar</span></div>
    <div class="kpi"><span class="kpi-label">${I.dolar} Cobrado en ${esc(mes)}</span><span class="kpi-valor num">${dinero(cobradoMes)}</span><span class="kpi-nota">Pagos registrados este mes</span></div>
  </div>
  <div class="tabla-caja">
    ${con.length ? `<div class="tabla-scroll"><table class="t">
      <thead><tr><th scope="col">Cliente / orden</th><th scope="col">Etapa</th><th scope="col" class="der">Total</th><th scope="col" style="width:190px">Cobrado</th><th scope="col" class="der">Saldo</th><th scope="col">Desde</th><th scope="col" class="der">Acciones</th></tr></thead>
      <tbody>${con.map(o => {
        const pct = o.total > 0 ? Math.min(100, Math.round(o.pagado / o.total * 100)) : 0
        const base = o.estado === 'entregado' ? (o.entregadaAt || o.aprobadaAt || o.creada) : (o.aprobadaAt || o.creada)
        const dias = difDias(hoy0(), new Date(base))
        return `<tr class="fila" onclick="abrirOrden('${o.id}')">
          <td><a class="cli-nombre" href="${linkOrden(o)}" onclick="event.stopPropagation(); return navegar(event, this.href)">${esc(nombreCliente(o))}</a><div class="cli-meta">${metaOrden(o)}</div></td>
          <td>${chipEtapa(o.estado)}</td>
          <td class="der num">${dinero(o.total)}</td>
          <td><div class="barra barra-claro"><i style="width:${pct}%"></i></div><div class="cli-meta num">${dinero(o.pagado)} · ${pct} %</div></td>
          <td class="der num"><span class="saldo-pend">${dinero(o.saldo)}</span></td>
          <td class="num ${dias > 30 ? 'entrega-tarde' : ''}">${dias === 0 ? 'Hoy' : dias === 1 ? '1 día' : dias + ' días'}</td>
          <td><div class="acciones-fila">
            <button type="button" class="btn btn-chico" onclick="event.stopPropagation(); abrirOrden('${o.id}', true)">${I.mas} Pago</button>
          </div></td>
        </tr>`
      }).join('')}</tbody></table></div>`
    : '<div class="vacio"><strong>No hay saldos pendientes.</strong>Todo lo aprobado está cobrado.</div>'}
  </div>`
}

// ── Vista: detalle de orden ──
function tituloCliente(nombre) {
  const partes = String(nombre).trim().split(/\s+/)
  const ultima = partes.pop()
  return partes.length ? `${esc(partes.join(' '))} <em>${esc(ultima)}</em>` : `<em>${esc(ultima)}</em>`
}

function pasosHTML(o) {
  if (o.estado === 'rechazada' || o.estado === 'eliminado') {
    return `<div class="banner-estado">
      <span><strong>${o.estado === 'rechazada' ? 'El cliente rechazó esta cotización.' : 'Esta orden está en la papelera.'}</strong> No cuenta en producción ni en cobros.</span>
      <button type="button" class="btn btn-chico" onclick="cambiarEtapa('${o.id}', '${o.estado === 'rechazada' ? 'enviada' : 'borrador'}')">${o.estado === 'rechazada' ? 'Reabrir como enviada' : 'Restaurar'}</button>
    </div>`
  }
  const actual = ETAPAS.indexOf(o.estado)
  return `<nav class="pasos" aria-label="Etapas de la orden"><ol>${ETAPAS.map((e, i) => {
    const clase = i < actual ? 'hecho' : i === actual ? 'actual' : ''
    const contenido = i < actual ? I.check : i === actual ? '' : String(i + 1)
    return `<li class="paso ${clase}">
      <button type="button" aria-label="Mover a ${esc(ETAPA[e])}" ${i === actual ? 'aria-current="step"' : ''} onclick="cambiarEtapa('${o.id}', '${e}')">${contenido}</button>
      <span>${esc(ETAPA[e])}</span>
    </li>`
  }).join('')}</ol></nav>`
}

function historial(o) {
  const eventos = S.eventos.get(o.id) || []
  const lista = [{ fecha: o.creada, txt: 'Cotización creada', sub: o.numero }]
  const yaAprobada = eventos.some(e => e.tipo === 'estado' && /aprobada$/.test(e.detalle || ''))
  if (o.aprobadaAt && !yaAprobada) lista.push({ fecha: o.aprobadaAt, txt: 'Aprobada por el cliente', sub: o.legacy ? 'Se abrió el pedido ' + o.legacy : '' })
  for (const e of eventos) {
    if (e.tipo === 'pago') continue
    const txt = e.tipo === 'estado' ? 'Pasó a ' + (ETAPA[(e.detalle || '').split('→').pop().trim()] || e.detalle) : e.detalle
    lista.push({ fecha: e.created_at, txt, sub: e.tipo === 'estado' ? 'Cambio de etapa' : e.tipo === 'edicion' ? 'Edición' : 'Nota' })
  }
  for (const p of o.pagos) lista.push({ fecha: p.fecha, txt: `${TIPO_PAGO[p.tipo] || 'Pago'} de ${dinero(p.monto)}`, sub: [METODO[p.metodo] || p.metodo, p.referencia].filter(Boolean).join(' · ') })
  return lista.filter(x => x.fecha).sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
}

const esGob = o => /^COT-GOB/i.test(o.numero || '') || o.datos?.tipo === 'gobierno'
const puedeEditarPrendas = o => S.modo === 'nuevo' && EDITABLE_PRENDAS.includes(o.estado) && !esGob(o)

function avisoPdf(o) {
  if (!o.datos?.pdfDesactualizado) return ''
  return `<div class="aviso aviso-pdf" role="note">${I.alerta}<span><strong>El PDF no tiene los últimos cambios de prendas.</strong> Regenéralo antes de mandárselo al cliente.</span>
    <button type="button" class="btn btn-chico" id="btn-regenerar" onclick="regenerarPdf('${o.id}')">${I.descarga} Regenerar PDF</button></div>`
}

function pestanaPrendas(o) {
  if (S.editPrendas?.id === o.id) return editorPrendas(o)
  const avisos = [avisoPdf(o)].filter(Boolean)
  if (o.items.length && Math.abs(o.diferencia) > 0.05) {
    avisos.push(`<div class="aviso" role="note">${I.alerta}<span>El total guardado (${dinero(o.total)}) no coincide con las prendas (${dinero(o.totalItems)}). Puede ser un ajuste que se hizo en el pedido viejo. Revísalo antes de cobrar el saldo.</span></div>`)
  }
  if (!o.items.length) {
    return `${avisos.join('')}<div class="vacio"><strong>Orden sin detalle de prendas.</strong>Se registró solo el total (${dinero(o.total)}).</div>`
  }
  return `
  ${avisos.join('')}
  <div class="tabla-scroll">
    <table class="t" style="min-width:560px">
      <thead><tr><th scope="col">Prenda / acabado</th><th scope="col" class="der">Cant.</th><th scope="col" class="der">Precio unit.</th><th scope="col" class="der">Importe</th></tr></thead>
      <tbody>${o.items.map(i => {
        const lineas = String(i.descripcion).split('\n').map(s => s.trim()).filter(Boolean)
        const tallas = String(i.tallas || '').replace(/^\s*tallas?\s*:\s*/i, '')
        const detalle = [lineas.slice(1).join(' · '), tallas ? 'Tallas: ' + tallas : ''].filter(Boolean).join(' · ')
        return `<tr>
          <td><div class="prenda"><span class="prenda-ico">${I.camisa}</span><div><strong>${esc(lineas[0] || 'Producto')}</strong>${detalle ? `<span>${esc(detalle)}</span>` : ''}</div></div></td>
          <td class="der num">${i.cantidad}</td>
          <td class="der num">${dinero(i.precio)}</td>
          <td class="der num" style="font-weight:700">${dinero(i.importe)}</td>
        </tr>`
      }).join('')}</tbody>
    </table>
  </div>
  <div class="totales"><dl>
    ${o.iva ? `<dt>Subtotal</dt><dd class="num">${dinero(o.subtotal)}</dd><dt>IVA 13 %</dt><dd class="num">${dinero(o.iva)}</dd>` : ''}
    <dt class="gran">Total de la orden</dt><dd class="gran num">${dinero(o.total)}</dd>
    <dt></dt><dd style="font-weight:500;color:var(--suave);font-size:12.5px">${o.prendas} prendas</dd>
  </dl></div>`
}

function pestanaFicha(o) {
  const d = o.datos || {}
  const bloqueado = S.modo !== 'nuevo' ? 'disabled' : ''
  return `
  <dl class="datos-lista">
    <div><dt>Cliente</dt><dd>${esc(nombreCliente(o))}${o.empresa && o.empresa !== o.cliente ? ` · ${esc(o.empresa)}` : ''}</dd></div>
    <div><dt>Contacto</dt><dd>${esc(d.contacto || '·')}${o.telefono ? ` · <a href="https://wa.me/${esc(String(o.telefono).replace(/\D/g, '').replace(/^(\d{8})$/, '503$1'))}" target="_blank" rel="noopener">${esc(o.telefono)}</a>` : ''}</dd></div>
    <div><dt>Forma de pago</dt><dd>${esc(d.formaPago || '·')}</dd></div>
    <div><dt>Plazo de entrega</dt><dd>${esc(d.entrega || '·')}</dd></div>
    <div><dt>Validez</dt><dd>${esc(d.validez || '·')}</dd></div>
    <div><dt>IVA</dt><dd>${d.conIva ? 'Incluido (13 %)' : 'Sin IVA'}</dd></div>
  </dl>
  <form class="ficha" onsubmit="guardarFicha(event, '${o.id}')">
    <label class="campo"><span>Fecha de entrega</span><input type="date" id="f-entrega" value="${esc(o.fechaEntrega || '')}" ${bloqueado}></label>
    <label class="check" style="align-self:end"><input type="checkbox" id="f-nocobrable" ${o.noCobrable ? 'checked' : ''} ${bloqueado}> No se cobra (cortesía o reposición)</label>
    <label class="campo ancho"><span>Indicaciones para el taller</span><textarea id="f-indicaciones" placeholder="Ej.: separar polos por talla, muestra aprobada versión 2" ${bloqueado}>${esc(o.notasProd)}</textarea></label>
    <label class="campo ancho"><span>Notas de la orden</span><textarea id="f-notas" ${bloqueado}>${esc(o.notas)}</textarea></label>
    <div class="form-acciones ancho" style="justify-content:space-between">
      <span>
        ${o.estado !== 'eliminado' ? `<button type="button" class="btn-texto btn-peligro" onclick="cambiarEtapa('${o.id}', 'eliminado')">Mover a la papelera</button>` : ''}
        ${!['rechazada', 'eliminado', 'entregado'].includes(o.estado) ? `<button type="button" class="btn-texto" onclick="cambiarEtapa('${o.id}', 'rechazada')">Marcar rechazada</button>` : ''}
      </span>
      <button type="submit" class="btn btn-tinta">Guardar ficha</button>
    </div>
  </form>`
}

function pestanaHistorial(o) {
  const h = historial(o)
  return `<ul class="actividad" style="padding:0">${h.map(x => `<li><strong>${esc(x.txt)}</strong><span>${esc(fechaISO(x.fecha))}${x.sub ? ' · ' + esc(x.sub) : ''}</span></li>`).join('')}</ul>`
}

function vistaOrden(o) {
  const d = o.datos || {}
  const sig = SIGUIENTE[o.estado]
  const pct = o.total > 0 ? Math.min(100, Math.round(o.pagado / o.total * 100)) : 0
  const ultimos = historial(o).slice(0, 3)
  const tabs = [['prendas', 'Prendas'], ['ficha', 'Ficha de taller'], ['historial', 'Historial']]
  const cuerpo = S.tab === 'ficha' ? pestanaFicha(o) : S.tab === 'historial' ? pestanaHistorial(o) : pestanaPrendas(o)
  const cobroTxt = { sin_pago: 'Sin pago', parcial: 'Parcial', pagado: 'Pagado', no_cobrable: 'No se cobra' }[o.cobro]
  const movimientos = [
    ...(o.cobradoPrevio > 0 ? [{ tipo: 'previo', monto: o.cobradoPrevio, fecha: o.aprobadaAt || o.creada, metodo: '' }] : []),
    ...o.pagos
  ]

  return `
  <div class="cabeza">
    <div>
      <p class="ceja"><a href="ordenes.html" onclick="return navegar(event, this.href)">Mesa de órdenes</a> / Orden ${esc(o.numero)}</p>
      <h1 class="titulo">${tituloCliente(nombreCliente(o))}</h1>
      <div class="sub-cabeza">
        ${chipEtapa(o.estado)}${tagWeb(o)}
        ${d.contacto ? `<span>${esc(d.contacto)}</span>` : ''}
        ${o.legacy ? `<span class="sep"></span><span>Pedido anterior ${esc(o.legacy)}</span>` : ''}
        <span class="sep"></span><span>Creada ${esc(fechaISO(o.creada))}</span>
      </div>
    </div>
    <div class="cabeza-acciones">
      ${EN_TALLER.includes(o.estado) ? `<button type="button" class="btn" onclick="cambiarEtapa('${o.id}', 'enviada')" title="Sale de Producción y Cobros hasta que el cliente la vuelva a aprobar">${I.deshacer} Regresar a enviada</button>` : ''}
      ${o.items.length ? `<button type="button" class="btn" onclick="descargarPdfOrden('${o.id}', this)">${I.descarga} Descargar PDF</button>` : ''}
      ${sig ? `<button type="button" class="btn btn-oro" onclick="cambiarEtapa('${o.id}', '${sig}')">${esc(TXT_AVANZAR[o.estado])} ${I.flecha}</button>` : ''}
    </div>
  </div>

  ${pasosHTML(o)}

  <div class="detalle">
    <div class="col-izq">
      <section class="panel">
        <div class="pestanas" role="tablist" aria-label="Secciones de la orden">
          ${tabs.map(([k, t]) => `<button type="button" role="tab" aria-selected="${S.tab === k}" onclick="cambiarTab('${k}')">${t}</button>`).join('')}
        </div>
        <div class="pestana-cuerpo" role="tabpanel">
          ${S.tab === 'prendas' ? `<div class="cuerpo-cab"><h2>Detalle de prendas</h2>${cabPrendas(o)}</div>` : ''}
          ${cuerpo}
        </div>
      </section>

      <section class="indicaciones">
        <h3>${I.pluma} Indicaciones del taller</h3>
        <dl class="ind-rejilla">
          <div><dt>Entrega</dt><dd>${o.entrega ? esc((o.entrega.aprox ? 'Aprox. ' : '') + fechaLarga(o.entrega.fecha)) : esc(d.entrega || 'Sin fecha')}</dd></div>
          <div><dt>Forma de pago</dt><dd>${esc(d.formaPago || '·')}</dd></div>
          <div><dt>Indicaciones</dt><dd>${esc(o.notasProd || 'Sin indicaciones todavía')}</dd></div>
        </dl>
      </section>
    </div>

    <aside class="lateral">
      <section class="panel">
        <div class="saldo-card">
          <div class="saldo-top"><p class="ceja">${o.cobrable || o.noCobrable ? 'Saldo de la orden' : 'Total cotizado'}</p>${o.cobrable || o.noCobrable ? `<span class="cobro-chip cobro-${o.cobro}">${cobroTxt}</span>` : ''}</div>
          <div class="saldo-monto num">${dinero(o.cobrable ? o.saldo : o.total)}</div>
          ${o.cobrable ? `<div class="barra"><i style="width:${pct}%"></i></div>
          <div class="saldo-pie"><strong>${pct} % cobrado</strong><span>Total ${dinero(o.total)}</span></div>`
          : `<div class="saldo-pie"><span>${o.noCobrable ? 'Marcada como cortesía o reposición.' : 'Los pagos se registran cuando la orden está aprobada.'}</span></div>`}
        </div>
        <div class="mov">
          <h3>Movimientos</h3>
          ${movimientos.length ? `<ul class="mov-lista">${movimientos.map(p => `
            <li><span class="mov-ico">${I.billetera}</span>
              <span class="mov-txt"><strong>${esc(TIPO_PAGO[p.tipo] || 'Pago')}</strong><span>${esc(fechaISO(p.fecha))}${p.metodo ? ' · ' + esc(METODO[p.metodo] || p.metodo) : ''}${p.referencia ? ' · ' + esc(p.referencia) : ''}</span></span>
              <span class="mov-monto num">${dinero(p.monto)}</span>
            </li>`).join('')}</ul>` : '<p class="saldo-cero" style="margin:0 0 16px">Todavía no hay pagos.</p>'}
          ${o.cobrable ? (S.pagoAbierto ? formPago(o) : `<button type="button" class="btn btn-tinta" style="width:100%" onclick="abrirPago()">${I.mas} Registrar pago</button>`) : ''}
        </div>
      </section>

      ${panelWeb(o)}

      <section class="panel">
        <div class="panel-cab"><h3>${I.reloj} Última actividad</h3></div>
        <ul class="actividad">${ultimos.map(x => `<li><strong>${esc(x.txt)}</strong><span>${esc(fechaISO(x.fecha))}${x.sub ? ' · ' + esc(x.sub) : ''}</span></li>`).join('')}</ul>
      </section>
    </aside>
  </div>`
}

function panelWeb(o) {
  if (!S.misVentasOk) return ''
  if (o.miVenta) {
    const c = comisionDe(o)
    return `
    <section class="panel panel-web activo">
      <div class="web-cab">
        <span class="web-ico">${I.web}</span>
        <div>
          <strong>Venta web · cuenta para tu comisión</strong>
          <span>${c.pct} % de ${dinero(c.neto)} sin IVA</span>
        </div>
      </div>
      <div class="web-monto"><span class="num">${dinero(c.monto)}</span><em>${esc(ESTADO_COMISION[c.estado])}${c.estado === 'caida' ? ` · serían ${dinero(c.neto * c.pct / 100)}` : ''}${o.miVenta.pagada ? ' · ya te la pagaron' : ''}</em></div>
      <button type="button" class="btn-texto" onclick="desmarcarWeb('${o.id}')">Quitar marca de venta web</button>
    </section>`
  }
  const tuyo = clienteTuyo(o)
  return `
  <section class="panel panel-web">
    <div class="web-cab">
      <span class="web-ico">${I.web}</span>
      <div>
        <strong>¿Este cliente llegó por la página web?</strong>
        <span>Márcala y entra a tu comisión (${COMISION_PCT} % sin IVA). Se suma sola en Mis Ventas.</span>
      </div>
    </div>
    ${tuyo ? `<p class="web-pista">Este cliente ya es tuyo por ${esc(tuyo.numero)}: sus recompras también cuentan.</p>` : ''}
    <button type="button" class="btn btn-chico" style="width:100%" onclick="marcarWeb('${o.id}')">${I.web} Marcar como venta web</button>
  </section>`
}

function formPago(o) {
  return `
  <form class="pago-form" onsubmit="guardarPago(event, '${o.id}')">
    <label class="campo"><span>Monto</span><input id="pago-monto" type="number" inputmode="decimal" step="0.01" min="0.01" required value="${o.saldo > 0.009 ? o.saldo.toFixed(2) : ''}"></label>
    <div class="atajos">
      <button type="button" class="btn btn-chico" onclick="atajoPago(${r2(Math.min(o.total * 0.5, o.saldo))})">Anticipo 50 %</button>
      <button type="button" class="btn btn-chico" onclick="atajoPago(${o.saldo})">Saldo completo</button>
    </div>
    <div class="fila-2">
      <label class="campo"><span>Método</span><select id="pago-metodo">${Object.entries(METODO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="campo"><span>Referencia</span><input id="pago-ref" type="text" placeholder="Opcional"></label>
    </div>
    <div class="form-acciones">
      <button type="button" class="btn btn-chico" onclick="cerrarPago()">Cancelar</button>
      <button type="submit" class="btn btn-oro btn-chico">Guardar pago</button>
    </div>
  </form>`
}

// ── Navegación ──
function navegar(ev, href) {
  if (ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button === 1)) return true
  if (ev) ev.preventDefault()
  const url = new URL(href, location.href)
  history.pushState({}, '', url.pathname.replace(/^.*\//, '') + url.search)
  S.pagoAbierto = url.searchParams.get('pago') === '1'
  if (url.searchParams.get('id')) S.tab = 'prendas'
  render()
  window.scrollTo(0, 0)
  return false
}

function abrirOrden(id, pago) { navegar(null, linkOrden({ id }, pago ? '&pago=1' : '')) }
function cambiarTab(k) { S.tab = k; render() }
function abrirPago() { S.pagoAbierto = true; render(); document.getElementById('pago-monto')?.focus() }
function cerrarPago() {
  S.pagoAbierto = false
  const p = new URLSearchParams(location.search); p.delete('pago')
  history.replaceState({}, '', 'ordenes.html?' + p.toString())
  render()
}
function atajoPago(v) { const i = document.getElementById('pago-monto'); if (i) { i.value = num(v).toFixed(2); i.focus() } }

async function render() {
  const app = document.getElementById('app')
  const p = new URLSearchParams(location.search)
  const id = p.get('id')
  const vista = id ? 'orden' : (p.get('vista') || 'lista')

  document.querySelectorAll('.top-nav a[data-vista]').forEach(a => {
    const activo = a.dataset.vista === (vista === 'orden' ? 'lista' : vista)
    a.classList.toggle('activo', activo)
    if (activo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current')
  })

  if (vista === 'orden') {
    const o = S.porId.get(id)
    if (!o) { app.innerHTML = `<div class="vacio"><strong>No encontré esa orden.</strong><a href="ordenes.html" onclick="return navegar(event, this.href)">Volver a la mesa de órdenes</a></div>`; return }
    if (S.modo === 'nuevo' && !S.eventos.has(id)) await cargarEventos(id)
    document.title = `${o.numero} · ${nombreCliente(o)} · CRM Both`
    app.innerHTML = vistaOrden(o)
    document.getElementById('pie-ruta').textContent = `Mesa de órdenes / ${o.numero}`
    return
  }
  if (vista === 'produccion') { document.title = 'Producción · CRM Both'; app.innerHTML = vistaProduccion(); document.getElementById('pie-ruta').textContent = 'Producción'; return }
  if (vista === 'cobros') { document.title = 'Cobros · CRM Both'; app.innerHTML = vistaCobros(); document.getElementById('pie-ruta').textContent = 'Cobros'; return }
  document.title = 'Órdenes · CRM Both'
  app.innerHTML = vistaLista()
  document.getElementById('pie-ruta').textContent = 'Mesa de órdenes'
  pintarTabla()
}

// ── Escritura (solo con la migración aplicada) ──
function puedeEscribir() {
  if (S.modo === 'nuevo') return true
  toast('Vista previa: esto se activa cuando corramos la migración.')
  return false
}

async function recargar() {
  await cargarDatos()
  S.eventos.clear()
  await render()
}

async function cambiarEtapa(id, estado) {
  const o = S.porId.get(id)
  if (!o || o.estado === estado) return
  if (!puedeEscribir()) return
  const iA = ETAPAS.indexOf(o.estado), iB = ETAPAS.indexOf(estado)
  if (estado === 'eliminado' && !confirm(`¿Mover ${o.numero} a la papelera? Se puede restaurar.`)) return
  if (estado === 'rechazada' && !confirm(`¿Marcar ${o.numero} como rechazada?`)) return
  // Regresar a borrador/enviada una orden que ya estaba aprobada o en el taller: deja de ser venta,
  // así que se borra la fecha de aprobación para que cuente la nueva cuando el cliente vuelva a aprobar
  const iAprob = ETAPAS.indexOf('aprobada')
  const sacaDelTaller = iB >= 0 && iB < iAprob && iA >= iAprob
  let pregunta = `¿Regresar ${o.numero} a "${ETAPA[estado]}"?`
  if (sacaDelTaller) {
    pregunta += ' Sale de Producción y de Cobros hasta que el cliente la vuelva a aprobar.'
    if (o.pagado > 0.009) pregunta += `\n\nTiene ${dinero(o.pagado)} en pagos registrados. Esos pagos se quedan guardados.`
  }
  if (iA >= 0 && iB >= 0 && iB < iA && !confirm(pregunta)) return
  if (estado === 'entregado' && o.cobrable && o.saldo > 0.009 &&
      !confirm(`${o.numero} todavía tiene un saldo de ${dinero(o.saldo)}. ¿Marcarla como entregada igual?`)) return
  const cambios = { estado }
  if (sacaDelTaller) cambios.aprobada_at = null
  const { error } = await db.from('cotizaciones').update(cambios).eq('id', id)
  if (error) { toast('No se pudo cambiar la etapa: ' + error.message); return }
  await recargar()
  toast(`${o.numero}: ${ETAPA[estado]}`)
}

async function guardarPago(ev, id) {
  ev.preventDefault()
  if (!puedeEscribir()) return
  const o = S.porId.get(id)
  const monto = r2(num(document.getElementById('pago-monto').value))
  if (!(monto > 0)) { toast('Escribe un monto mayor a cero.'); return }
  if (monto > o.saldo + 0.009 && !confirm(`El monto (${dinero(monto)}) es mayor que el saldo (${dinero(o.saldo)}). ¿Guardarlo igual?`)) return
  const tipo = monto >= o.saldo - 0.009 ? 'pago_final' : o.pagado <= 0 ? 'anticipo' : 'abono'
  const btn = ev.submitter; if (btn) { btn.disabled = true; btn.textContent = 'Guardando…' }
  const { error } = await db.from('pagos').insert({
    cotizacion_id: o.id, cliente_id: o.clienteId, tipo, monto,
    metodo: document.getElementById('pago-metodo').value,
    referencia: document.getElementById('pago-ref').value.trim(), notas: ''
  })
  if (error) { toast('No se pudo guardar el pago: ' + error.message); if (btn) { btn.disabled = false; btn.textContent = 'Guardar pago' } return }
  S.pagoAbierto = false
  history.replaceState({}, '', linkOrden(o))
  await recargar()
  toast(`Pago de ${dinero(monto)} registrado en ${o.numero}`)
}

async function guardarFicha(ev, id) {
  ev.preventDefault()
  if (!puedeEscribir()) return
  const o = S.porId.get(id)
  const cambios = {
    fecha_entrega: document.getElementById('f-entrega').value || null,
    notas_produccion: document.getElementById('f-indicaciones').value.trim(),
    notas: document.getElementById('f-notas').value.trim(),
    no_cobrable: document.getElementById('f-nocobrable').checked
  }
  const { error } = await db.from('cotizaciones').update(cambios).eq('id', id)
  if (error) { toast('No se pudo guardar: ' + error.message); return }
  if (cambios.notas_produccion !== (o.notasProd || '')) {
    await db.from('orden_eventos').insert({ cotizacion_id: id, tipo: 'nota', detalle: 'Indicaciones del taller actualizadas' })
  }
  await recargar()
  toast('Ficha guardada')
}

// ── Venta web (comisión) · funciona desde ya: no depende de la migración ──
// ── PDF de la cotización (bucket privado "cotizaciones-pdf") ──
// Descarga con un enlace temporal que solo funciona con sesión del CRM. Si el PDF todavía no existe,
// le pide al cotizador que lo arme (mismo número y fecha original) y luego lo descarga.
const BUCKET_PDF = 'cotizaciones-pdf'

async function generarPdfEnServidor(numero) {
  const { data: { session } } = await db.auth.getSession()
  const r = await fetch(`${COTIZADOR_URL}/pdf/rehacer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ numero })
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `el cotizador respondió ${r.status}`)
}

async function descargarPdf(numero, btn) {
  const txt = btn?.innerHTML
  if (btn) btn.disabled = true
  const firmar = () => db.storage.from(BUCKET_PDF).createSignedUrl(`${numero}.pdf`, 120, { download: `${numero}.pdf` })
  try {
    let { data, error } = await firmar()
    if (error) {
      if (btn) btn.textContent = 'Generando PDF…'
      await generarPdfEnServidor(numero)
      ;({ data, error } = await firmar())
      if (error) throw error
    }
    const a = document.createElement('a')
    a.href = data.signedUrl
    a.rel = 'noopener'
    document.body.appendChild(a); a.click(); a.remove()
  } catch (err) {
    toast(`No se pudo obtener el PDF de ${numero}: ${err.message || err}`)
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = txt }
  }
}

// Si las prendas cambiaron después del último PDF, ofrece regenerarlo antes de descargar
async function descargarPdfOrden(id, btn) {
  const o = S.porId.get(id)
  if (!o) return
  const d = o.datos || {}
  if (d.pdfDesactualizado && d.formaPagoKey && S.modo === 'nuevo' &&
      confirm(`El PDF guardado de ${o.numero} no tiene los últimos cambios de prendas.\n\nAceptar: regenerarlo ahora y descargarlo.\nCancelar: descargar el PDF anterior.`)) {
    return regenerarPdf(id)
  }
  return descargarPdf(o.numero, btn)
}

// ── Paso 4: editar prendas con autoguardado ──
function cabPrendas(o) {
  if (S.editPrendas?.id === o.id) {
    return `<div class="acciones-fila"><span class="estado-guardado" id="estado-guardado" role="status">${esc(S.editPrendas.msg || 'Los cambios se guardan solos')}</span>
      <button type="button" class="btn btn-chico btn-tinta" onclick="terminarEdicion()">Listo</button></div>`
  }
  if (puedeEditarPrendas(o)) return `<button type="button" class="btn btn-chico" onclick="editarPrendas('${o.id}')">${I.pluma} Editar prendas</button>`
  if (esGob(o) && EDITABLE_PRENDAS.includes(o.estado)) return '<span class="estado-guardado">Gobierno: se edita en el cotizador</span>'
  return ''
}

function editarPrendas(id) {
  const o = S.porId.get(id)
  if (!o || !puedeEscribir()) return
  const items = Array.isArray(o.datos?.items) && o.datos.items.length
    ? o.datos.items.map(i => ({ descripcion: i.descripcion || i.bien || '', tallas: i.tallas || i.talla || '', cantidad: num(i.cantidad), precioUnit: num(i.precioUnit) }))
    : [{ descripcion: '', tallas: '', cantidad: 1, precioUnit: 0 }]
  S.editPrendas = { id, items, conIva: !!o.datos?.conIva, totalAntes: o.total, sinDetalle: !o.items.length, msg: '' }
  render()
}

function editorPrendas(o) {
  const e = S.editPrendas
  return `
  ${e.sinDetalle ? `<div class="aviso" role="note">${I.alerta}<span>Esta orden se registró solo con el total (${dinero(e.totalAntes)}). Al guardar prendas, el total pasa a ser la suma de las prendas.</span></div>` : ''}
  <div class="tabla-scroll"><table class="t t-items">
    <thead><tr><th>Prenda / acabado</th><th>Tallas</th><th class="der">Cant.</th><th class="der">Precio unit.</th><th class="der">Importe</th><th><span class="oculto">Quitar</span></th></tr></thead>
    <tbody id="ep-filas">${filasEditor()}</tbody>
  </table></div>
  <div class="items-pie">
    <div class="acciones-fila" style="justify-content:flex-start">
      <button type="button" class="btn btn-chico" onclick="epAgregar()">${I.mas} Agregar prenda</button>
      <label class="check"><input type="checkbox" ${e.conIva ? 'checked' : ''} onchange="epIva(this.checked)"> Con IVA (13 %)</label>
    </div>
    <div class="totales-cot" id="ep-totales">${totalesEditor()}</div>
  </div>
  <p class="nota-edicion">Se guarda solo mientras escribes y queda en el historial. El PDF no cambia hasta que lo regeneres.</p>`
}

const ICONO_QUITAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'

function filasEditor() {
  return S.editPrendas.items.map((it, i) => `<tr>
    <td><textarea class="inp inp-desc" rows="2" oninput="epCampo(${i}, 'descripcion', this.value)" aria-label="Prenda ${i + 1}">${esc(it.descripcion)}</textarea></td>
    <td><input type="text" class="inp inp-tallas" value="${esc(it.tallas)}" oninput="epCampo(${i}, 'tallas', this.value)" placeholder="Opcional" aria-label="Tallas"></td>
    <td class="der"><input type="number" class="inp inp-num" value="${it.cantidad}" min="0" step="1" oninput="epCampo(${i}, 'cantidad', this.value)" aria-label="Cantidad"></td>
    <td class="der"><input type="number" class="inp inp-num" value="${it.precioUnit}" min="0" step="0.01" oninput="epCampo(${i}, 'precioUnit', this.value)" aria-label="Precio unitario"></td>
    <td class="der num" id="ep-imp-${i}">${dinero(num(it.cantidad) * num(it.precioUnit))}</td>
    <td class="der"><button type="button" class="btn-icono btn-peligro" onclick="epQuitar(${i})" aria-label="Quitar prenda ${i + 1}" ${S.editPrendas.items.length < 2 ? 'disabled' : ''}>${ICONO_QUITAR}</button></td>
  </tr>`).join('')
}

function calculoEditor() {
  const e = S.editPrendas
  const subtotal = e.items.reduce((s, i) => s + num(i.cantidad) * num(i.precioUnit), 0)
  const iva = e.conIva ? subtotal * 0.13 : 0
  return { subtotal, iva, total: subtotal + iva }
}

function totalesEditor() {
  const { subtotal, iva, total } = calculoEditor()
  const o = S.porId.get(S.editPrendas.id)
  const pasa = o && o.pagado > total + 0.009
  return `<span>Subtotal <strong>${dinero(subtotal)}</strong></span>
    <span>IVA <strong>${S.editPrendas.conIva ? dinero(iva) : '·'}</strong></span>
    <span class="total-grande">Total <strong>${dinero(total)}</strong></span>
    ${Math.abs(total - S.editPrendas.totalAntes) > 0.009 ? `<span>Antes ${dinero(S.editPrendas.totalAntes)}</span>` : ''}
    ${pasa ? `<span class="txt-rojo">Ya pagó ${dinero(o.pagado)}, más que el nuevo total</span>` : ''}`
}

function epCampo(i, campo, valor) {
  S.editPrendas.items[i][campo] = campo === 'cantidad' || campo === 'precioUnit' ? num(valor) : valor
  const it = S.editPrendas.items[i]
  const celda = document.getElementById('ep-imp-' + i)
  if (celda) celda.textContent = dinero(num(it.cantidad) * num(it.precioUnit))
  document.getElementById('ep-totales').innerHTML = totalesEditor()
  programarGuardado()
}
function epIva(si) { S.editPrendas.conIva = si; document.getElementById('ep-totales').innerHTML = totalesEditor(); programarGuardado() }
function epAgregar() {
  S.editPrendas.items.push({ descripcion: '', tallas: '', cantidad: 1, precioUnit: 0 })
  document.getElementById('ep-filas').innerHTML = filasEditor()
  document.getElementById('ep-totales').innerHTML = totalesEditor()
  document.querySelector('#ep-filas tr:last-child textarea')?.focus()
  programarGuardado()
}
function epQuitar(i) {
  if (S.editPrendas.items.length < 2) return
  S.editPrendas.items.splice(i, 1)
  document.getElementById('ep-filas').innerHTML = filasEditor()
  document.getElementById('ep-totales').innerHTML = totalesEditor()
  programarGuardado()
}

function pintarEstado(msg, error) {
  if (S.editPrendas) S.editPrendas.msg = msg
  const el = document.getElementById('estado-guardado')
  if (el) { el.textContent = msg; el.classList.toggle('txt-rojo', !!error) }
}

function programarGuardado() {
  const e = S.editPrendas
  e.sucio = true
  pintarEstado('Guardando…')
  clearTimeout(e.timer)
  e.timer = setTimeout(guardarPrendas, 800)
}

// Guarda en la orden: datos.items/subtotal/iva/conIva y el total (el trigger actualiza el espejo en pedidos).
// Los guardados van de uno en uno; si llegan cambios mientras guarda, guarda otra vez al terminar.
async function guardarPrendas() {
  const e = S.editPrendas
  if (!e) return
  clearTimeout(e.timer)
  if (e.enCurso) { e.otraVez = true; return e.enCurso }
  if (!e.items.some(i => num(i.cantidad) > 0)) { pintarEstado('Pon al menos una prenda con cantidad para guardar', true); return false }
  e.sucio = false
  const o = S.porId.get(e.id)
  const items = e.items.map(i => ({ descripcion: i.descripcion || '', tallas: i.tallas || '', cantidad: num(i.cantidad), precioUnit: num(i.precioUnit), total: num(i.cantidad) * num(i.precioUnit) }))
  const { subtotal, iva, total } = calculoEditor()
  const datos = { ...(o.datos || {}), items, subtotal, iva, conIva: e.conIva, pdfDesactualizado: true }
  e.enCurso = (async () => {
    const { error } = await db.from('cotizaciones').update({ datos, total }).eq('id', e.id)
    if (error) { e.sucio = true; pintarEstado('No se pudo guardar: ' + error.message, true); return false }
    o.datos = datos
    if (!e.eventoHecho) {
      e.eventoHecho = true
      await db.from('orden_eventos').insert({ cotizacion_id: e.id, tipo: 'edicion', detalle: `Prendas editadas (total anterior ${dinero(e.totalAntes)})` })
    }
    return true
  })()
  const ok = await e.enCurso
  e.enCurso = null
  if (ok && (e.otraVez || e.sucio)) { e.otraVez = false; return guardarPrendas() }
  if (ok) pintarEstado('Cambios guardados')
  return ok
}

async function terminarEdicion() {
  const e = S.editPrendas
  if (!e) return
  if (e.enCurso) await e.enCurso
  if (e.sucio && (await guardarPrendas()) === false) return
  S.editPrendas = null
  await recargar()
  if (e.eventoHecho) toast('Prendas guardadas. Regenera el PDF antes de enviarlo.')
}

window.addEventListener('beforeunload', ev => {
  const e = S.editPrendas
  if (e && (e.sucio || e.enCurso)) { ev.preventDefault(); ev.returnValue = '' }
})

// Regenera el PDF con el cotizador (mismo número) y lo descarga
async function regenerarPdf(id) {
  const o = S.porId.get(id)
  const d = o?.datos || {}
  if (!o || !puedeEscribir()) return
  if (!d.formaPagoKey) { toast('Esta orden no tiene forma de pago guardada. Regenérala desde la ficha del cliente con Editar.'); return }
  const btn = document.getElementById('btn-regenerar')
  if (btn) { btn.disabled = true; btn.textContent = 'Generando PDF…' }
  try {
    const { data: { session } } = await db.auth.getSession()
    const resp = await fetch(`${COTIZADOR_URL}/actualizar`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({
        numero: o.numero, cliente: d.cliente || nombreCliente(o), contacto: d.contacto || '',
        items: d.items || [], formaPago: d.formaPagoKey, entrega: d.entrega || '30 días', validez: d.validez || '15 días',
        conIva: !!d.conIva, conBanco: !!d.conBanco, conFirma: !!d.conFirma
      })
    })
    const r = await resp.json()
    if (!resp.ok) throw new Error(r.error || 'el cotizador no respondió bien')
    // /actualizar reescribe "datos" completo: devolver las marcas propias del CRM (origenWeb, etc.)
    const extras = Object.fromEntries(Object.entries(d).filter(([k]) => !CAMPOS_COTIZADOR.includes(k)))
    if (Object.keys(extras).length) {
      const { data: fila } = await db.from('cotizaciones').select('datos').eq('id', id).single()
      await db.from('cotizaciones').update({ datos: { ...(fila?.datos || {}), ...extras } }).eq('id', id)
    }
    await db.from('orden_eventos').insert({ cotizacion_id: id, tipo: 'edicion', detalle: 'PDF regenerado' })
    if (r.pdfBase64) {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdfBase64), c => c.charCodeAt(0))], { type: 'application/pdf' }))
      a.download = `${o.numero}.pdf`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    }
    await recargar()
    toast(`PDF de ${o.numero} regenerado y descargado`)
  } catch (err) {
    toast('No se pudo regenerar el PDF: ' + err.message)
    if (btn) { btn.disabled = false; btn.textContent = 'Regenerar PDF' }
  }
}

async function marcarWeb(id) {
  const o = S.porId.get(id)
  if (!o || o.miVenta) return
  const avisos = []
  if (String(o.creada) < INICIO_COMISION) avisos.push(`${o.numero} es de antes del 15-sep-2026.`)
  const previas = S.ordenes.filter(x => o.clienteId && x.clienteId === o.clienteId && x.id !== o.id &&
    COBRABLE.includes(x.estado) && String(x.aprobadaAt || x.creada) < INICIO_COMISION)
  if (previas.length) avisos.push(`${nombreCliente(o)} ya compraba antes del 15-sep (${previas.length} ${previas.length === 1 ? 'pedido' : 'pedidos'}): podría ser cartera del taller.`)
  if (avisos.length && !confirm(avisos.join('\n') + '\n\n¿Marcarla igual como venta tuya?')) return
  const { error } = await db.from('mis_ventas').insert({ cotizacion_id: o.id, comision_pct: COMISION_PCT })
  if (error && error.code !== '23505') { toast('No se pudo guardar: ' + error.message); return }
  await cargarMisVentas()
  render()
  toast(`${o.numero} marcada como venta web`)
}

async function desmarcarWeb(id) {
  const o = S.porId.get(id)
  if (!o?.miVenta) return
  const extra = o.miVenta.pagada ? '\n\nOjo: esa comisión ya está marcada como pagada en Mis Ventas.' : ''
  if (!confirm(`¿Quitar ${o.numero} de tus ventas web? La orden sigue igual.${extra}`)) return
  const { error } = await db.from('mis_ventas').delete().eq('id', o.miVenta.id)
  if (error) { toast('No se pudo quitar: ' + error.message); return }
  await cargarMisVentas()
  render()
  toast(`${o.numero} ya no cuenta como venta web`)
}

// ── Aviso flotante ──
let toastTimer = null
function toast(msg) {
  let t = document.getElementById('toast')
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t) }
  t.textContent = msg
  t.classList.add('ver')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('ver'), 3200)
}

// ── Arranque ──
async function iniciar() {
  const session = await requireAuth()
  if (!session) return
  const email = session.user?.email || ''
  const nombre = session.user?.user_metadata?.nombre || email.split('@')[0]
  document.getElementById('usuario-nombre').textContent = nombre
  document.getElementById('avatar').textContent = (nombre.replace(/[^a-zA-ZÁÉÍÓÚÑáéíóúñ ]/g, '').split(/\s+/).map(x => x[0]).join('').slice(0, 2) || 'BC').toUpperCase()

  try {
    await cargarDatos()
  } catch (err) {
    console.error(err)
    document.getElementById('app').innerHTML = `<div class="vacio"><strong>No se pudieron cargar las órdenes.</strong>${esc(err.message || err)}<br><br><button class="btn" onclick="location.reload()">Reintentar</button></div>`
    return
  }
  if (S.modo === 'vista_previa') {
    const aviso = document.getElementById('aviso-modo')
    aviso.className = 'aviso-modo'
    aviso.innerHTML = '<strong>Vista previa con tus datos reales.</strong> Etapas, pagos y fichas se activan cuando corramos la migración. La marca de venta web ya se guarda.'
  }
  window.addEventListener('popstate', () => { S.pagoAbierto = new URLSearchParams(location.search).get('pago') === '1'; render() })
  S.pagoAbierto = new URLSearchParams(location.search).get('pago') === '1'
  render()
}

iniciar()
