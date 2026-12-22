const entities: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
};

// Solo para texto HTML y atributos entre comillas, nunca para URL, JS o CSS.
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => entities[char]);
}

interface Toast {
  show(options: { title?: string; message?: string }): unknown;
}

// Todos los tipos de aviso de iziToast delegan en show.
// Los botones fijos de la interfaz conservan sus etiquetas y callbacks.
export function protectToasts(toast: Toast): void {
  const show = toast.show.bind(toast);
  toast.show = options => show({
    ...options,
    title: escapeHtml(options.title),
    message: escapeHtml(options.message)
  });
}
