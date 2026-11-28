// ── CLIENTES · cartera del taller ──
// Lee clientes + v_ordenes (mismas reglas de venta y cobro que la mesa de Órdenes).
// Conserva: nuevo/editar, fusionar, detector de duplicados, eliminar y exportar CSV.

const POR_PAGINA = 25
const C = { clientes: [], compras: new Map(), filtro: 'todos', orden: 'ultima', q: '', pagina: 1 }
let fusionOrigenId = null

const FILTROS = [
  ['todos', 'Todos'], ['activos', 'Activos'], ['dormidos', 'Para reactivar'],
  ['con_saldo', 'Con saldo'], ['sin_compras', 'Sin compras']
]
const ORDENES_LISTA = [
  ['ultima', 'Última compra'], ['comprado', 'Más comprado'], ['nombre', 'Nombre A-Z'], ['alta', 'Alta más reciente']
]

const comprasDe = id => C.compras.get(id) || { compras: 0, comprado: 0, ultima: null, saldo: 0, cotizaciones: 0, abiertas: 0, montoAbierto: 0 }
const esActivo = r => r.compras > 0 && diasDesde(r.ultima) <= DIAS_DORMIDO
const esDormido = r => r.compras > 0 && diasDesde(r.ultima) > DIAS_DORMIDO

function pasaFiltro(c, f = C.filtro) {
  const r = comprasDe(c.id)
  if (f === 'activos') return esActivo(r)
  if (f === 'dormidos') return esDormido(r)
  if (f === 'con_saldo') return r.saldo > 0
  if (f === 'sin_compras') return r.compras === 0
  return true
}

// ── Carga ──
async function cargarClientes() {
  const [clientes, ordenes] = await Promise.all([
    traerTodo(() => db.from('clientes').select('*').order('created_at', { ascending: false })),
    cargarOrdenes(COLS_ORDEN + ',contacto:datos->>contacto')
  ])
  C.clientes = clientes.map(c => ({ ...c, _busca: sinAcentos([c.nombre, c.empresa, c.telefono, c.email].filter(Boolean).join(' ')) }))
  C.compras = comprasPorCliente(ordenes)
  render()
}

// ── Duplicados: "Cosper" = "COSPER" = "Cosper, S.A. de C.V." ──
function normalizarNombre(n) {
  return String(n || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:'"()\-]/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/\s*(s\s?a\s+de\s+c\s?v|sa\s+de\s+cv|s\s?a|de\s+c\s?v|de\s+r\s?l|cv|ltda|inc)$/i, '')
    .trim()
}

function gruposDuplicados() {
  const grupos = {}
  for (const c of C.clientes) {
    const k = normalizarNombre(c.nombre)
    if (k) (grupos[k] ||= []).push(c)
  }
  return Object.values(grupos).filter(g => g.length > 1).sort((a, b) => a[0].nombre.localeCompare(b[0].nombre))
}

function etiquetas(c, r) {
  const t = []
  if (r.comprado >= 5000) t.push('<span class="tag tag-vip">VIP</span>')
  if (r.compras >= 5) t.push('<span class="tag tag-frecuente">Frecuente</span>')
  if (diasDesde(c.created_at) <= 30 && r.compras === 0) t.push('<span class="tag tag-nuevo">Nuevo</span>')
  if (c.fuente === 'web') t.push('<span class="tag tag-azul">Web</span>')
  return t.join('')
}

// ── Vista ──
function render() {
  const app = document.getElementById('app')
  const todos = C.clientes
  const cuenta = k => todos.filter(c => pasaFiltro(c, k)).length
  const conCompras = todos.filter(c => comprasDe(c.id).compras > 0).length
  const dormidos = todos.filter(c => esDormido(comprasDe(c.id)))
  const montoDormido = dormidos.reduce((s, c) => s + comprasDe(c.id).comprado, 0)
  const mes = claveMes(new Date())
  const nuevosMes = todos.filter(c => c.created_at && claveMes(new Date(c.created_at)) === mes)
  const nuevosCompraron = nuevosMes.filter(c => comprasDe(c.id).compras > 0).length
  const nDup = gruposDuplicados().length

  app.innerHTML = `
  <div class="cabeza">
    <div>
      <p class="ceja">Cartera del taller</p>
      <h1 class="titulo">Clientes</h1>
      <div class="sub-cabeza"><span>${plural(todos.length, 'perfil', 'perfiles')}</span><span class="sep"></span><span>${plural(conCompras, 'ya compró', 'ya compraron')}</span></div>
    </div>
    <div class="cabeza-acciones">
      <button type="button" class="btn" onclick="abrirDuplicados()">${I.unir} Duplicados${nDup ? ` <span class="conteo">${nDup}</span>` : ''}</button>
      <button type="button" class="btn" onclick="exportarCSV()">${I.descarga} Exportar</button>
      <button type="button" class="btn btn-oro" onclick="abrirNuevo()">${I.mas} Nuevo cliente</button>
    </div>
  </div>

  <div class="kpis">
    <button type="button" class="kpi" onclick="filtrar('activos')">
      <span class="kpi-label">${I.clientes} Activos</span>
      <span class="kpi-valor num">${cuenta('activos')}</span>
      <span class="kpi-nota">Compraron en los últimos ${DIAS_DORMIDO} días</span>
    </button>
    <button type="button" class="kpi kpi-oscuro" onclick="filtrar('dormidos')">
      <span class="kpi-label">${I.reloj} Para reactivar</span>
      <span class="kpi-valor num">${dormidos.length}</span>
      <span class="kpi-nota">Sin comprar hace +${DIAS_DORMIDO} días · ${dineroCorto(montoDormido)} comprado antes</span>
    </button>
    <button type="button" class="kpi" onclick="filtrar('con_saldo')">
      <span class="kpi-label">${I.billetera} Con saldo</span>
      <span class="kpi-valor num">${cuenta('con_saldo')}</span>
      <span class="kpi-nota">${dinero(todos.reduce((s, c) => s + comprasDe(c.id).saldo, 0))} por cobrar</span>
    </button>
    <div class="kpi">
      <span class="kpi-label">${I.mas} Nuevos este mes</span>
      <span class="kpi-valor num">${nuevosMes.length}</span>
      <span class="kpi-nota">${plural(nuevosCompraron, 'ya compró', 'ya compraron')}</span>
    </div>
  </div>

  <div class="filtros">
    <div class="fila-busqueda">
      <label class="buscar">${I.buscar}<span class="oculto">Buscar cliente</span>
        <input type="search" id="buscar" placeholder="Buscar por nombre, empresa, teléfono o email" value="${esc(C.q)}" oninput="buscar(this.value)" autocomplete="off">
      </label>
      <label class="oculto" for="orden">Ordenar por</label>
      <select id="orden" class="select-mes" onchange="ordenar(this.value)">
        ${ORDENES_LISTA.map(([k, t]) => `<option value="${k}"${C.orden === k ? ' selected' : ''}>Ordenar: ${t}</option>`).join('')}
      </select>
    </div>
    <div class="chips" role="group" aria-label="Filtrar clientes">
      ${FILTROS.map(([k, t]) => `<button type="button" class="chip-filtro" aria-pressed="${C.filtro === k}" onclick="filtrar('${k}')">${t} <span>${cuenta(k)}</span></button>`).join('')}
    </div>
  </div>

  <div class="tabla-caja" id="zona-clientes"></div>`
  renderTabla()
}

function listaFiltrada() {
  const q = sinAcentos(C.q.trim())
  const lista = C.clientes.filter(c => pasaFiltro(c) && (!q || (c._busca + ' ' + sinAcentos(comprasDe(c.id).contacto)).includes(q)))
  const r = c => comprasDe(c.id)
  const porNombre = (a, b) => nombreCli(a).localeCompare(nombreCli(b), 'es')
  const orden = {
    ultima: (a, b) => (r(b).ultima || '').localeCompare(r(a).ultima || '') || (b.created_at || '').localeCompare(a.created_at || ''),
    comprado: (a, b) => r(b).comprado - r(a).comprado || porNombre(a, b),
    nombre: porNombre,
    alta: (a, b) => (b.created_at || '').localeCompare(a.created_at || '')
  }[C.orden]
  return lista.sort(orden)
}

function renderTabla() {
  const zona = document.getElementById('zona-clientes')
  const lista = listaFiltrada()
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA))
  C.pagina = Math.min(C.pagina, paginas)
  const desde = (C.pagina - 1) * POR_PAGINA
  const filas = lista.slice(desde, desde + POR_PAGINA)

  if (!lista.length) {
    zona.innerHTML = `<div class="vacio"><strong>No hay clientes con ese filtro.</strong>${C.q ? 'Prueba con otra búsqueda.' : 'Cambia el filtro o crea uno nuevo.'}</div>`
    return
  }
  zona.innerHTML = `
  <div class="tabla-scroll"><table class="t">
    <thead><tr>
      <th>Cliente</th><th>Contacto</th><th class="der">Órdenes</th><th class="der">Comprado</th><th>Última compra</th><th class="der">Por cobrar</th><th><span class="oculto">Acciones</span></th>
    </tr></thead>
    <tbody>${filas.map(fila).join('')}</tbody>
  </table></div>
  <div class="paginacion">
    <span>${desde + 1}–${desde + filas.length} de ${lista.length}</span>
    <div class="paginacion-ctrl">
      <button type="button" class="btn-icono" onclick="irPagina(-1)" ${C.pagina <= 1 ? 'disabled' : ''} aria-label="Página anterior">${I.izq}</button>
      <span>${C.pagina} / ${paginas}</span>
      <button type="button" class="btn-icono" onclick="irPagina(1)" ${C.pagina >= paginas ? 'disabled' : ''} aria-label="Página siguiente">${I.der}</button>
    </div>
  </div>`
}

function fila(c) {
  const r = comprasDe(c.id)
  const ficha = `cliente-perfil.html?id=${encodeURIComponent(c.id)}`
  const sub = [c.empresa && c.empresa !== c.nombre ? esc(c.empresa) : '', etiquetas(c, r)].filter(Boolean).join(' ')
  const contacto = [c.telefono ? `<span class="num">${esc(c.telefono)}</span>` : '', c.email ? `<div class="cli-meta">${esc(c.email)}</div>` : ''].join('')
    || (r.contacto ? `${esc(r.contacto)}<div class="cli-meta txt-rojo">sin teléfono</div>` : '<span class="saldo-cero">—</span>')
  const ultima = r.ultima
    ? `${fecha(r.ultima)}<div class="cli-meta${esDormido(r) ? ' txt-rojo' : ''}">${hace(r.ultima)}</div>`
    : `<span class="saldo-cero">${r.abiertas ? plural(r.abiertas, 'cotización abierta', 'cotizaciones abiertas') : 'Sin compras'}</span>`
  return `<tr class="fila" onclick="location.href='${ficha}'">
    <td><a class="cli-nombre" href="${ficha}" onclick="event.stopPropagation()">${esc(nombreCli(c))}</a>${sub ? `<div class="cli-meta">${sub}</div>` : ''}</td>
    <td>${contacto}</td>
    <td class="der num">${r.compras || '<span class="saldo-cero">0</span>'}</td>
    <td class="der num">${r.comprado ? `<strong>${dinero(r.comprado)}</strong>` : '<span class="saldo-cero">—</span>'}</td>
    <td class="num">${ultima}</td>
    <td class="der num">${r.saldo ? `<span class="saldo-pend">${dinero(r.saldo)}</span>` : '<span class="saldo-cero">—</span>'}</td>
    <td class="der" onclick="event.stopPropagation()"><div class="acciones-fila">
      <button type="button" class="btn-icono" onclick="abrirEditar('${c.id}')" title="Editar datos" aria-label="Editar ${esc(c.nombre)}">${I.pluma}</button>
      <button type="button" class="btn-icono" onclick="abrirFusion('${c.id}')" title="Fusionar con otro perfil" aria-label="Fusionar ${esc(c.nombre)}">${I.unir}</button>
      <button type="button" class="btn-icono btn-peligro" onclick="eliminarCliente('${c.id}')" title="Eliminar" aria-label="Eliminar ${esc(c.nombre)}">${I.basura}</button>
    </div></td>
  </tr>`
}

function filtrar(k) {
  C.filtro = k; C.pagina = 1
  const u = new URL(location.href)
  if (k === 'todos') u.searchParams.delete('filtro'); else u.searchParams.set('filtro', k)
  history.replaceState({}, '', u.pathname.replace(/^.*\//, '') + u.search)
  render()
}
function buscar(v) { C.q = v; C.pagina = 1; renderTabla() }
function ordenar(v) { C.orden = v; C.pagina = 1; renderTabla() }
function irPagina(d) { C.pagina += d; renderTabla(); document.getElementById('zona-clientes').scrollIntoView({ block: 'start' }) }

// ── Diálogos ──
function abrirDlg(id) { const d = document.getElementById(id); if (!d.open) d.showModal() }
function cerrarDlg(id) { document.getElementById(id).close() }

function llenarForm(c) {
  document.getElementById('cliente-id').value = c?.id || ''
  document.getElementById('campo-nombre').value = c?.nombre || ''
  document.getElementById('campo-empresa').value = c?.empresa || ''
  document.getElementById('campo-telefono').value = c?.telefono || ''
  document.getElementById('campo-email').value = c?.email || ''
  document.getElementById('campo-notas').value = c?.notas || ''
  document.getElementById('campo-fuente').value = c?.fuente || 'manual'
}
function abrirNuevo() {
  document.getElementById('dlg-cliente-titulo').textContent = 'Nuevo cliente'
  llenarForm(null); abrirDlg('dlg-cliente')
  document.getElementById('campo-nombre').focus()
}
function abrirEditar(id) {
  const c = C.clientes.find(x => x.id === id)
  if (!c) return
  document.getElementById('dlg-cliente-titulo').textContent = 'Editar cliente'
  llenarForm(c); abrirDlg('dlg-cliente')
}

async function guardarCliente() {
  const id = document.getElementById('cliente-id').value
  const v = k => document.getElementById(k).value.trim()
  const datos = { nombre: v('campo-nombre'), empresa: v('campo-empresa'), telefono: v('campo-telefono'), email: v('campo-email'), notas: v('campo-notas'), fuente: v('campo-fuente') }
  if (!datos.nombre) { alert('El nombre es obligatorio'); return }

  // Evitar un perfil duplicado por mayúsculas o sufijo legal
  const k = normalizarNombre(datos.nombre)
  const parecido = C.clientes.find(c => c.id !== id && normalizarNombre(c.nombre) === k)
  if (parecido && !id) { alert(`Ya existe el cliente "${parecido.nombre}".\n\nNo se creó otro perfil. Búscalo en la lista o edítalo.`); return }
  if (parecido && id && !confirm(`Ya existe otro perfil llamado "${parecido.nombre}". ¿Guardar de todos modos?\n\n(Si es el mismo cliente, mejor usa Fusionar.)`)) return

  const btn = document.getElementById('btn-guardar-cliente')
  btn.disabled = true
  const { error } = id ? await db.from('clientes').update(datos).eq('id', id) : await db.from('clientes').insert(datos)
  btn.disabled = false
  if (error) { alert('Error al guardar: ' + error.message); return }
  cerrarDlg('dlg-cliente')
  toast(id ? 'Cliente actualizado' : 'Cliente creado')
  await cargarClientes()
}

async function eliminarCliente(id) {
  const c = C.clientes.find(x => x.id === id)
  const r = comprasDe(id)
  if (r.cotizaciones) {
    alert(`${nombreCli(c)} tiene ${plural(r.cotizaciones, 'orden', 'órdenes')} en el CRM.\n\nNo se puede eliminar. Si es un duplicado, usa Fusionar para pasar su historial al perfil correcto.`)
    return
  }
  if (!confirm(`¿Eliminar a ${nombreCli(c)}? Esta acción no se puede deshacer.`)) return
  const { error } = await db.from('clientes').delete().eq('id', id)
  if (error) { alert('Error al eliminar: ' + error.message); return }
  toast('Cliente eliminado')
  await cargarClientes()
}

// ── Fusionar ──
function abrirFusion(origenId) {
  const origen = C.clientes.find(c => c.id === origenId)
  if (!origen) return
  fusionOrigenId = origenId
  document.getElementById('fusion-origen-nombre').textContent = origen.nombre
  document.getElementById('fusion-buscar').value = ''
  filtrarDestinosFusion('')
  const k = normalizarNombre(origen.nombre)
  const sugerido = C.clientes.find(c => c.id !== origenId && normalizarNombre(c.nombre) === k)
  if (sugerido) document.getElementById('fusion-destino').value = sugerido.id
  actualizarResumenFusion()
  abrirDlg('dlg-fusion')
}

function filtrarDestinosFusion(texto) {
  const t = sinAcentos(texto)
  const k = normalizarNombre(C.clientes.find(c => c.id === fusionOrigenId)?.nombre)
  const lista = C.clientes
    .filter(c => c.id !== fusionOrigenId && (!t || c._busca.includes(t)))
    .sort((a, b) => (normalizarNombre(b.nombre) === k) - (normalizarNombre(a.nombre) === k) || a.nombre.localeCompare(b.nombre))
  document.getElementById('fusion-destino').innerHTML = lista.map(c => {
    const r = comprasDe(c.id)
    return `<option value="${c.id}">${esc(c.nombre)}${c.empresa ? ' · ' + esc(c.empresa) : ''}  (${r.cotizaciones} órd. / ${r.compras} compras)</option>`
  }).join('')
  actualizarResumenFusion()
}

function actualizarResumenFusion() {
  const destinoId = document.getElementById('fusion-destino').value
  const box = document.getElementById('fusion-resumen')
  if (!destinoId) { box.textContent = ''; return }
  const o = comprasDe(fusionOrigenId)
  const d = C.clientes.find(c => c.id === destinoId)
  box.innerHTML = `Se moverán <strong>${plural(o.cotizaciones, 'orden', 'órdenes')}</strong> al perfil <strong>${esc(d?.nombre || '')}</strong>.`
}

async function confirmarFusion() {
  const destinoId = document.getElementById('fusion-destino').value
  if (!fusionOrigenId || !destinoId) { alert('Elige el perfil que se conserva.'); return }
  const origen = C.clientes.find(c => c.id === fusionOrigenId)
  const destino = C.clientes.find(c => c.id === destinoId)
  if (!confirm(`¿Fusionar "${origen.nombre}" dentro de "${destino.nombre}"?\n\nEl perfil "${origen.nombre}" desaparecerá. Esta acción no se puede deshacer.`)) return
  const btn = document.getElementById('btn-fusionar')
  btn.disabled = true; btn.textContent = 'Fusionando…'
  try {
    await fusionarClientes(fusionOrigenId, destinoId)
    cerrarDlg('dlg-fusion')
    toast('Clientes fusionados')
    await cargarClientes()
  } catch (err) {
    alert('Error al fusionar: ' + err.message + '\n\nRevisa el perfil, puede haber quedado a medias.')
  } finally {
    btn.disabled = false; btn.textContent = 'Fusionar'
  }
}

// Mueve todo lo del origen al destino, completa datos vacíos del destino y borra el origen.
// (Al cambiar cotizaciones.cliente_id, el trigger también actualiza el espejo en pedidos.)
async function fusionarClientes(origenId, destinoId) {
  if (origenId === destinoId) throw new Error('origen y destino son el mismo perfil')
  const origen = C.clientes.find(c => c.id === origenId)
  const destino = C.clientes.find(c => c.id === destinoId)
  if (!origen || !destino) throw new Error('perfil no encontrado')

  for (const tabla of ['cotizaciones', 'pedidos', 'pagos', 'prospectos']) {
    const { error } = await db.from(tabla).update({ cliente_id: destinoId }).eq('cliente_id', origenId)
    if (error) throw new Error(`${tabla}: ${error.message}`)
  }
  const upd = {}
  for (const f of ['empresa', 'telefono', 'email']) if (!destino[f] && origen[f]) upd[f] = origen[f]
  if (origen.notas) upd.notas = destino.notas ? destino.notas + '\n' + origen.notas : origen.notas
  if (origen.created_at < destino.created_at) upd.created_at = origen.created_at
  if (Object.keys(upd).length) {
    const { error } = await db.from('clientes').update(upd).eq('id', destinoId)
    if (error) throw new Error('clientes: ' + error.message)
  }
  const { error: errDel } = await db.from('clientes').delete().eq('id', origenId)
  if (errDel) throw new Error('borrar origen: ' + errDel.message)
}

// ── Detector de duplicados ──
function abrirDuplicados() {
  const grupos = gruposDuplicados()
  const box = document.getElementById('lista-duplicados')
  box.innerHTML = !grupos.length
    ? '<div class="vacio"><strong>No se detectaron perfiles duplicados.</strong>La cartera está limpia.</div>'
    : grupos.map((g, gi) => `
      <div class="grupo-dup">
        <div class="grupo-dup-cab">Grupo ${gi + 1} · ${g.length} perfiles</div>
        ${g.map(c => {
          const r = comprasDe(c.id)
          return `<div class="grupo-dup-fila">
            <div>
              <a class="cli-nombre" href="cliente-perfil.html?id=${encodeURIComponent(c.id)}">${esc(c.nombre)}</a>
              <div class="cli-meta">${plural(r.cotizaciones, 'orden', 'órdenes')} · ${plural(r.compras, 'compra', 'compras')} · alta ${fecha(c.created_at)}${c.telefono ? ' · ' + esc(c.telefono) : ''}${c.email ? ' · ' + esc(c.email) : ''}</div>
            </div>
            <button type="button" class="btn btn-chico" onclick="fusionarGrupoEn('${c.id}', '${g.map(x => x.id).join(',')}')">Conservar este</button>
          </div>`
        }).join('')}
      </div>`).join('')
  abrirDlg('dlg-duplicados')
}

async function fusionarGrupoEn(destinoId, idsTxt) {
  const ids = idsTxt.split(',')
  const destino = C.clientes.find(c => c.id === destinoId)
  const otros = ids.filter(id => id !== destinoId).map(id => C.clientes.find(c => c.id === id)).filter(Boolean)
  if (!destino || !otros.length) return
  if (!confirm(`Se conservará "${destino.nombre}" y se fusionarán en él:\n\n${otros.map(o => '• ' + o.nombre).join('\n')}\n\nEsta acción no se puede deshacer. ¿Continuar?`)) return
  try {
    for (const o of otros) await fusionarClientes(o.id, destinoId)
    toast('Grupo fusionado')
  } catch (err) {
    alert('Error al fusionar: ' + err.message)
  }
  await cargarClientes()
  abrirDuplicados()
}

// ── Exportar ──
function exportarCSV() {
  const FUENTE = { web: 'Web', whatsapp: 'WhatsApp', manual: 'Manual' }
  const filas = C.clientes.map(c => {
    const r = comprasDe(c.id)
    return [c.nombre, c.empresa || '', c.telefono || '', c.email || '', FUENTE[c.fuente] || c.fuente || '',
      r.comprado.toFixed(2), r.compras, r.ultima ? new Date(r.ultima).toLocaleDateString('es-SV') : '',
      r.saldo.toFixed(2), new Date(c.created_at).toLocaleDateString('es-SV'), c.notas || '']
  })
  const csv = [['Nombre', 'Empresa', 'Teléfono', 'Email', 'Origen', 'Total comprado', 'Órdenes compradas', 'Última compra', 'Por cobrar', 'Fecha registro', 'Notas'], ...filas]
    .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url; a.download = `clientes_${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  URL.revokeObjectURL(url)
}

// ── Arranque ──
async function iniciar() {
  const session = await requireAuth()
  if (!session) return
  pintarUsuario(session)
  const f = new URLSearchParams(location.search).get('filtro')
  if (FILTROS.some(([k]) => k === f)) C.filtro = f
  try { await cargarClientes() } catch (err) { errorCarga(err, 'los clientes') }
}

iniciar()
