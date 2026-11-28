// ── CATÁLOGO · productos y precios que lee el cotizador (catalogo_secciones / catalogo_productos) ──
// El cotizador de Railway los guarda en caché unos 10 minutos.

const TIPO = {
  base: ['Base', 'tag'], bordado1: ['1 bordado', 'tag tag-nuevo'], bordado2: ['2 bordados', 'tag tag-nuevo'],
  bordado3: ['3 bordados', 'tag tag-nuevo'], especial: ['Especial', 'tag tag-vip'], reflectivo: ['Reflectivo', 'tag tag-frecuente'], custom: ['', '']
}
const K = { secciones: [], q: '' }

async function cargar() {
  const [secs, prods] = await Promise.all([
    traerTodo(() => db.from('catalogo_secciones').select('*').order('orden')),
    traerTodo(() => db.from('catalogo_productos').select('*').order('orden'))
  ])
  K.secciones = secs.map(s => ({ ...s, productos: prods.filter(p => p.seccion_id === s.id) }))
  render()
}

function render() {
  const total = K.secciones.reduce((n, s) => n + s.productos.length, 0)
  document.getElementById('app').innerHTML = `
  <div class="cabeza">
    <div>
      <p class="ceja">Precios que usa el cotizador</p>
      <h1 class="titulo">Catálogo</h1>
      <div class="sub-cabeza"><span>${plural(K.secciones.length, 'sección', 'secciones')}</span><span class="sep"></span><span>${plural(total, 'producto', 'productos')}</span></div>
    </div>
    <div class="cabeza-acciones">
      <button type="button" class="btn btn-oro" onclick="abrirSeccion()">${I.mas} Nueva sección</button>
    </div>
  </div>
  <p class="aviso-com">Los cambios de aquí los usa el cotizador al armar cotizaciones (tarda unos 10 minutos en tomarlos). Los precios de la página web se manejan aparte.</p>
  <div class="filtros">
    <div class="fila-busqueda">
      <label class="buscar">${I.buscar}<span class="oculto">Buscar producto</span>
        <input type="search" placeholder="Buscar producto, precio o nota" value="${esc(K.q)}" oninput="buscar(this.value)" autocomplete="off">
      </label>
    </div>
  </div>
  <div id="zona-catalogo"></div>`
  renderSecciones()
}

function renderSecciones() {
  const q = sinAcentos(K.q.trim())
  const zona = document.getElementById('zona-catalogo')
  if (!K.secciones.length) {
    zona.innerHTML = `<div class="tabla-caja"><div class="vacio"><strong>No hay secciones todavía.</strong><button type="button" class="btn btn-oro" onclick="abrirSeccion()">Crear la primera</button></div></div>`
    return
  }
  const secs = K.secciones
    .map(s => ({ ...s, visibles: q ? s.productos.filter(p => sinAcentos([p.nombre, p.precio, p.notas].join(' ')).includes(q)) : s.productos }))
    .filter(s => !q || s.visibles.length)
  if (!secs.length) { zona.innerHTML = `<div class="tabla-caja"><div class="vacio"><strong>Ningún producto coincide.</strong>Prueba con otra palabra.</div></div>`; return }
  zona.innerHTML = secs.map(s => `
    <section class="bloque-cat">
      <div class="cat-cab">
        <div>
          <h2 class="seccion-titulo">${esc(s.nombre)} <span class="conteo">${s.productos.length}</span></h2>
          ${s.descripcion ? `<p class="nota-com">${esc(s.descripcion)}</p>` : ''}
        </div>
        <div class="acciones-fila">
          <button type="button" class="btn btn-chico" onclick="abrirProducto(null, '${s.id}')">${I.mas} Producto</button>
          <button type="button" class="btn-icono" onclick="abrirSeccion('${s.id}')" aria-label="Editar sección ${esc(s.nombre)}">${I.pluma}</button>
          <button type="button" class="btn-icono btn-peligro" onclick="eliminarSeccion('${s.id}')" aria-label="Eliminar sección ${esc(s.nombre)}">${I.basura}</button>
        </div>
      </div>
      <div class="tabla-caja">${s.visibles.length ? `<div class="tabla-scroll"><table class="t t-compacta t-catalogo">
        <thead><tr><th>Producto</th><th>Precio</th><th>Notas</th><th><span class="oculto">Acciones</span></th></tr></thead>
        <tbody>${s.visibles.map(p => {
          const [txt, clase] = TIPO[p.tipo] || TIPO.custom
          return `<tr>
            <td><strong>${esc(p.nombre)}</strong>${txt ? ` <span class="${clase}">${txt}</span>` : ''}</td>
            <td class="num col-precio">${esc(p.precio || '—')}</td>
            <td class="cli-meta col-notas">${esc(p.notas || '')}</td>
            <td class="der"><div class="acciones-fila">
              <button type="button" class="btn-icono" onclick="abrirProducto('${p.id}')" aria-label="Editar ${esc(p.nombre)}">${I.pluma}</button>
              <button type="button" class="btn-icono btn-peligro" onclick="eliminarProducto('${p.id}')" aria-label="Eliminar ${esc(p.nombre)}">${I.basura}</button>
            </div></td>
          </tr>`
        }).join('')}</tbody>
      </table></div>` : '<div class="vacio">Sin productos en esta sección.</div>'}</div>
    </section>`).join('')
}

function buscar(v) { K.q = v; renderSecciones() }

// ── Diálogos ──
function abrirDlg(id) { const d = document.getElementById(id); if (!d.open) d.showModal() }
function cerrarDlg(id) { document.getElementById(id).close() }
const buscarProducto = id => { for (const s of K.secciones) { const p = s.productos.find(x => x.id === id); if (p) return p } return null }

function abrirSeccion(id = null) {
  const s = id ? K.secciones.find(x => x.id === id) : null
  document.getElementById('sec-id').value = id || ''
  document.getElementById('sec-nombre').value = s?.nombre || ''
  document.getElementById('sec-desc').value = s?.descripcion || ''
  document.getElementById('sec-titulo').textContent = id ? 'Editar sección' : 'Nueva sección'
  abrirDlg('dlg-seccion')
  document.getElementById('sec-nombre').focus()
}

async function guardarSeccion() {
  const id = document.getElementById('sec-id').value
  const datos = { nombre: document.getElementById('sec-nombre').value.trim(), descripcion: document.getElementById('sec-desc').value.trim() }
  if (!datos.nombre) { alert('El nombre es obligatorio'); return }
  const btn = document.getElementById('btn-guardar-sec')
  btn.disabled = true
  const orden = K.secciones.length ? Math.max(...K.secciones.map(s => s.orden || 0)) + 1 : 1
  const { error } = id
    ? await db.from('catalogo_secciones').update(datos).eq('id', id)
    : await db.from('catalogo_secciones').insert({ ...datos, orden })
  btn.disabled = false
  if (error) { alert('Error: ' + error.message); return }
  cerrarDlg('dlg-seccion')
  toast(id ? 'Sección actualizada' : 'Sección creada')
  await cargar()
}

async function eliminarSeccion(id) {
  const s = K.secciones.find(x => x.id === id)
  const n = s?.productos.length || 0
  if (!confirm(n ? `¿Eliminar la sección "${s.nombre}" y sus ${n} productos? Esta acción no se puede deshacer.` : `¿Eliminar la sección "${s.nombre}"?`)) return
  const { error } = await db.from('catalogo_secciones').delete().eq('id', id)
  if (error) { alert('Error: ' + error.message); return }
  toast('Sección eliminada')
  await cargar()
}

function abrirProducto(id = null, seccionId = null) {
  const p = id ? buscarProducto(id) : null
  const sel = document.getElementById('prod-seccion')
  sel.innerHTML = K.secciones.map(s => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')
  sel.value = p?.seccion_id || seccionId || K.secciones[0]?.id || ''
  document.getElementById('prod-id').value = id || ''
  document.getElementById('prod-nombre').value = p?.nombre || ''
  document.getElementById('prod-precio').value = p?.precio || ''
  document.getElementById('prod-notas').value = p?.notas || ''
  document.getElementById('prod-tipo').value = p?.tipo || 'custom'
  document.getElementById('prod-titulo').textContent = id ? 'Editar producto' : 'Nuevo producto'
  abrirDlg('dlg-producto')
  document.getElementById('prod-nombre').focus()
}

async function guardarProducto() {
  const id = document.getElementById('prod-id').value
  const v = k => document.getElementById(k).value.trim()
  const datos = { nombre: v('prod-nombre'), precio: v('prod-precio'), notas: v('prod-notas'), tipo: v('prod-tipo'), seccion_id: v('prod-seccion') }
  if (!datos.nombre) { alert('El nombre es obligatorio'); return }
  const p = id ? buscarProducto(id) : null
  const sec = K.secciones.find(s => s.id === datos.seccion_id)
  // Al crear o al mover de sección, el producto va al final de la lista
  if (!p || p.seccion_id !== datos.seccion_id) datos.orden = sec?.productos.length ? Math.max(...sec.productos.map(x => x.orden || 0)) + 1 : 1
  const btn = document.getElementById('btn-guardar-prod')
  btn.disabled = true
  const { error } = id
    ? await db.from('catalogo_productos').update(datos).eq('id', id)
    : await db.from('catalogo_productos').insert(datos)
  btn.disabled = false
  if (error) { alert('Error: ' + error.message); return }
  cerrarDlg('dlg-producto')
  toast(id ? 'Producto actualizado' : 'Producto agregado')
  await cargar()
}

async function eliminarProducto(id) {
  const p = buscarProducto(id)
  if (!confirm(`¿Eliminar "${p?.nombre}"?`)) return
  const { error } = await db.from('catalogo_productos').delete().eq('id', id)
  if (error) { alert('Error: ' + error.message); return }
  toast('Producto eliminado')
  await cargar()
}

async function iniciar() {
  const session = await requireAuth()
  if (!session) return
  pintarUsuario(session)
  try { await cargar() } catch (err) { errorCarga(err, 'el catálogo') }
}

iniciar()
