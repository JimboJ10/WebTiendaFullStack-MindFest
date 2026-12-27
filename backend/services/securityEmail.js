const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');

const events = new Map();
function define(names, severity, title, description, action) {
    for (const name of names.split(' ')) events.set(name, {severity, title, description, action});
}

define('redis_recovered', 'Informativa', 'Redis volvió a estar disponible',
    'La API volvió a tener disponibles las conexiones de sesiones y de avisos de revocación.',
    'Comprueba que el acceso a las cuentas funcione y revisa si la interrupción se repite.');
define('postgres_recovered', 'Informativa', 'PostgreSQL aceptó una nueva conexión',
    'Después de una desconexión, la API consiguió abrir una nueva conexión con la base de datos.',
    'Revisa las operaciones pendientes y confirma que no haya nuevos errores en los registros.');
define('redis_unavailable', 'Alta', 'Redis no respondió',
    'MindFest perdió la conexión con Redis. Algunas sesiones y límites de acceso podrían verse afectados.',
    'Comprueba que Redis esté en ejecución y que la API pueda conectarse. Busca redis_recovered o, tras reiniciar la API, redis_ready.');
define('redis_reconnecting', 'Media', 'Reconexión a Redis',
    'La API está intentando restablecer la conexión con Redis.',
    'Comprueba la estabilidad de la red y revisa los reinicios del servicio si el aviso se repite.');
define('postgres_disconnected', 'Alta', 'Conexión interrumpida con PostgreSQL',
    'Se perdió una conexión con la base de datos.', 'Comprueba el estado de PostgreSQL, la red y el número de conexiones disponibles.');
define('startup_failed', 'Alta', 'La API no pudo iniciarse',
    'El servidor no completó el arranque.', 'Revisa la configuración, las migraciones y la conexión con PostgreSQL y Redis antes de reiniciar.');
define('local_sessions', 'Alta', 'Sesiones locales en producción',
    'La API inició sin almacenamiento compartido de sesiones.', 'Revisa la configuración de Redis y comprueba que las instancias compartan las sesiones.');
define('http_5xx', 'Alta', 'Errores repetidos del servidor',
    'Varias solicitudes terminaron con errores internos.', 'Busca las solicitudes afectadas en el registro de la API y revisa el estado de sus dependencias.');
define('login_failed', 'Media', 'Varios inicios de sesión fallidos',
    'Los intentos fallidos alcanzaron el umbral de alerta. Esto por sí solo no confirma un acceso indebido.',
    'Revisa los accesos recientes y comprueba si hay inicios de sesión exitosos que no reconozcas.');
define('confirmation_failed', 'Alta', 'Confirmaciones administrativas fallidas',
    'Se rechazaron varias confirmaciones de operaciones sensibles.', 'Revisa las operaciones del panel y revoca las sesiones que no reconozcas.');
define('denied', 'Media', 'Accesos denegados repetidos',
    'Varias solicitudes no tenían los permisos necesarios.', 'Revisa los permisos del panel y los registros de acceso recientes.');
define('rate_limited', 'Media', 'Límite de solicitudes alcanzado',
    'La API limitó varias solicitudes en poco tiempo.', 'Comprueba si el tráfico es habitual o si algún cliente está repitiendo solicitudes.');
define('recovery_ip_limited recovery_address_limited', 'Media', 'Recuperaciones de contraseña limitadas',
    'Se aplicaron límites a las solicitudes de recuperación.', 'Revisa la frecuencia de solicitudes y comprueba si hay usuarios afectados.');
define('recovery_recipient_invalid', 'Media', 'Dirección de recuperación inválida',
    'No se pudo validar un destinatario para el restablecimiento.', 'Revisa la validación de direcciones y el registro de la cuenta por un canal autorizado.');
define('recovery_request_failed', 'Alta', 'Falló una solicitud de recuperación',
    'El servidor no completó una solicitud de restablecimiento.', 'Revisa los registros del servicio y la conexión con la base de datos.');
define('recovery_email_failed security_email_failed', 'Alta', 'No se pudo enviar un correo de seguridad',
    'Falló el envío de un aviso de cuenta o de recuperación.', 'Consulta los registros del proveedor de correo y verifica la configuración SMTP.');
define('audit_write_failed', 'Alta', 'Fallo de auditoría',
    'Una operación no pudo registrarse en la base de datos.', 'Revisa el espacio disponible, los permisos de escritura y la conexión con PostgreSQL.');
define('security_log_invalid_rotation', 'Media', 'Rotación de registros sin configurar correctamente',
    'El límite de tamaño o el número de históricos es inválido.', 'Corrige los valores de rotación en el entorno del proceso y reinícialo.');
define('security_log_write_failed security_log_queue_full', 'Alta', 'Registro de seguridad incompleto',
    'Algunos eventos no pudieron guardarse en el archivo de seguridad.', 'Consulta la salida de errores del proceso. Revisa el espacio, los permisos y la carga del disco.');
define('backup_failed backup_missing backup_stale', 'Alta', 'Respaldo pendiente de revisión',
    'Falló la creación de una copia o falta un respaldo reciente.', 'Revisa la tarea programada y la disponibilidad de PostgreSQL. Genera y verifica una copia nueva.');
define('backup_check_config_invalid backup_timestamp_invalid backup_check_failed backup_inspector_unavailable', 'Alta',
    'No se pudo comprobar el respaldo', 'La comprobación del respaldo no terminó correctamente.',
    'Revisa la fecha del sistema, la configuración de la tarea y la disponibilidad de pg_restore. Repite la comprobación.');
define('backup_verification_failed backup_inspection_failed restore_validation_failed', 'Alta', 'Respaldo sin validar',
    'Una copia no superó la verificación o la prueba de restauración.',
    'Conserva la última copia válida. Repite la comprobación en un entorno aislado antes de usar este respaldo.');
define('backup_status_invalid','Alta','Estado de respaldo ilegible',
    'No se pudo validar la fecha de la última copia.', 'Revisa el archivo de estado y ejecuta la verificación independiente.');
define('backup_archive_failed','Alta','Revisa la segunda copia',
    'No se completó el archivado del respaldo cifrado.', 'Comprueba el espacio y los permisos de la carpeta de destino. Conserva la copia local.');
define('disk_high','Alta','Poco espacio en disco',
    'La unidad de la API tiene al menos un 90 % de ocupación.', 'Revisa el crecimiento de registros y archivos. Verifica las copias antes de liberar espacio.');
define('memory_high','Alta','Uso elevado de memoria',
    'El sistema utiliza al menos el 95 % de la memoria.', 'Revisa el consumo de los procesos y los límites de memoria.');
define('resource_check_failed','Media','Métricas incompletas',
    'No se pudo medir el uso de recursos.', 'Comprueba el acceso a las métricas de la unidad y del sistema.');
define('postgres_probe_failed','Alta','PostgreSQL no responde',
    'La consulta de supervisión falló dos veces seguidas.', 'Revisa la disponibilidad y la capacidad del grupo de conexiones.');
define('redis_probe_failed','Alta','Redis no responde',
    'La comprobación de Redis falló dos veces seguidas.', 'Revisa las conexiones de sesiones y de suscripción.');
define('paypal_review','Alta','Pago de PayPal pendiente de revisión',
    'Se recibió un reembolso, una reversión o un aviso que no pudo asociarse a un pedido.',
    'Contrasta los avisos recientes y las órdenes marcadas para revisión con el panel de PayPal antes de ajustar la venta.');
define('paypal_signature_rejected','Media','Avisos de PayPal rechazados',
    'Varios avisos no superaron la verificación de firma.',
    'Comprueba el entorno y el ID de la suscripción en PayPal. Mantén activa la verificación de firmas.');
define('paypal_verification_failed','Alta','No se pudo verificar un aviso de PayPal',
    'El servicio no completó la verificación del aviso.',
    'Revisa las credenciales, el estado del proveedor y el historial de entregas en PayPal.');
define('unknown', 'Media', 'Evento de seguridad',
    'El monitor de MindFest registró una incidencia.', 'Consulta el registro de seguridad correspondiente a la fecha indicada.');

const colors = {Alta:['#9e2632','#fff0ef'], Media:['#854300','#fff2d8'], Informativa:['#155747','#e1f6ec']};
const date = new Intl.DateTimeFormat('es-ES', {
    day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', timeZoneName:'shortOffset'
});
let render, logo;
function securityEmail(item, {account = false, sample = false} = {}) {
    const event = events.has(item.event) ? item.event : 'unknown';
    const content = account ? {
        title:'Cambio en la seguridad de tu cuenta', description:item.event + '.',
        severity:item.event.startsWith('Se configuró') ? 'Informativa' : 'Alta',
        action:'Si reconoces esta acción, no necesitas hacer nada. Si no la reconoces, entra directamente en MindFest, cambia tu contraseña, cierra las demás sesiones y contacta con soporte.'
    } : events.get(event);
    const {title, description, action, severity} = content;
    const when = date.format(new Date(item.time || Date.now()));
    const count = Number.isSafeInteger(item.count) && item.count > 0 ? item.count : null;
    const reference = account ? '' : [event, count && `Eventos en la ventana de un minuto: ${count}`,
        /^[a-f0-9-]{36}$/i.test(item.requestId) && item.requestId].filter(Boolean).join(' · ');
    const banner = sample ? 'PRUEBA · Esta simulación no requiere ninguna acción.' : '';
    const subject = (sample ? '[PRUEBA] ' : '') + 'MindFest · ' + severity + ' · ' + title;
    const text = [banner, title, 'Gravedad: ' + severity, when, description, 'Acción recomendada', action, reference]
        .filter(Boolean).join('\n\n');
    try {
        render ||= ejs.compile(fs.readFileSync(path.join(__dirname,'securityEmail.ejs'),'utf8'));
        logo ||= fs.readFileSync(path.join(__dirname,'logoMindFest.png'));
        const cid = 'logo@mindfest.local';
        const html = render({...content, when, reference, banner, cid, colors:colors[severity]});
        return {subject, text, html, attachments:[{filename:'MindFest.png', content:logo, cid, contentType:'image/png'}]};
    } catch {
        // Un recurso ausente no debe impedir el aviso ni generar alertas recursivas.
        console.error(JSON.stringify({event:'security_email_template_failed', time:new Date().toISOString()}));
        return {subject, text};
    }
}
const labels = new Map([
    ['paypal_notice','Aviso de PayPal verificado'],
    ['admin_login_ok','Inicio de sesión en el panel'],['store_login_ok','Inicio de sesión en la tienda'],
    ['password_changed','Contraseña actualizada'],['password_reset','Contraseña restablecida'],
    ['mfa_enabled','Autenticación en dos pasos activada'],['mfa_disabled','Autenticación en dos pasos desactivada'],
    ['redis_ready','Redis conectado'],['alert_delivery_failed','Falló el envío de una alerta'],
    ['alert_email_unconfigured','Correo de alertas sin configurar']
]);
function eventTitle(event) {
    return events.get(event)?.title || labels.get(event) || 'Evento de seguridad';
}
module.exports = { securityEmail, eventTitle };
