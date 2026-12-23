// Estado de presentación por pestaña. La API valida el desafío y sus límites.
const key = 'mindfest:2fa';
const duration = 300_000;
export const maxAttempts = 5;
type Pending = { expires: number; attempts: number };
let memory: Pending | null = null;

export function clearLegacyLogin(): void {
  try {
    for (const name of ['loginTemporal', 'temp_email', 'temp_password']) sessionStorage.removeItem(name);
  } catch { /* El acceso puede estar deshabilitado. */ }
}

export function endSecondFactor(): void {
  memory = null;
  clearLegacyLogin();
  try { sessionStorage.removeItem(key); } catch { /* Sin almacenamiento. */ }
}

function save(expires: number, attempts: number): void {
  memory = { expires, attempts };
  try { sessionStorage.setItem(key, JSON.stringify(memory)); } catch { /* Solo en memoria. */ }
}

export function beginSecondFactor(): void {
  endSecondFactor();
  save(Date.now() + duration, 0);
}

export function pendingSecondFactor(): Pending | null {
  let state = memory;
  if (!state) {
    try { state = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { state = null; }
  }
  const now = Date.now();
  if (!state || !Number.isSafeInteger(state.expires) || state.expires <= now ||
      state.expires > now + duration || !Number.isInteger(state.attempts) ||
      state.attempts < 0 || state.attempts >= maxAttempts) {
    endSecondFactor();
    return null;
  }
  return { expires: state.expires, attempts: state.attempts };
}

export function mustRestartLogin(error: { status: number; error?: { restartLogin?: boolean } }): boolean {
  return (error.status === 401 || error.status === 429) && error.error?.restartLogin === true;
}

export function recordFailedCode(): number {
  const state = pendingSecondFactor();
  if (!state || state.attempts + 1 >= maxAttempts) {
    endSecondFactor();
    return maxAttempts;
  }
  save(state.expires, state.attempts + 1);
  return state.attempts + 1;
}
