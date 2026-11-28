async function requireAuth() {
  const { data: { session } } = await db.auth.getSession()
  if (!session) {
    // Recordar a dónde iba para volver ahí después de entrar
    try { sessionStorage.setItem('volver', location.pathname + location.search) } catch (e) {}
    window.location.href = '/index.html'
    return null
  }
  return session
}

async function mostrarUsuario() {
  const { data: { session } } = await db.auth.getSession()
  const el = document.getElementById('nav-user-email')
  if (el && session) el.textContent = session.user.email
}

async function logout() {
  await db.auth.signOut()
  window.location.href = '/index.html'
}

async function loginConEmail(email, password) {
  const { error } = await db.auth.signInWithPassword({ email, password })
  if (error) throw error
  let destino = '/dashboard.html'
  try {
    const v = sessionStorage.getItem('volver')
    if (v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/index.html')) destino = v
    sessionStorage.removeItem('volver')
  } catch (e) {}
  window.location.href = destino
}
