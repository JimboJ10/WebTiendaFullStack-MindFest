// El fragmento no se envía al servidor HTTP. Mantenerlo hasta terminar
// permite recargar el formulario sin guardar el código en Web Storage.
export function recoveryToken(fragment: string | null): string {
  const values = new URLSearchParams(fragment ?? '').getAll('token');
  return values.length === 1 ? values[0] : '';
}

export function prepareRecoveryLink(page: Window): void {
  const url = new URL(page.location.href);
  if (url.pathname !== '/restablecer-password' || !url.searchParams.has('token')) return;
  const tokens = url.searchParams.getAll('token');
  url.searchParams.delete('token');
  const hash = new URLSearchParams(url.hash.slice(1));
  if (tokens.length === 1 && tokens[0] && !hash.has('token')) {
    hash.set('token', tokens[0]);
  } else {
    hash.delete('token');
  }
  url.hash = hash.toString();
  page.history.replaceState(page.history.state, '', url.href);
}

export function clearRecoveryLink(page: Window): void {
  const url = new URL(page.location.href);
  if (url.pathname !== '/restablecer-password') return;
  url.searchParams.delete('token');
  url.hash = '';
  page.history.replaceState(page.history.state, '', url.href);
}
