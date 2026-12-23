interface Identity {
  usuarioid: number;
  rol: string;
  requiresEnrollment?: boolean;
}

// No se transmite el perfil. Cada pestaña consulta su propia sesión en la API.
const signalKey = 'mindfest:session-change';

// Limpiar los datos persistentes que dejaron versiones anteriores.
export function clearStoredProfile(signedOut: boolean): void {
  try {
    for (const key of ['token', 'authToken', 'identity', 'usuarioid', 'nombres', 'email', 'rol', 'carrito']) {
      localStorage.removeItem(key);
    }
    if (signedOut) {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('resenaEmitida_') || ['compraRealizada', 'mensaje', 'mensajeTipo'].includes(key)) {
          localStorage.removeItem(key);
        }
      }
    }
  } catch { /* No depender de localStorage para recuperar el perfil. */ }
}

export function notifySessionChange(): void {
  try {
    localStorage.setItem(signalKey, '1');
    localStorage.removeItem(signalKey);
  } catch { /* Al volver a la pestaña también se consulta la sesión. */ }
}

export function watchSession(
  current: () => Identity | null,
  read: () => Promise<Identity | null>,
  leave: () => void
): void {
  let revision = 0;
  let timer: ReturnType<typeof setTimeout>;
  function schedule(): void {
    const previous = current();
    const ticket = ++revision;
    clearTimeout(timer);
    if (!previous) return;
    timer = setTimeout(async () => {
      if (current() !== previous) return;
      let active: Identity | null;
      try { active = await read(); }
      catch { return; } // Un fallo de red no confirma un cierre de sesión.
      if (ticket !== revision || current() !== previous) return;
      if (!active || active.usuarioid !== previous.usuarioid || active.rol !== previous.rol ||
          !!active.requiresEnrollment !== !!previous.requiresEnrollment) leave();
    }, 50);
  }
  window.addEventListener('storage', event => {
    if (event.key === signalKey && event.newValue === '1') schedule();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) schedule(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule();
  });
}
