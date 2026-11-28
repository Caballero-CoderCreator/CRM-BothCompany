// ── CRM Both · Mis comisiones ──
// Antes vivía en Desktop/Mis Ventas - Comision.html. Misma lógica, ahora dentro del CRM
// para que comparta el login y forme parte de la app instalada.
// Usa `db` (config.js) y requireAuth/logout (auth.js).

const PCT = 8.75             // % sobre la venta neta (sin IVA)
const META_MES = 1000        // meta de comisión mensual
const INICIO = '2026-09-15'  // desde esta fecha cuentan los clientes de Carlos
const IVA = 1.13

const COT_SELECT = 'id,numero,estado,total,cobrado_previo,created_at,cliente_id,con_iva:datos->conIva,' +
  'clientes(nombre,empresa),pedidos(id,numero,estado,total,created_at,pagos(monto))'

const ETIQUETA = { cotizada: 'Cotizada', vendida: 'Vendida', cobrada: 'Cobrada', caida: 'Caída' }
const CLASE = { cotizada: 'etapa-enviada', vendida: 'etapa-en_produccion', cobrada: 'etapa-aprobada', caida: 'etapa-rechazada' }

let ventas = []
let sugeridas = []

const $ = id => document.getElementById(id)
const dinero = n => '$' + (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const fecha = iso => iso ? new Date(iso).toLocaleDateString('es-SV', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const claveMes = iso => iso.slice(0, 7)
const nombreMes = clave => {
  const [y, m] = clave.split('-').map(Number)
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-SV', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
const mesActual = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

// "424" -> COT-424, "44" -> COT-044, "cot 424" -> COT-424, "cot-gob-12" -> COT-GOB-012
function normalizarCot(txt) {
  const t = txt.trim().toUpperCase().replace(/\s+/g, '-')
  let m = t.match(/^(?:COT-?)?(\d+)$/)
  if (m) return 'COT-' + m[1].padStart(3, '0')
  m = t.match(/^(?:COT-)?GOB-?(\d+)$/)
  if (m) return 'COT-GOB-' + m[1].padStart(3, '0')
  return t
}

// Montos y estado en vivo de la cotización, su pedido y sus pagos
function calcular(cot, pct) {
  const ped = (cot.pedidos || []).find(p => p.estado !== 'eliminado') || null
  const bruto = Number(ped ? ped.total : cot.total) || 0
  const neto = bruto / (cot.con_iva ? IVA : 1)
  // Igual que v_ordenes: pagos registrados + lo cobrado antes del CRM nuevo (cobrado_previo)
  const pagadoCliente = ped ? (ped.pagos || []).reduce((s, p) => s + Number(p.monto || 0), 0) + Number(cot.cobrado_previo || 0) : 0

  let estado
  if (ped?.estado === 'no_cobrable' || (!ped && ['eliminado', 'rechazada'].includes(cot.estado))) estado = 'caida'
  else if (ped && (ped.estado === 'pagado' || pagadoCliente >= bruto - 0.01)) estado = 'cobrada'
  else if (ped || cot.estado === 'aprobada') estado = 'vendida'
  else estado = 'cotizada'

  return {
    cot, ped, bruto, neto, pct, pagadoCliente, estado,
    comision: estado === 'caida' ? 0 : neto * pct / 100,
    fecha: ped ? ped.created_at : cot.created_at,
    cliente: cot.clientes?.empresa || cot.clientes?.nombre || 'Sin cliente'
  }
}

const ganada = v => v.estado === 'vendida' || v.estado === 'cobrada'

async function cargar() {
  mostrarMsg('')
  const { data, error } = await db.from('mis_ventas')
    .select(`id,comision_pct,comision_pagada,comision_pagada_at,created_at,cotizaciones(${COT_SELECT})`)
  if (error) {
    const falta = error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message)
    $('banner-tabla').hidden = !falta
    if (!falta) mostrarMsg('No se pudo leer: ' + error.message, 'err')
    return
  }
  $('banner-tabla').hidden = true

  ventas = data.filter(r => r.cotizaciones).map(r => ({
    ...calcular(r.cotizaciones, Number(r.comision_pct)),
    id: r.id, comisionPagada: r.comision_pagada
  })).sort((a, b) => b.fecha.localeCompare(a.fecha))

  await cargarSugeridas()
  llenarFiltroMes()
  render()
}

// Otras cotizaciones (desde INICIO) de clientes que ya son tuyos y que no están en la lista
async function cargarSugeridas() {
  const clientes = [...new Set(ventas.map(v => v.cot.cliente_id).filter(Boolean))]
  sugeridas = []
  if (!clientes.length) return
  const ya = new Set(ventas.map(v => v.cot.id))
  const { data, error } = await db.from('cotizaciones').select(COT_SELECT)
    .in('cliente_id', clientes)
    .gte('created_at', INICIO)
    .not('estado', 'in', '(eliminado,rechazada)')
    .order('created_at', { ascending: false })
  if (error) { console.error(error); return }
  sugeridas = data.filter(c => !ya.has(c.id)).map(c => calcular(c, PCT))
}

function llenarFiltroMes() {
  const sel = $('filtro-mes')
  const previo = sel.value || mesActual()
  const meses = new Set([mesActual(), ...ventas.map(v => claveMes(v.fecha))])
  const orden = [...meses].sort().reverse()
  sel.innerHTML = orden.map(m => `<option value="${m}">${nombreMes(m)}</option>`).join('') +
    '<option value="todo">Todo el historial</option>'
  sel.value = [...orden, 'todo'].includes(previo) ? previo : mesActual()
}

function render() {
  const mes = $('filtro-mes').value
  const delPeriodo = mes === 'todo' ? ventas : ventas.filter(v => claveMes(v.fecha) === mes)
  const etiquetaPeriodo = mes === 'todo' ? 'total' : 'del mes'

  const ganadas = delPeriodo.filter(ganada)
  const comMes = ganadas.reduce((s, v) => s + v.comision, 0)
  const netoMes = ganadas.reduce((s, v) => s + v.neto, 0)
  $('kpi-com-lbl').textContent = `Tu comisión ${etiquetaPeriodo}`
  $('kpi-com').textContent = dinero(comMes)
  if (mes === 'todo') {
    $('kpi-barra').hidden = true
    $('kpi-com-note').textContent = plural(ganadas.length, 'pedido cerrado', 'pedidos cerrados')
  } else {
    $('kpi-barra').hidden = false
    $('kpi-bar').style.width = Math.min(100, comMes / META_MES * 100) + '%'
    const falta = META_MES - comMes
    $('kpi-com-note').textContent = falta > 0
      ? `Meta ${dinero(META_MES)}: faltan ${dinero(falta)} (${dinero(falta / (PCT / 100))} en ventas)`
      : `Meta ${dinero(META_MES)} cumplida`
  }
  $('kpi-ventas-lbl').textContent = `Ventas netas ${etiquetaPeriodo}`
  $('kpi-ventas').textContent = dinero(netoMes)
  $('kpi-ventas-note').textContent = `${plural(ganadas.length, 'pedido', 'pedidos')}, sin IVA`

  // Te deben: todo el historial, comisión ganada que aún no está marcada como pagada
  const debidas = ventas.filter(v => ganada(v) && !v.comisionPagada)
  const listas = debidas.filter(v => v.estado === 'cobrada')
  $('kpi-deben').textContent = dinero(debidas.reduce((s, v) => s + v.comision, 0))
  $('kpi-deben-note').textContent = `${dinero(listas.reduce((s, v) => s + v.comision, 0))} ya cobrado al cliente`

  const abiertas = [...ventas.filter(v => v.estado === 'cotizada'), ...sugeridas.filter(v => v.estado === 'cotizada')]
  $('kpi-pipe').textContent = dinero(abiertas.reduce((s, v) => s + v.comision, 0))
  $('kpi-pipe-note').textContent = `${plural(abiertas.length, 'cotización abierta', 'cotizaciones abiertas')}, ${dinero(abiertas.reduce((s, v) => s + v.neto, 0))} netos`

  const nClientes = new Set(ventas.map(v => v.cot.cliente_id)).size
  $('resumen-sub').innerHTML = `<span>${plural(ventas.length, 'cotización tuya', 'cotizaciones tuyas')}</span><span class="sep"></span>` +
    `<span>${plural(nClientes, 'cliente', 'clientes')}</span><span class="sep"></span><span>${PCT} % sobre venta sin IVA</span>`

  $('titulo-lista').textContent = mes === 'todo' ? 'Mis ventas · todo' : `Mis ventas · ${nombreMes(mes)}`
  $('tabla-ventas').innerHTML = delPeriodo.length ? delPeriodo.map(filaVenta).join('')
    : `<tr><td colspan="10" class="vacio"><strong>Sin ventas en este periodo.</strong>Agrega una con el número de COT.</td></tr>`

  $('panel-sugeridas').hidden = !sugeridas.length
  $('conteo-sug').textContent = sugeridas.length
  $('tabla-sugeridas').innerHTML = sugeridas.map(filaSugerida).join('')
}

const pildora = estado => `<span class="etapa ${CLASE[estado]}">${ETIQUETA[estado]}</span>`
const linkOrden = cot => `<a class="cli-nombre" href="ordenes.html?id=${encodeURIComponent(cot.id)}">${esc(cot.numero)}</a>`

function filaVenta(v) {
  const pago = v.ped
    ? `${dinero(v.pagadoCliente)} <span class="cli-meta">/ ${dinero(v.bruto)}</span>`
    : '<span class="saldo-cero">sin pedido</span>'
  const chk = ganada(v)
    ? `<label class="check-com"><input type="checkbox" data-pagada="${v.id}" ${v.comisionPagada ? 'checked' : ''}> ${v.comisionPagada ? 'Sí' : 'No'}</label>`
    : '<span class="saldo-cero">—</span>'
  return `<tr class="${v.estado === 'caida' ? 'fila-caida' : ''}">
    <td>${linkOrden(v.cot)}${v.ped ? `<div class="cli-meta">${esc(v.ped.numero)}</div>` : ''}</td>
    <td class="col-cli">${esc(v.cliente)}</td>
    <td class="num">${fecha(v.fecha)}</td>
    <td>${pildora(v.estado)}</td>
    <td class="der num">${dinero(v.neto)}</td>
    <td class="der num">${v.pct}%</td>
    <td class="der num"><b>${dinero(v.comision)}</b></td>
    <td class="der num">${pago}</td>
    <td>${chk}</td>
    <td class="der"><button type="button" class="btn-texto btn-peligro" data-quitar="${v.id}" title="Quitar de mi lista">Quitar</button></td>
  </tr>`
}

function filaSugerida(v) {
  return `<tr>
    <td>${linkOrden(v.cot)}</td>
    <td class="col-cli">${esc(v.cliente)}</td>
    <td class="num">${fecha(v.cot.created_at)}</td>
    <td>${pildora(v.estado)}</td>
    <td class="der num">${dinero(v.neto)}</td>
    <td class="der num">${dinero(v.comision)}</td>
    <td class="der"><button type="button" class="btn btn-chico" data-sugerida="${esc(v.cot.numero)}">Agregar</button></td>
  </tr>`
}

function mostrarMsg(texto, tipo) {
  const el = $('add-msg')
  el.textContent = texto
  el.className = 'msg-com ' + (tipo || '')
}

async function agregar(raw, preguntar = true) {
  const numero = normalizarCot(raw)
  const { data: cot, error } = await db.from('cotizaciones')
    .select('id,numero,created_at,cliente_id,clientes(nombre,empresa)')
    .eq('numero', numero).maybeSingle()
  if (error) return mostrarMsg('Error buscando ' + numero + ': ' + error.message, 'err')
  if (!cot) return mostrarMsg(`${numero} no existe en el CRM.`, 'err')
  if (ventas.some(v => v.cot.id === cot.id)) return mostrarMsg(`${numero} ya está en tu lista.`, 'err')

  if (preguntar) {
    const nombre = cot.clientes?.empresa || cot.clientes?.nombre || 'Este cliente'
    const avisos = []
    if (cot.created_at < INICIO) avisos.push(`${numero} es de antes del 15-sep-2026.`)
    const { count } = await db.from('pedidos').select('id', { count: 'exact', head: true })
      .eq('cliente_id', cot.cliente_id).lt('created_at', INICIO).neq('estado', 'eliminado')
    if (count) avisos.push(`${nombre} ya compraba antes del 15-sep (${plural(count, 'pedido', 'pedidos')}): podría ser cartera del taller.`)
    if (avisos.length && !confirm(avisos.join('\n') + '\n\n¿Agregarla igual como venta tuya?')) return mostrarMsg('')
  }

  const { error: errIns } = await db.from('mis_ventas').insert({ cotizacion_id: cot.id, comision_pct: PCT })
  if (errIns) return mostrarMsg(errIns.code === '23505' ? `${numero} ya está en tu lista.` : 'No se pudo guardar: ' + errIns.message, 'err')
  $('cot-input').value = ''
  await cargar()
  mostrarMsg(`${numero} agregada.`, 'ok')
}

$('form-add').addEventListener('submit', async e => {
  e.preventDefault()
  $('btn-add').disabled = true
  try { await agregar($('cot-input').value) } finally { $('btn-add').disabled = false }
})

document.addEventListener('click', async e => {
  const btn = e.target.closest('button')
  if (!btn) return
  const quitar = btn.dataset.quitar
  const sug = btn.dataset.sugerida
  if (quitar) {
    const v = ventas.find(x => x.id === quitar)
    if (!confirm(`¿Quitar ${v.cot.numero} de tus ventas? (La cotización sigue en el CRM.)`)) return
    const { error } = await db.from('mis_ventas').delete().eq('id', quitar)
    if (error) return mostrarMsg('No se pudo quitar: ' + error.message, 'err')
    await cargar()
  } else if (sug) {
    btn.disabled = true
    await agregar(sug, false)
  }
})

document.addEventListener('change', async e => {
  const id = e.target.dataset.pagada
  if (id) {
    const si = e.target.checked
    const { error } = await db.from('mis_ventas')
      .update({ comision_pagada: si, comision_pagada_at: si ? new Date().toISOString() : null }).eq('id', id)
    if (error) { e.target.checked = !si; return mostrarMsg('No se pudo guardar: ' + error.message, 'err') }
    ventas.find(v => v.id === id).comisionPagada = si
    render()
  } else if (e.target.id === 'filtro-mes') render()
})

$('btn-recargar').addEventListener('click', async () => {
  $('btn-recargar').disabled = true
  try { await cargar() } finally { $('btn-recargar').disabled = false }
})

async function iniciar() {
  const session = await requireAuth()
  if (!session) return
  const email = session.user?.email || ''
  const nombre = session.user?.user_metadata?.nombre || email.split('@')[0]
  $('usuario-nombre').textContent = nombre
  $('avatar').textContent = (nombre.replace(/[^a-zA-ZÁÉÍÓÚÑáéíóúñ ]/g, '').split(/\s+/).map(x => x[0]).join('').slice(0, 2) || 'BC').toUpperCase()
  await cargar()
}

iniciar()
