// ── SOLICITUDES · formularios que llegan de la web (tabla leads) ──
// Estados: nuevo → contactado → cotizado → ganado / perdido.

const ESTADOS = ['nuevo', 'contactado', 'cotizado', 'ganado', 'perdido']
const ESTADO_TXT = { nuevo: 'Nueva', contactado: 'Contactada', cotizado: 'Cotizada', ganado: 'Ganada', perdido: 'Perdida' }
const FILTROS = [['todos', 'Todas'], ['nuevo', 'Nuevas'], ['contactado', 'Contactadas'], ['cotizado', 'Cotizadas'], ['ganado', 'Ganadas'], ['perdido', 'Perdidas']]
const L = { leads: [], clientes: [], filtro: 'todos', q: '' }

const digitos = t => String(t || '').replace(/\D/g, '')
const normNombre = n => sinAcentos(n).replace(/[.,;:'"()\-]/g, ' ').replace(/\s+/g, ' ').trim()
  .replace(/\s*(s\s?a\s+de\s+c\s?v|sa\s+de\s+cv|s\s?a|de\s+c\s?v|de\s+r\s?l|cv|ltda|inc)$/i, '').trim()
const fechaHora = iso => {
  const d = new Date(iso)
  return `${d.toLocaleDateString('es-SV', { day: 'numeric', month: 'short' }).replace('.', '')} · ${d.toLocaleTimeString('es-SV', { hour: 'numeric', minute: '2-digit' })}`
}

// Cliente que ya existe con el mismo teléfono o el mismo nombre (sin mayúsculas, acentos ni S.A. de C.V.)
function clienteExistente(l) {
  const tel = digitos(l.telefono).slice(-8)
  const nombres = [l.nombre, l.empresa].filter(Boolean).map(normNombre)
  return L.clientes.find(c => (tel.length === 8 && digitos(c.telefono).slice(-8) === tel)) ||
    L.clientes.find(c => nombres.includes(normNombre(c.nombre)) || (c.empresa && nombres.includes(normNombre(c.empresa))))
}

async function cargar() {
  const [leads, clientes] = await Promise.all([
    traerTodo(() => db.from('leads').select('*').order('created_at', { ascending: false })),
    traerTodo(() => db.from('clientes').select('id,nombre,empresa,telefono'))
  ])
  L.leads = leads
  L.clientes = clientes
  render()
}

function render() {
  const cuenta = k => k === 'todos' ? L.leads.length : L.leads.filter(l => l.estado === k).length
  const mes = claveMes(new Date())
  const delMes = L.leads.filter(l => claveMes(new Date(l.created_at)) === mes)
  const cerradas = cuenta('ganado') + cuenta('perdido')
  const tasa = cerradas ? Math.round(cuenta('ganado') / cerradas * 100) : 0
  const nuevas = L.leads.filter(l => l.estado === 'nuevo')
  const masVieja = nuevas.length ? nuevas[nuevas.length - 1].created_at : null

  document.getElementById('app').innerHTML = `
  <div class="cabeza">
    <div>
      <p class="ceja">Formulario de la web y cotizador</p>
      <h1 class="titulo">Solicitudes</h1>
      <div class="sub-cabeza"><span>${plural(cuenta('nuevo'), 'sin atender', 'sin atender')}</span><span class="sep"></span><span>${plural(L.leads.length, 'solicitud en total', 'solicitudes en total')}</span></div>
    </div>
    <div class="cabeza-acciones">
      <button type="button" class="btn" onclick="exportarCSV()">${I.descarga} Exportar</button>
    </div>
  </div>

  <div class="kpis">
    <button type="button" class="kpi kpi-oscuro" onclick="filtrar('nuevo')">
      <span class="kpi-label">${I.reloj} Sin atender</span>
      <span class="kpi-valor num">${nuevas.length}</span>
      <span class="kpi-nota">${masVieja ? `La más antigua llegó ${hace(masVieja)}` : 'Todo atendido'}</span>
    </button>
    <div class="kpi">
      <span class="kpi-label">${I.orden} Este mes</span>
      <span class="kpi-valor num">${delMes.length}</span>
      <span class="kpi-nota">${plural(delMes.filter(l => l.estado === 'ganado').length, 'ya ganada', 'ya ganadas')}</span>
    </div>
    <button type="button" class="kpi" onclick="filtrar('contactado')">
      <span class="kpi-label">${I.whatsapp} En proceso</span>
      <span class="kpi-valor num">${cuenta('contactado') + cuenta('cotizado')}</span>
      <span class="kpi-nota">${cuenta('contactado')} contactadas · ${cuenta('cotizado')} cotizadas</span>
    </button>
    <button type="button" class="kpi" onclick="filtrar('ganado')">
      <span class="kpi-label">${I.tendencia} Ganadas</span>
      <span class="kpi-valor num">${cuenta('ganado')}</span>
      <span class="kpi-nota">${cerradas ? `${tasa} % de las que ya se cerraron` : 'Ninguna cerrada todavía'}</span>
    </button>
  </div>

  <div class="filtros">
    <div class="fila-busqueda">
      <label class="buscar">${I.buscar}<span class="oculto">Buscar solicitud</span>
        <input type="search" id="buscar" placeholder="Buscar por nombre, empresa, teléfono o mensaje" value="${esc(L.q)}" oninput="buscar(this.value)" autocomplete="off">
      </label>
    </div>
    <div class="chips" role="group" aria-label="Filtrar por estado">
      ${FILTROS.map(([k, t]) => `<button type="button" class="chip-filtro" aria-pressed="${L.filtro === k}" onclick="filtrar('${k}')">${t} <span>${cuenta(k)}</span></button>`).join('')}
    </div>
  </div>

  <div class="tabla-caja" id="zona-leads"></div>`
  renderTabla()
}

function renderTabla() {
  const q = sinAcentos(L.q.trim())
  const qDig = digitos(L.q)
  const lista = L.leads.filter(l => (L.filtro === 'todos' || l.estado === L.filtro) &&
    (!q || sinAcentos([l.nombre, l.empresa, l.correo, l.mensaje, l.tipo].join(' ')).includes(q) || (qDig.length >= 4 && digitos(l.telefono).includes(qDig))))
  const zona = document.getElementById('zona-leads')
  if (!lista.length) {
    zona.innerHTML = `<div class="vacio"><strong>No hay solicitudes con ese filtro.</strong>${L.q ? 'Prueba con otra búsqueda.' : ''}</div>`
    return
  }
  zona.innerHTML = `<div class="tabla-scroll"><table class="t t-leads">
    <thead><tr><th>Llegó</th><th>Solicitud</th><th>Contacto</th><th>Estado</th><th><span class="oculto">Acciones</span></th></tr></thead>
    <tbody>${lista.map(fila).join('')}</tbody>
  </table></div>`
}

function fila(l) {
  const wa = waLink(l.telefono)
  const msg = encodeURIComponent(`Hola${esCaptura(l) ? '' : ' ' + (l.nombre || '')}, le saluda Both Company. Recibimos su solicitud de cotización${l.tipo ? ` (${l.tipo})` : ''}. ¿En qué le podemos ayudar?`)
  const existe = clienteExistente(l)
  return `<tr class="${l.estado === 'perdido' ? 'fila-caida' : ''}">
    <td class="num">${fechaHora(l.created_at)}<div class="cli-meta${l.estado === 'nuevo' && diasDesde(l.created_at) >= 1 ? ' txt-rojo' : ''}">${hace(l.created_at)}</div></td>
    <td class="col-solicitud">
      <strong class="lead-nombre">${esc(nombreLead(l))}</strong>${esCaptura(l) ? '<span class="cli-meta"> · captura rápida del cotizador</span>' : ''}${l.empresa ? `<span class="cli-meta"> · ${esc(l.empresa)}</span>` : ''}
      ${l.tipo ? `<div><span class="tag tag-nuevo">${esc(l.tipo)}</span></div>` : ''}
      ${l.mensaje ? `<p class="lead-msg">${esc(l.mensaje)}</p>` : ''}
    </td>
    <td>${l.telefono ? `<span class="num">${esc(l.telefono)}</span>` : ''}${l.correo ? `<div class="cli-meta"><a href="mailto:${esc(l.correo)}">${esc(l.correo)}</a></div>` : ''}${!l.telefono && !l.correo ? '<span class="saldo-cero">—</span>' : ''}</td>
    <td>
      <label class="oculto" for="est-${l.id}">Estado</label>
      <select id="est-${l.id}" class="sel-estado est-${esc(l.estado)}" onchange="cambiarEstado('${l.id}', this.value)">
        ${ESTADOS.map(e => `<option value="${e}"${l.estado === e ? ' selected' : ''}>${ESTADO_TXT[e]}</option>`).join('')}
      </select>
    </td>
    <td class="der"><div class="acciones-fila">
      ${wa ? `<a class="btn btn-chico" href="${wa}?text=${msg}" target="_blank" rel="noopener" onclick="alEscribir('${l.id}')">${I.whatsapp} WhatsApp</a>` : ''}
      ${esCaptura(l) && !existe ? '' : existe
        ? `<a class="btn btn-chico" href="cliente-perfil.html?id=${encodeURIComponent(existe.id)}" title="Ya existe como cliente: ${esc(existe.nombre)}">${I.clientes} Ver cliente</a>`
        : `<button type="button" class="btn btn-chico" onclick="crearCliente('${l.id}')">${I.mas} Crear cliente</button>`}
      <button type="button" class="btn-icono btn-peligro" onclick="eliminar('${l.id}')" aria-label="Eliminar solicitud de ${esc(l.nombre)}">${I.basura}</button>
    </div></td>
  </tr>`
}

function filtrar(k) { L.filtro = k; render() }
function buscar(v) { L.q = v; renderTabla() }

async function cambiarEstado(id, estado, silencioso) {
  const { error } = await db.from('leads').update({ estado }).eq('id', id)
  if (error) { toast('No se pudo actualizar: ' + error.message); render(); return false }
  const l = L.leads.find(x => x.id === id)
  if (l) l.estado = estado
  render()
  if (!silencioso) toast(`Solicitud: ${ESTADO_TXT[estado]}`)
  return true
}

// Al abrir WhatsApp desde una solicitud nueva, pasa a "Contactada"
function alEscribir(id) {
  const l = L.leads.find(x => x.id === id)
  if (l?.estado === 'nuevo') cambiarEstado(id, 'contactado', true).then(ok => ok && toast('Marcada como contactada'))
}

async function eliminar(id) {
  const l = L.leads.find(x => x.id === id)
  if (!confirm(`¿Eliminar la solicitud de ${l?.nombre || 'este contacto'}? Esta acción no se puede deshacer.`)) return
  const { error } = await db.from('leads').delete().eq('id', id)
  if (error) { toast('No se pudo eliminar: ' + error.message); return }
  L.leads = L.leads.filter(x => x.id !== id)
  render()
  toast('Solicitud eliminada')
}

async function crearCliente(id) {
  const l = L.leads.find(x => x.id === id)
  if (!l) return
  const existe = clienteExistente(l)
  if (existe) { location.href = `cliente-perfil.html?id=${encodeURIComponent(existe.id)}`; return }
  if (!confirm(`¿Crear el cliente "${l.empresa || l.nombre}" con esta solicitud y marcarla como ganada?`)) return
  // El cliente se llama como la empresa (así lo busca el cotizador y no se duplica); la persona va en notas
  const { data, error } = await db.from('clientes').insert({
    nombre: l.empresa || l.nombre,
    telefono: l.telefono || null,
    email: l.correo || null,
    fuente: 'web',
    notas: [l.empresa ? `Contacto: ${l.nombre}` : '', l.mensaje ? `Solicitud web: ${l.mensaje}` : 'Llegó por el formulario de la web'].filter(Boolean).join('\n')
  }).select('id,nombre,empresa,telefono').single()
  if (error) { toast('No se pudo crear el cliente: ' + error.message); return }
  L.clientes.push(data)
  await cambiarEstado(id, 'ganado', true)
  toast(`Cliente creado: ${data.nombre}`)
}

function exportarCSV() {
  const filas = L.leads.map(l => [new Date(l.created_at).toLocaleString('es-SV'), l.nombre, l.empresa || '', l.telefono || '', l.correo || '', l.tipo || '', ESTADO_TXT[l.estado] || l.estado || '', (l.mensaje || '').replace(/\n/g, ' ')])
  const csv = [['Fecha', 'Nombre', 'Empresa', 'Teléfono', 'Correo', 'Tipo', 'Estado', 'Mensaje'], ...filas]
    .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url; a.download = `solicitudes_${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  URL.revokeObjectURL(url)
}

async function iniciar() {
  const session = await requireAuth()
  if (!session) return
  pintarUsuario(session)
  L.q = new URLSearchParams(location.search).get('q') || ''
  try { await cargar() } catch (err) { errorCarga(err, 'las solicitudes') }
}

iniciar()
