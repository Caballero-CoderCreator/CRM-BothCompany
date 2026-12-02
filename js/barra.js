// ── Barra superior compartida del CRM (Resumen, Órdenes, Clientes, Comisiones, Más) ──
// Uso: <header class="top" id="barra" data-activo="clientes"></header><script src="js/barra.js"></script>
// Va justo después del <header> para que se pinte sin parpadeo. También maneja el botón
// "Instalar app" y el buscador global (Ctrl+K) de órdenes, clientes y solicitudes.
(function () {
  const h = document.getElementById('barra')
  if (!h) return
  const activo = h.dataset.activo || ''
  // En ordenes.html las vistas cambian sin recargar (navegar() vive en ordenes.js, que carga después)
  const enOrdenes = /\/(ordenes(\.html)?)?$/.test(location.pathname)
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
  const IC = {
    resumen: ic('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    orden: ic('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 12h6M10 16h4"/>'),
    produccion: ic('<path d="M3 21V10l5 3v-3l5 3V6l8 4v11z"/><path d="M7 17h2M12 17h2M17 17h1"/>'),
    cobros: ic('<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M16 15h2"/><path d="M6 6V4h11v2"/>'),
    clientes: ic('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20c-.5-2.6-1.9-4.3-3.8-5"/>'),
    comisiones: ic('<path d="M4 19h16"/><path d="M7 15l4-4 3 3 5-6"/><path d="M15 8h4v4"/>'),
    mas: ic('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
    actualizar: ic('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
    buscar: ic('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
    solicitud: ic('<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>')
  }
  // [clave, enlace, texto, icono, ¿vista de ordenes.html?]
  const ITEMS = [
    ['resumen', 'resumen.html', 'Resumen', IC.resumen],
    ['lista', 'ordenes.html', 'Órdenes', IC.orden, true],
    ['produccion', 'ordenes.html?vista=produccion', 'Producción', IC.produccion, true],
    ['cobros', 'ordenes.html?vista=cobros', 'Cobros', IC.cobros, true],
    ['clientes', 'clientes.html', 'Clientes', IC.clientes],
    ['comisiones', 'comisiones.html', 'Comisiones', IC.comisiones]
  ]
  const MAS = [
    ['solicitudes', 'leads.html', 'Solicitudes', 'Formularios que llegan de la web'],
    ['catalogo', 'catalogo.html', 'Catálogo', 'Productos y precios del cotizador']
  ]
  const nav = enOrdenes ? ' onclick="return navegar(event, this.href)"' : ''
  const enlace = ([k, href, txt, icono, vista]) =>
    `<a href="${href}"${vista ? ` data-vista="${k}"${nav}` : ''}${k === activo ? ' class="activo" aria-current="page"' : ''}>${icono}${txt}</a>`
  const enMas = MAS.some(([k]) => k === activo)

  h.innerHTML = `
    <div class="top-in">
      <a class="marca" href="resumen.html">
        <img src="img/both-blanco.svg" alt="BOTH" width="95" height="34">
        <span class="marca-sub">CRM<br>del taller</span>
      </a>
      <nav class="top-nav" aria-label="Secciones">${ITEMS.map(enlace).join('')}</nav>
      <details class="mas${enMas ? ' activo' : ''}">
        <summary>${IC.mas}Más</summary>
        <div class="mas-menu">${MAS.map(([k, href, txt, nota]) => `<a href="${href}"${k === activo ? ' aria-current="page"' : ''}>${txt}<span>${nota}</span></a>`).join('')}
          <button type="button" class="mas-accion" id="btn-instalar" hidden>Instalar como app<span>Abre el CRM en su propia ventana</span></button>
          <button type="button" class="mas-accion" data-actualizar>Actualizar la app<span>Carga la última versión publicada</span></button></div>
      </details>
      <div class="usuario">
        <button type="button" class="btn-buscar" id="btn-buscar" title="Buscar órdenes, clientes y solicitudes (Ctrl+K)">${IC.buscar}<span>Buscar</span><kbd>Ctrl K</kbd></button>
        <button type="button" class="btn-instalar btn-actualizar" id="btn-actualizar" data-actualizar hidden title="Hay una versión nueva del CRM">${IC.actualizar}Actualizar</button>
        <span class="avatar" id="avatar" aria-hidden="true">··</span>
        <span class="usuario-nombre" id="usuario-nombre"></span>
        <button type="button" class="btn-salir" onclick="logout()">Salir</button>
      </div>
    </div>`

  // Menú "Más": se cierra al hacer clic fuera o con Escape
  const mas = h.querySelector('.mas')
  document.addEventListener('click', e => { if (mas.open && !mas.contains(e.target)) mas.open = false })
  document.addEventListener('keydown', e => { if (e.key === 'Escape') mas.open = false })

  // ── Que la barra siempre quepa en un renglón sin encimarse ──
  // Mide el espacio real y compacta por pasos (ver CSS ".top.c1…c4"): c1 quita el nombre,
  // c2 el subtítulo y aprieta espacios, c3 los íconos, c4 baja las secciones a un 2.º renglón.
  // Se repite cada vez que cambia el tamaño de la barra o de sus partes: ancho de ventana,
  // fuentes que terminan de cargar, nombre del usuario, botón "Actualizar".
  const topIn = h.querySelector('.top-in')
  const NIVELES = ['c1', 'c2', 'c3', 'c4']
  // Cabe si ninguna parte se pasa del borde útil (sin contar el margen interno de la barra)
  function cabe() {
    const fin = topIn.getBoundingClientRect().right - parseFloat(getComputedStyle(topIn).paddingRight)
    return [...topIn.children].every(el => el.getBoundingClientRect().right <= fin + 1)
  }
  function ajustarBarra() {
    h.classList.remove(...NIVELES)
    for (const n of NIVELES) {
      if (cabe()) break
      h.classList.add(n)
    }
  }
  let ajustePendiente = 0
  const pedirAjuste = () => { cancelAnimationFrame(ajustePendiente); ajustePendiente = requestAnimationFrame(ajustarBarra) }
  const vigia = new ResizeObserver(pedirAjuste)
  ;[topIn, h.querySelector('.marca'), h.querySelector('.top-nav'), h.querySelector('.usuario')].forEach(el => vigia.observe(el))
  ajustarBarra()

  // Nombre e iniciales del usuario (lo llama cada página después de requireAuth)
  window.pintarUsuario = session => {
    const email = session?.user?.email || ''
    const nombre = session?.user?.user_metadata?.nombre || email.split('@')[0]
    document.getElementById('usuario-nombre').textContent = nombre
    const avatar = document.getElementById('avatar')
    avatar.title = nombre
    avatar.textContent =
      (nombre.replace(/[^a-zA-ZÁÉÍÓÚÑáéíóúñ ]/g, '').split(/\s+/).map(x => x[0]).join('').slice(0, 2) || 'BC').toUpperCase()
  }

  // ── Buscador global ──
  const escB = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const normB = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const dineroB = n => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const ETAPA_B = { borrador: 'Borrador', enviada: 'Enviada', aprobada: 'Aprobada', en_produccion: 'En producción', listo: 'Listo', entregado: 'Entregado', rechazada: 'Rechazada', eliminado: 'Papelera' }
  const dlg = document.createElement('dialog')
  dlg.className = 'dlg dlg-buscar'
  dlg.innerHTML = `
    <label class="buscar buscar-global">${IC.buscar}<span class="oculto">Buscar</span>
      <input type="search" id="bg-input" placeholder="Número de orden, cliente, contacto o teléfono" autocomplete="off">
      <kbd>Esc</kbd>
    </label>
    <div class="bg-resultados" id="bg-resultados" role="listbox"><p class="bg-vacio">Escribe para buscar en órdenes, clientes y solicitudes.</p></div>`
  document.body.appendChild(dlg)
  const input = dlg.querySelector('#bg-input')
  const caja = dlg.querySelector('#bg-resultados')
  let datos = null, cargando = null, sel = 0, enlaces = []

  async function todo(armar) {
    let filas = [], desde = 0
    for (;;) {
      const { data, error } = await armar().range(desde, desde + 999)
      if (error) throw error
      filas = filas.concat(data || [])
      if (!data || data.length < 1000) return filas
      desde += 1000
    }
  }
  function cargarDatos() {
    if (cargando) return cargando
    cargando = Promise.all([
      todo(() => db.from('v_ordenes').select('id,numero,cliente_nombre,cliente_empresa,cliente_telefono,estado,total,created_at,contacto:datos->>contacto').neq('estado', 'eliminado').order('created_at', { ascending: false })),
      todo(() => db.from('clientes').select('id,nombre,empresa,telefono,email').order('created_at', { ascending: false })),
      todo(() => db.from('leads').select('id,nombre,empresa,telefono,correo,estado,created_at').order('created_at', { ascending: false })).catch(() => [])
    ]).then(([ordenes, clientes, leads]) => {
      const dig = s => String(s || '').replace(/\D/g, '')
      // El cotizador a veces guarda a quien vende como "contacto"
      const vendedor = c => ['juan ramon caballero', 'carlos caballero'].includes(normB(c).trim().replace(/\s+/g, ' '))
      ordenes.forEach(o => { if (vendedor(o.contacto)) o.contacto = '' })
      datos = {
        ordenes: ordenes.map(o => ({ ...o, _b: normB([o.numero, o.cliente_nombre, o.cliente_empresa, o.contacto, dig(o.cliente_telefono)].join(' ')) })),
        clientes: clientes.map(c => ({ ...c, _b: normB([c.nombre, c.empresa, c.email, dig(c.telefono)].join(' ')) })),
        leads: leads.map(l => ({ ...l, _b: normB([l.nombre, l.empresa, l.correo, dig(l.telefono)].join(' ')) }))
      }
    }).catch(err => { cargando = null; caja.innerHTML = `<p class="bg-vacio">No se pudo cargar la búsqueda: ${escB(err.message)}</p>` })
    return cargando
  }

  function pintar() {
    const q = normB(input.value.trim())
    if (!q) { caja.innerHTML = '<p class="bg-vacio">Escribe para buscar en órdenes, clientes y solicitudes.</p>'; enlaces = []; return }
    if (!datos) { caja.innerHTML = '<p class="bg-vacio">Cargando…</p>'; return }
    // Cada palabra debe aparecer; "424" encuentra COT-424
    const partes = q.split(/\s+/).map(p => /^\d+$/.test(p) && p.length < 4 ? p.padStart(3, '0') : p)
    const coincide = x => partes.every(p => x._b.includes(p))
    const ordenes = datos.ordenes.filter(coincide).slice(0, 7)
    const clientes = datos.clientes.filter(coincide).slice(0, 5)
    const leads = datos.leads.filter(coincide).slice(0, 4)
    enlaces = []
    const fila = (href, titulo, sub, der) => {
      enlaces.push(href)
      return `<a href="${href}" class="bg-fila" role="option" data-i="${enlaces.length - 1}"><span><strong>${titulo}</strong><small>${sub}</small></span>${der ? `<em>${der}</em>` : ''}</a>`
    }
    const grupo = (titulo, html) => html ? `<div class="bg-grupo"><h3>${titulo}</h3>${html}</div>` : ''
    const html =
      grupo('Órdenes', ordenes.map(o => fila(`ordenes.html?id=${encodeURIComponent(o.id)}`, `${escB(o.numero)} · ${escB(o.cliente_nombre || o.cliente_empresa || 'Sin cliente')}`, `${ETAPA_B[o.estado] || escB(o.estado)}${o.contacto ? ' · ' + escB(o.contacto) : ''}`, dineroB(o.total))).join('')) +
      grupo('Clientes', clientes.map(c => fila(`cliente-perfil.html?id=${encodeURIComponent(c.id)}`, escB(c.nombre || c.empresa), [c.empresa && c.empresa !== c.nombre ? escB(c.empresa) : '', escB(c.telefono || ''), escB(c.email || '')].filter(Boolean).join(' · ') || 'Cliente', '')).join('')) +
      grupo('Solicitudes', leads.map(l => fila(`leads.html?q=${encodeURIComponent(l.telefono || l.nombre || '')}`, escB(l.nombre), [escB(l.empresa || ''), escB(l.telefono || '')].filter(Boolean).join(' · ') || 'Solicitud web', escB(l.estado))).join(''))
    caja.innerHTML = html || `<p class="bg-vacio">Nada coincide con "${escB(input.value.trim())}".</p>`
    sel = 0
    marcar()
  }
  function marcar() {
    caja.querySelectorAll('.bg-fila').forEach((a, i) => a.classList.toggle('sel', i === sel))
    caja.querySelector('.bg-fila.sel')?.scrollIntoView({ block: 'nearest' })
  }
  function abrir() {
    if (dlg.open) return
    dlg.showModal()
    input.select()
    cargarDatos().then(pintar)
  }
  input.addEventListener('input', pintar)
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!enlaces.length) return
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + enlaces.length) % enlaces.length
      marcar()
    } else if (e.key === 'Enter' && enlaces[sel]) {
      e.preventDefault()
      location.href = enlaces[sel]
    }
  })
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close() })
  document.getElementById('btn-buscar').addEventListener('click', abrir)
  document.addEventListener('keydown', e => {
    const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !escribiendo)) {
      e.preventDefault()
      abrir()
    }
  })

  // ── Actualizaciones ──
  // La app instalada no se recarga sola: una ventana abierta sigue con la versión vieja.
  // Cada despliegue de Netlify escribe version.json con el commit (ver netlify.toml) y pone
  // ?v=<commit> a los js/css. Si la versión publicada cambia con el CRM abierto, aparece
  // el botón dorado "Actualizar". En "Más" hay "Actualizar la app" para forzarlo a mano.
  const btnAct = document.getElementById('btn-actualizar')
  let versionAbierta = null
  async function versionPublicada() {
    try {
      const r = await fetch('version.json', { cache: 'no-store' })
      return r.ok ? ((await r.json()).v || null) : null   // sin version.json (local) no hace nada
    } catch { return null }
  }
  async function revisarVersion() {
    const v = await versionPublicada()
    if (!v) return
    if (!versionAbierta) versionAbierta = v
    else if (v !== versionAbierta) btnAct.hidden = false
  }
  async function actualizarApp(e) {
    const b = e.currentTarget
    b.disabled = true
    // Pide de nuevo al servidor cada js/css de la página (salta la copia guardada) y recarga
    const urls = [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')]
      .map(el => el.src || el.href).filter(u => u.startsWith(location.origin))
    await Promise.all(urls.map(u => fetch(u, { cache: 'reload' }).catch(() => null)))
    location.reload()
  }
  h.querySelectorAll('[data-actualizar]').forEach(b => b.addEventListener('click', actualizarApp))
  revisarVersion()
  setInterval(revisarVersion, 5 * 60 * 1000)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisarVersion() })

  // "Instalar como app" (en el menú Más): solo aparece cuando Chrome/Edge ofrece instalar el CRM
  const btn = document.getElementById('btn-instalar')
  if (window.matchMedia('(display-mode: standalone)').matches) return
  let aviso = null
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); aviso = e; btn.hidden = false })
  btn.addEventListener('click', async () => {
    if (!aviso) return
    btn.hidden = true
    mas.open = false
    aviso.prompt()
    await aviso.userChoice.catch(() => null)
    aviso = null
  })
  window.addEventListener('appinstalled', () => { btn.hidden = true; aviso = null })
})()
