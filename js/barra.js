// ── Barra superior compartida del CRM (Resumen, Órdenes, Clientes, Comisiones, Más) ──
// Uso: <header class="top" id="barra" data-activo="clientes"></header><script src="js/barra.js"></script>
// Va justo después del <header> para que se pinte sin parpadeo. También maneja el botón "Instalar app".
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
    instalar: ic('<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>')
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
    ['leads.html', 'Solicitudes', 'Formularios que llegan de la web'],
    ['catalogo.html', 'Catálogo', 'Productos y precios del cotizador']
  ]
  const nav = enOrdenes ? ' onclick="return navegar(event, this.href)"' : ''
  const enlace = ([k, href, txt, icono, vista]) =>
    `<a href="${href}"${vista ? ` data-vista="${k}"${nav}` : ''}${k === activo ? ' class="activo" aria-current="page"' : ''}>${icono}${txt}</a>`

  h.innerHTML = `
    <div class="top-in">
      <a class="marca" href="ordenes.html"${enOrdenes ? nav : ''}>
        <img src="img/both-blanco.svg" alt="BOTH" width="95" height="34">
        <span class="marca-sub">CRM<br>del taller</span>
      </a>
      <nav class="top-nav" aria-label="Secciones">${ITEMS.map(enlace).join('')}</nav>
      <details class="mas">
        <summary>${IC.mas}Más</summary>
        <div class="mas-menu">${MAS.map(([href, txt, nota]) => `<a href="${href}">${txt}<span>${nota}</span></a>`).join('')}</div>
      </details>
      <div class="usuario">
        <button type="button" class="btn-instalar" id="btn-instalar" hidden>${IC.instalar}Instalar app</button>
        <span class="avatar" id="avatar" aria-hidden="true">··</span>
        <span class="usuario-nombre" id="usuario-nombre"></span>
        <button type="button" class="btn-salir" onclick="logout()">Salir</button>
      </div>
    </div>`

  // Menú "Más": se cierra al hacer clic fuera o con Escape
  const mas = h.querySelector('.mas')
  document.addEventListener('click', e => { if (mas.open && !mas.contains(e.target)) mas.open = false })
  document.addEventListener('keydown', e => { if (e.key === 'Escape') mas.open = false })

  // Nombre e iniciales del usuario (lo llama cada página después de requireAuth)
  window.pintarUsuario = session => {
    const email = session?.user?.email || ''
    const nombre = session?.user?.user_metadata?.nombre || email.split('@')[0]
    document.getElementById('usuario-nombre').textContent = nombre
    document.getElementById('avatar').textContent =
      (nombre.replace(/[^a-zA-ZÁÉÍÓÚÑáéíóúñ ]/g, '').split(/\s+/).map(x => x[0]).join('').slice(0, 2) || 'BC').toUpperCase()
  }

  // "Instalar app": solo aparece cuando Chrome/Edge ofrece instalar el CRM como aplicación
  const btn = document.getElementById('btn-instalar')
  if (window.matchMedia('(display-mode: standalone)').matches) return
  let aviso = null
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); aviso = e; btn.hidden = false })
  btn.addEventListener('click', async () => {
    if (!aviso) return
    btn.hidden = true
    aviso.prompt()
    await aviso.userChoice.catch(() => null)
    aviso = null
  })
  window.addEventListener('appinstalled', () => { btn.hidden = true; aviso = null })
})()
