// ── FICHA DEL CLIENTE ──
// Datos del cliente + sus órdenes (v_ordenes) + archivos adjuntos (Storage) + editor de cotización.

const BUCKET = 'archivos-clientes'
const P = { id: null, cliente: null, ordenes: [], archivos: [] }
let modalEditarCotId = null
// Campos que /actualizar del cotizador reescribe; el resto de "datos" se repone después
const CAMPOS_COTIZADOR = ['cliente', 'contacto', 'items', 'subtotal', 'iva', 'formaPago', 'formaPagoKey', 'entrega', 'validez', 'conIva', 'conBanco', 'conFirma', 'pdfDesactualizado']
let editarItemsCot = []

async function cargarPerfil() {
  P.id = new URLSearchParams(location.search).get('id')
  if (!P.id) { location.href = 'clientes.html'; return }
  const [{ data: cliente, error }, ordenes] = await Promise.all([
    db.from('clientes').select('*').eq('id', P.id).maybeSingle(),
    cargarOrdenes(COLS_ORDEN + ',pdf_url,datos', q => q.eq('cliente_id', P.id))
  ])
  if (error) throw error
  if (!cliente) { document.getElementById('app').innerHTML = '<div class="vacio"><strong>No encontré ese cliente.</strong><a href="clientes.html">Volver a Clientes</a></div>'; return }
  P.cliente = cliente
  P.ordenes = ordenarPorVenta(ordenes)
  render()
  cargarArchivos()
}

// "Nueva orden" desde la ficha: abre el cotizador con este cliente ya puesto y ligado por id
// (la cotización cae en este perfil aunque el nombre se escriba distinto). Contacto = el último
// usado, el cotizador avisa que hay que revisarlo. Modo Gobierno si su orden más reciente lo fue.
function urlNuevaOrden() {
  const c = P.cliente
  const q = new URLSearchParams({ cliente: c.nombre || c.empresa || '', clienteId: c.id })
  const contacto = (comprasPorCliente(P.ordenes).get(c.id) || {}).contacto
  if (contacto) q.set('contacto', contacto)
  const ultima = [...P.ordenes].sort((a, b) => (b.creada || '').localeCompare(a.creada || ''))[0]
  if (/^COT-GOB/i.test(ultima?.numero || '')) q.set('modo', 'gobierno')
  return `${COTIZADOR_URL}/?${q}`
}

const ordenarPorVenta = l =>l.filter(o => o.estado !== 'eliminado').sort((a, b) => (b.fechaVenta || '').localeCompare(a.fechaVenta || ''))

function render() {
  const c = P.cliente
  const r = comprasPorCliente(P.ordenes).get(c.id) || { compras: 0, comprado: 0, ultima: null, saldo: 0, abiertas: 0, montoAbierto: 0 }
  const conSaldo = P.ordenes.filter(o => o.saldoCobrable > 0).length
  const wa = waLink(c.telefono)
  const dormido = r.compras && diasDesde(r.ultima) > DIAS_DORMIDO
  document.title = `${nombreCli(c)} · CRM Both`

  const datos = [
    c.empresa && c.empresa !== c.nombre ? `<span>${esc(c.empresa)}</span>` : '',
    c.telefono ? `<span class="num">${esc(c.telefono)}</span>` : '',
    r.contacto ? `<span>Atención: ${esc(r.contacto)}</span>` : '',
    c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '',
    c.fuente === 'web' ? '<span class="tag tag-azul">Llegó por la web</span>' : c.fuente === 'whatsapp' ? '<span>Llegó por WhatsApp</span>' : '',
    `<span>Cliente desde ${fecha(c.created_at)}</span>`
  ].filter(Boolean).join('<span class="sep"></span>')

  document.getElementById('app').innerHTML = `
  <div class="cabeza">
    <div>
      <p class="ceja"><a href="clientes.html">Clientes</a></p>
      <h1 class="titulo">${esc(nombreCli(c))}</h1>
      <div class="sub-cabeza">${datos}</div>
    </div>
    <div class="cabeza-acciones">
      ${wa ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">${I.whatsapp} WhatsApp</a>` : `<button type="button" class="btn" onclick="abrirEditarCliente('edit-telefono')">${I.whatsapp} Agregar teléfono</button>`}
      <button type="button" class="btn" onclick="abrirEditarCliente()">${I.pluma} Editar datos</button>
      <a class="btn btn-oro" href="${esc(urlNuevaOrden())}" target="_blank" rel="noopener">${I.mas} Nueva orden</a>
    </div>
  </div>

  ${dormido ? `<div class="aviso-com">No compra desde hace ${diasDesde(r.ultima)} días. Buen momento para escribirle${wa ? ` por <a href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}.</div>` : ''}

  <div class="kpis">
    <div class="kpi kpi-oscuro">
      <span class="kpi-label">${I.dolar} Comprado</span>
      <span class="kpi-valor num">${dinero(r.comprado)}</span>
      <span class="kpi-nota">${plural(r.compras, 'orden vendida', 'órdenes vendidas')}</span>
    </div>
    <div class="kpi">
      <span class="kpi-label">${I.reloj} Última compra</span>
      <span class="kpi-valor num kpi-valor-chico">${r.ultima ? fecha(r.ultima) : '—'}</span>
      <span class="kpi-nota${dormido ? ' txt-rojo' : ''}">${r.ultima ? hace(r.ultima) : 'Todavía no compra'}</span>
    </div>
    <div class="kpi">
      <span class="kpi-label">${I.billetera} Por cobrar</span>
      <span class="kpi-valor num">${dinero(r.saldo)}</span>
      <span class="kpi-nota">${conSaldo ? plural(conSaldo, 'orden con saldo', 'órdenes con saldo') : 'Al día'}</span>
    </div>
    <div class="kpi">
      <span class="kpi-label">${I.orden} Cotizado abierto</span>
      <span class="kpi-valor num">${dinero(r.montoAbierto)}</span>
      <span class="kpi-nota">${plural(r.abiertas, 'cotización sin cerrar', 'cotizaciones sin cerrar')}</span>
    </div>
  </div>

  <div class="rejilla">
    <section>
      <h2 class="seccion-titulo">Órdenes <span class="conteo">${P.ordenes.length}</span></h2>
      <div class="tabla-caja">${tablaOrdenes()}</div>
    </section>
    <aside class="lateral">
      <section class="panel">
        <div class="panel-cab"><h3>Notas</h3><button type="button" class="btn-texto" onclick="abrirEditarCliente()">Editar</button></div>
        <div class="panel-cuerpo">${c.notas ? `<p class="notas-txt">${esc(c.notas)}</p>` : '<p class="nota-com">Sin notas. Anota tallas habituales, quién decide la compra o cómo prefiere pagar.</p>'}</div>
      </section>
      <section class="panel">
        <div class="panel-cab"><h3>Archivos</h3><button type="button" class="btn btn-chico" id="btn-subir" onclick="document.getElementById('file-input').click()">${I.clip} Subir</button></div>
        <div class="panel-cuerpo" id="archivos-lista"><p class="nota-com">Cargando archivos…</p></div>
      </section>
    </aside>
  </div>`
}

function tablaOrdenes() {
  if (!P.ordenes.length) return `<div class="vacio"><strong>Este cliente todavía no tiene órdenes.</strong><a href="${esc(urlNuevaOrden())}" target="_blank" rel="noopener">Crear la primera en el cotizador</a></div>`
  return `<div class="tabla-scroll"><table class="t">
    <thead><tr><th>Orden</th><th>Fecha</th><th>Etapa</th><th class="der">Total</th><th class="der">Cobro</th><th><span class="oculto">Acciones</span></th></tr></thead>
    <tbody>${P.ordenes.map(o => {
      const editable = ['borrador', 'enviada', 'aprobada'].includes(o.estado)
      const cobro = !o.compra ? '<span class="saldo-cero">—</span>'
        : o.saldoCobrable > 0 ? `<span class="saldo-pend">Debe ${dinero(o.saldoCobrable)}</span><div class="cli-meta">pagó ${dinero(o.pagado)}</div>`
        : '<span class="txt-verde">Pagado</span>'
      return `<tr class="fila${o.estado === 'rechazada' ? ' fila-caida' : ''}" onclick="location.href='${linkOrden(o.id)}'">
        <td><a class="cli-nombre" href="${linkOrden(o.id)}" onclick="event.stopPropagation()">${esc(o.numero)}</a>${!o.datos?.items?.length ? '' : o.datos.pdfDesactualizado
          ? `<a class="enlace-pdf" href="${linkOrden(o.id)}" onclick="event.stopPropagation()" title="Las prendas cambiaron: regenera el PDF desde la orden">Actualizar PDF</a>`
          : `<button type="button" class="enlace-pdf" onclick="event.stopPropagation(); descargarPdf('${esc(o.numero)}', this)">Descargar PDF</button>`}</td>
        <td class="num">${fecha(o.fechaVenta)}</td>
        <td>${pildoraEtapa(o.estado)}</td>
        <td class="der num"><strong>${dinero(o.total)}</strong></td>
        <td class="der num">${cobro}</td>
        <td class="der" onclick="event.stopPropagation()">${editable ? `<button type="button" class="btn btn-chico" onclick="abrirModalEditarCot('${o.id}')">${I.pluma} Editar</button>` : ''}</td>
      </tr>`
    }).join('')}</tbody>
  </table></div>`
}

// ── Diálogos ──
function abrirDlg(id) { const d = document.getElementById(id); if (!d.open) d.showModal() }
function cerrarDlg(id) { document.getElementById(id).close() }

function abrirEditarCliente(foco) {
  const c = P.cliente
  document.getElementById('edit-nombre').value = c.nombre || ''
  document.getElementById('edit-empresa').value = c.empresa || ''
  document.getElementById('edit-telefono').value = c.telefono || ''
  document.getElementById('edit-email').value = c.email || ''
  document.getElementById('edit-notas').value = c.notas || ''
  document.getElementById('edit-fuente').value = c.fuente || 'manual'
  abrirDlg('dlg-cliente')
  if (typeof foco === 'string') document.getElementById(foco).focus()
}

async function guardarCliente() {
  const v = k => document.getElementById(k).value.trim()
  const datos = { nombre: v('edit-nombre'), empresa: v('edit-empresa'), telefono: v('edit-telefono'), email: v('edit-email'), notas: v('edit-notas'), fuente: v('edit-fuente') }
  if (!datos.nombre) { alert('El nombre es obligatorio'); return }
  const btn = document.getElementById('btn-guardar-edit')
  btn.disabled = true
  const { error } = await db.from('clientes').update(datos).eq('id', P.id)
  btn.disabled = false
  if (error) { alert('Error: ' + error.message); return }
  P.cliente = { ...P.cliente, ...datos }
  cerrarDlg('dlg-cliente')
  render(); cargarArchivos()
  toast('Datos guardados')
}

// ── Archivos (Supabase Storage) ──
async function cargarArchivos() {
  const box = document.getElementById('archivos-lista')
  if (!box) return
  const { data, error } = await db.storage.from(BUCKET).list(P.id, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } })
  if (error) { box.innerHTML = `<p class="nota-com">No se pudieron cargar los archivos (${esc(error.message)}).</p>`; return }
  const archivos = P.archivos = (data || []).filter(f => f.name !== '.emptyFolderPlaceholder')
  box.innerHTML = !archivos.length
    ? '<p class="nota-com">Sin archivos. Sube logos, artes aprobados u órdenes de compra.</p>'
    : `<ul class="archivos">${archivos.map((f, i) => {
        const { data: { publicUrl } } = db.storage.from(BUCKET).getPublicUrl(`${P.id}/${f.name}`)
        const kb = f.metadata?.size ? Math.max(1, Math.round(f.metadata.size / 1024)) + ' KB' : ''
        return `<li>
          <span class="archivo-ico">${I.clip}</span>
          <a href="${esc(publicUrl)}" target="_blank" rel="noopener">${esc(f.name)}${kb ? `<span>${kb}</span>` : ''}</a>
          <button type="button" class="btn-icono btn-peligro" onclick="eliminarArchivo(${i})" aria-label="Eliminar ${esc(f.name)}">${I.basura}</button>
        </li>`
      }).join('')}</ul>`
}

async function subirArchivo(input) {
  const file = input.files[0]
  if (!file) return
  const btn = document.getElementById('btn-subir')
  btn.disabled = true
  const { error } = await db.storage.from(BUCKET).upload(`${P.id}/${file.name}`, file, { upsert: true })
  btn.disabled = false
  input.value = ''
  if (error) { alert('Error al subir: ' + error.message); return }
  toast('Archivo subido')
  await cargarArchivos()
}

async function eliminarArchivo(i) {
  const nombre = P.archivos[i]?.name
  if (!nombre) return
  if (!confirm(`¿Eliminar "${nombre}"?`)) return
  const { error } = await db.storage.from(BUCKET).remove([`${P.id}/${nombre}`])
  if (error) { alert('Error: ' + error.message); return }
  await cargarArchivos()
}

// ── Editar cotización y regenerar PDF ──
function abrirModalEditarCot(id) {
  const cot = P.ordenes.find(o => o.id === id)
  if (!cot) return
  modalEditarCotId = id
  const d = cot.datos || {}
  document.getElementById('editarcot-numero').textContent = cot.numero
  document.getElementById('editarcot-cliente').value = d.cliente || P.cliente?.nombre || ''
  document.getElementById('editarcot-contacto').value = d.contacto || ''
  document.getElementById('editarcot-forma-pago').value = d.formaPagoKey || ''
  document.getElementById('editarcot-entrega').value = d.entrega || '30 días'
  document.getElementById('editarcot-con-iva').checked = !!d.conIva
  document.getElementById('editarcot-con-banco').checked = !!d.conBanco
  document.getElementById('editarcot-con-firma').checked = !!d.conFirma
  editarItemsCot = d.items ? d.items.map(i => ({ ...i })) : [{ descripcion: '', tallas: '', cantidad: 1, precioUnit: 0, total: 0 }]
  document.getElementById('editarcot-aviso-sin-datos').hidden = !!cot.datos
  document.getElementById('editarcot-msg').textContent = ''
  renderizarItemsCot()
  recalcularTotalesCot()
  abrirDlg('dlg-cot')
}

function renderizarItemsCot() {
  const tbody = document.getElementById('editarcot-items-body')
  if (!editarItemsCot.length) { tbody.innerHTML = '<tr><td colspan="6" class="vacio">Sin productos. Agrega una línea.</td></tr>'; return }
  tbody.innerHTML = editarItemsCot.map((item, i) => `
    <tr>
      <td><input type="text" class="inp" value="${esc(item.descripcion)}" oninput="editarItemsCot[${i}].descripcion=this.value" aria-label="Descripción"></td>
      <td><input type="text" class="inp inp-tallas" value="${esc(item.tallas)}" oninput="editarItemsCot[${i}].tallas=this.value" placeholder="Opcional" aria-label="Tallas"></td>
      <td class="der"><input type="number" class="inp inp-num" value="${num(item.cantidad)}" min="1" step="1" oninput="editarItemsCot[${i}].cantidad=+this.value;recalcularTotalesCot()" aria-label="Cantidad"></td>
      <td class="der"><input type="number" class="inp inp-num" value="${num(item.precioUnit)}" min="0" step="0.01" oninput="editarItemsCot[${i}].precioUnit=+this.value;recalcularTotalesCot()" aria-label="Precio unitario"></td>
      <td class="der num" id="cotrow-total-${i}"></td>
      <td class="der"><button type="button" class="btn-icono btn-peligro" onclick="eliminarFilaCot(${i})" aria-label="Quitar línea">${I.cerrar}</button></td>
    </tr>`).join('')
}

function agregarFilaCot() { editarItemsCot.push({ descripcion: '', tallas: '', cantidad: 1, precioUnit: 0, total: 0 }); renderizarItemsCot(); recalcularTotalesCot() }
function eliminarFilaCot(i) { editarItemsCot.splice(i, 1); renderizarItemsCot(); recalcularTotalesCot() }

function recalcularTotalesCot() {
  const conIva = document.getElementById('editarcot-con-iva').checked
  const subtotal = editarItemsCot.reduce((s, i) => s + num(i.cantidad) * num(i.precioUnit), 0)
  const iva = conIva ? subtotal * 0.13 : 0
  document.getElementById('editarcot-subtotal').textContent = dinero(subtotal)
  document.getElementById('editarcot-iva').textContent = conIva ? dinero(iva) : '—'
  document.getElementById('editarcot-total').textContent = dinero(subtotal + iva)
  editarItemsCot.forEach((it, i) => {
    const cell = document.getElementById('cotrow-total-' + i)
    if (cell) cell.textContent = dinero(num(it.cantidad) * num(it.precioUnit))
  })
}

async function guardarEdicionCot() {
  const cot = P.ordenes.find(o => o.id === modalEditarCotId)
  if (!cot) return
  if (!editarItemsCot.length) { alert('Agrega al menos un producto.'); return }
  const v = k => document.getElementById(k).value.trim()
  const ch = k => document.getElementById(k).checked
  const cliente = v('editarcot-cliente'), formaPago = v('editarcot-forma-pago')
  if (!cliente) { alert('El nombre del cliente es obligatorio.'); return }
  if (!formaPago) { alert('Selecciona una forma de pago.'); return }

  const btn = document.getElementById('btn-guardar-edicion-cot')
  const msg = document.getElementById('editarcot-msg')
  btn.disabled = true; btn.textContent = 'Generando PDF…'
  msg.textContent = ''; msg.className = 'msg-com'
  try {
    const { data: { session } } = await db.auth.getSession()
    const resp = await fetch(`${COTIZADOR_URL}/actualizar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({
        numero: cot.numero, cliente, contacto: v('editarcot-contacto'),
        items: editarItemsCot, formaPago, entrega: v('editarcot-entrega'),
        validez: cot.datos?.validez || '15 días',
        conIva: ch('editarcot-con-iva'), conBanco: ch('editarcot-con-banco'), conFirma: ch('editarcot-con-firma')
      })
    })
    const result = await resp.json()
    if (!resp.ok) throw new Error(result.error || 'Error al actualizar')
    // /actualizar reescribe "datos" completo: devolver las marcas propias del CRM (origenWeb, etc.)
    const extras = Object.fromEntries(Object.entries(cot.datos || {}).filter(([k]) => !CAMPOS_COTIZADOR.includes(k)))
    if (Object.keys(extras).length) {
      const { data: fila } = await db.from('cotizaciones').select('datos').eq('id', cot.id).single()
      await db.from('cotizaciones').update({ datos: { ...(fila?.datos || {}), ...extras } }).eq('id', cot.id)
    }
    await db.from('orden_eventos').insert({ cotizacion_id: cot.id, tipo: 'edicion', detalle: 'Cotización editada y PDF regenerado desde la ficha del cliente' })
    if (result.pdfBase64) {
      const blob = new Blob([Uint8Array.from(atob(result.pdfBase64), c => c.charCodeAt(0))], { type: 'application/pdf' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = `${cot.numero}.pdf`; a.click()
      URL.revokeObjectURL(a.href)
    }
    msg.className = 'msg-com ok'
    msg.textContent = `${cot.numero} guardada. Puedes seguir editando.`
    const ordenes = await cargarOrdenes(COLS_ORDEN + ',pdf_url,datos', q => q.eq('cliente_id', P.id))
    P.ordenes = ordenarPorVenta(ordenes)
    render(); cargarArchivos()
  } catch (err) {
    msg.className = 'msg-com err'
    msg.textContent = 'Error: ' + err.message
  } finally {
    btn.disabled = false; btn.textContent = 'Guardar y regenerar PDF'
  }
}

async function iniciar() {
  const session = await requireAuth()
  if (!session) return
  pintarUsuario(session)
  try { await cargarPerfil() } catch (err) { errorCarga(err, 'el cliente') }
}

iniciar()
