-- Solo metadatos. No leer filas de clientes, credenciales ni registros de auditoría.
SELECT
    (SELECT count(*) = 3 AND bool_and(NOT (rolcanlogin OR rolsuper OR rolcreatedb
        OR rolcreaterole OR rolreplication OR rolbypassrls))
     FROM pg_roles WHERE rolname IN ('mindfest_app','mindfest_reports','mindfest_backup')) AS roles,

    has_column_privilege('mindfest_app','seguridad.eventos','estado','INSERT')
    AND NOT has_table_privilege('mindfest_app','seguridad.eventos','SELECT,UPDATE,DELETE,TRUNCATE')
    AND NOT has_table_privilege('mindfest_app','seguridad.cambios','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    AND NOT has_any_column_privilege('mindfest_reports','public.usuario','SELECT')
    AND NOT has_column_privilege('mindfest_reports','public.venta','usuarioid','SELECT')
    AND has_table_privilege('mindfest_backup','public.producto','SELECT')
    AND NOT has_table_privilege('mindfest_backup','public.producto','INSERT,UPDATE,DELETE,TRUNCATE')
    AS permisos,

    NOT EXISTS (
        SELECT FROM unnest(ARRAY['usuario','rol_usuario','usuario_permiso','rol','permiso',
            'empleado','producto','inventario','venta','orden_compra','promocion',
            'configuracion_sistema','asiento_contable']) AS tabla(nombre)
        WHERE NOT EXISTS (
            SELECT FROM pg_trigger WHERE tgrelid = to_regclass('public.' || tabla.nombre)
              -- AFTER por fila, para INSERT, DELETE y UPDATE (1 + 4 + 8 + 16).
              AND tgname = 'mindfest_cambio' AND tgenabled IN ('O','A') AND tgtype = 29
              AND tgfoid = to_regprocedure('seguridad.registrar_cambio()')
        )
    ) AS auditoria,

    EXISTS (SELECT FROM pg_trigger WHERE tgrelid = 'public.producto'::regclass
        AND tgname = 'stock_historial' AND tgenabled IN ('O','A')
        AND tgfoid = to_regprocedure('seguridad.registrar_stock()')) AS inventario,

    EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'seguridad.factor'::regclass
        AND contype = 'f' AND confrelid = 'public.usuario'::regclass AND convalidated
        AND confdeltype = 'c') AS segundo_factor,

    (SELECT count(*) = 3 FROM pg_index
        WHERE indisunique AND indisvalid AND indisready AND (indrelid,indexrelid) IN (
            ('public.venta'::regclass,'public.venta_pago_unico'::regclass),
            ('public.carrito'::regclass,'public.carrito_usuario_producto'::regclass),
            ('public.pago_orden'::regclass,'public.reserva_por_usuario'::regclass)))
    AND (SELECT count(DISTINCT conrelid) = 4 FROM pg_constraint
        WHERE conname = 'checkout_importes' AND contype = 'c' AND convalidated
        AND conrelid IN ('public.venta'::regclass,'public.producto'::regclass,
            'public.carrito'::regclass,'public.detalleventa'::regclass)) AS pagos;
