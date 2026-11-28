// ── Utilidades compartidas de Resumen, Clientes y Ficha del cliente ──
// (ordenes.js y comisiones.js tienen las suyas; no cargar este archivo junto a ellos)

const ETAPA = {
  borrador: 'Borrador', enviada: 'Enviada', aprobada: 'Aprobada', en_produccion: 'En producción',
  listo: 'Listo', entregado: 'Entregado', rechazada: 'Rechazada', eliminado: 'Papelera'
}
const EN_TALLER = ['aprobada', 'en_produccion', 'listo']
const COBRABLE = ['aprobada', 'en_produccion', 'listo', 'entregado']
const COTIZADOR_URL = 'https://cotizador-both-company-production.up.railway.app'
const DIAS_DORMIDO = 90

const svg = (d, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const I = {
  orden: svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 12h6M10 16h4"/>'),
  produccion: svg('<path d="M3 21V10l5 3v-3l5 3V6l8 4v11z"/><path d="M7 17h2M12 17h2M17 17h1"/>'),
  clientes: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20c-.5-2.6-1.9-4.3-3.8-5"/>'),
  buscar: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 2),
  mas: svg('<path d="M12 5v14M5 12h14"/>', 2.2),
  izq: svg('<path d="M15 6l-6 6 6 6"/>', 2),
  der: svg('<path d="M9 6l6 6-6 6"/>', 2),
  alerta: svg('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>'),
  reloj: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  descarga: svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>'),
  pluma: svg('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>'),
  dolar: svg('<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.2 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.5 0-2.6-.6-3.1-1.6M12 6.5v11"/>'),
  billetera: svg('<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z"/><path d="M4 7l11-3v3"/><path d="M15.5 13.5h2"/>'),
  unir: svg('<path d="M6 4v5a4 4 0 0 0 4 4h8"/><path d="M15 9l4 4-4 4"/><path d="M6 20v-3"/>'),
  basura: svg('<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
  whatsapp: svg('<path d="M3.5 20.5l1.3-4A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 8.5c0 3.5 2.5 6.5 6.5 6.5l1-1.6-2-1-1 .9c-1.2-.5-2.3-1.6-2.8-2.8l.9-1-1-2z"/>'),
  clip: svg('<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>'),
  cerrar: svg('<path d="M6 6l12 12M18 6L6 18"/>', 2),
  tendencia: svg('<path d="M4 19h16"/><path d="M7 15l4-4 3 3 5-6"/><path d="M15 8h4v4"/>')
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }
const r2 = n => Math.round(n * 100) / 100
const dinero = n => '$' + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dineroCorto = n => '$' + Math.round(num(n)).toLocaleString('en-US')
const sinAcentos = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const agrupar = (lista, clave) => lista.reduce((m, x) => ((m[x[clave]] ||= []).push(x), m), {})
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const fecha = iso => iso ? new Date(iso).toLocaleDateString('es-SV', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '') : '—'
const diasDesde = iso => iso ? Math.floor((Date.now() - new Date(iso)) / 86400000) : null
const hace = iso => {
  const d = diasDesde(iso)
  if (d === null) return ''
  if (d <= 0) return 'hoy'
  if (d === 1) return 'ayer'
  if (d < 45) return `hace ${d} días`
  if (d < 365) return `hace ${Math.round(d / 30)} meses`
  const a = Math.floor(d / 365)
  return a === 1 ? 'hace más de un año' : `hace ${a} años`
}
const claveMes = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const nombreMes = (d, largo) => {
  const t = d.toLocaleDateString('es-SV', { month: largo ? 'long' : 'short' }).replace('.', '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}
const nombreCli = c => c?.nombre || c?.empresa || 'Sin nombre'
const iniciales = s => String(s || '').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '··'

// Enlace de WhatsApp: 8 dígitos = número de El Salvador
function waLink(tel) {
  let d = String(tel || '').replace(/\D/g, '')
  if (d.length === 8) d = '503' + d
  return d.length >= 10 ? `https://wa.me/${d}` : null
}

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

// El cotizador a veces guarda en "contacto" a quien vende (Juan Ramón o Carlos): eso no es contacto del cliente
const VENDEDORES = ['juan ramon caballero', 'carlos caballero']
const contactoReal = s => { const t = String(s || '').trim(); return t && !VENDEDORES.includes(sinAcentos(t).replace(/\s+/g, ' ')) ? t : '' }

// Órdenes de v_ordenes con las mismas reglas de cobro que la mesa de Órdenes
const COLS_ORDEN = 'id,numero,cliente_id,cliente_nombre,cliente_empresa,estado,total,pagado,saldo,no_cobrable,created_at,aprobada_at,entregada_at'
function normOrden(f) {
  const noCobrable = !!f.no_cobrable
  const compra = COBRABLE.includes(f.estado) && !noCobrable
  const saldo = num(f.saldo) > 0.0099 ? r2(num(f.saldo)) : 0
  return {
    id: f.id, numero: f.numero, clienteId: f.cliente_id,
    cliente: f.cliente_nombre || f.cliente_empresa || f.datos?.cliente || 'Sin cliente',
    estado: f.estado, total: num(f.total), pagado: num(f.pagado), saldo, noCobrable, compra,
    saldoCobrable: compra ? saldo : 0,
    creada: f.created_at, fechaVenta: f.aprobada_at || f.created_at, entregadaAt: f.entregada_at,
    pdfUrl: f.pdf_url || null, datos: f.datos || null, contacto: contactoReal(f.contacto || f.datos?.contacto),
    fechaEntrega: f.fecha_entrega || null, plazo: f.plazo || f.datos?.entrega || ''
  }
}
async function cargarOrdenes(columnas = COLS_ORDEN, filtro = q => q) {
  const filas = await traerTodo(() => filtro(db.from('v_ordenes').select(columnas)).order('created_at', { ascending: false }))
  return filas.map(normOrden)
}

// Resumen de compras por cliente: órdenes vendidas, monto, última compra, saldo
function comprasPorCliente(ordenes) {
  const m = new Map()
  for (const o of ordenes) {
    if (!o.clienteId) continue
    const r = m.get(o.clienteId) || { compras: 0, comprado: 0, ultima: null, saldo: 0, cotizaciones: 0, abiertas: 0, montoAbierto: 0, contacto: '' }
    if (!r.contacto && o.contacto) r.contacto = o.contacto   // las órdenes vienen de la más nueva a la más vieja
    if (o.estado !== 'eliminado') r.cotizaciones++
    if (o.compra) {
      r.compras++
      r.comprado += o.total
      r.saldo += o.saldoCobrable
      if (!r.ultima || o.fechaVenta > r.ultima) r.ultima = o.fechaVenta
    }
    if (o.estado === 'enviada' || o.estado === 'borrador') { r.abiertas++; r.montoAbierto += o.total }
    m.set(o.clienteId, r)
  }
  return m
}

// Fecha de entrega: la de la ficha de taller o, si no hay, aprobación + plazo de la cotización
// (misma regla que Producción en ordenes.js)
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
function fechaEntrega(o) {
  if (o.fechaEntrega) { const [y, m, d] = String(o.fechaEntrega).slice(0, 10).split('-').map(Number); return { fecha: new Date(y, m - 1, d), aprox: false } }
  if (!EN_TALLER.includes(o.estado)) return null
  const dias = plazoDias(o.plazo)
  if (!dias) return null
  const f = new Date(o.fechaVenta); f.setHours(0, 0, 0, 0); f.setDate(f.getDate() + dias)
  return { fecha: f, aprox: true }
}

// Solicitudes de "captura rápida" del cotizador: no traen nombre, se muestran por teléfono
const esCaptura = l => /^\(captura/i.test(l?.nombre || '')
const nombreLead = l => esCaptura(l) ? (l.telefono ? `Tel. ${l.telefono}` : 'Captura rápida') : (l?.nombre || 'Sin nombre')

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

const pildoraEtapa = estado => `<span class="etapa etapa-${esc(estado)}">${esc(ETAPA[estado] || estado)}</span>`
const linkOrden = id => `ordenes.html?id=${encodeURIComponent(id)}`

let toastTimer
function toast(msg) {
  let t = document.getElementById('toast')
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t) }
  t.textContent = msg
  t.classList.add('ver')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('ver'), 3200)
}

function errorCarga(err, que) {
  console.error(err)
  document.getElementById('app').innerHTML = `<div class="vacio"><strong>No se pudo cargar ${que}.</strong>${esc(err?.message || err)}<br><br><button class="btn" onclick="location.reload()">Reintentar</button></div>`
}
