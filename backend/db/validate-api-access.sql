-- Ejecutar con la cuenta de la API, sin suplantar un rol ni consultar datos.
SELECT
    current_user = session_user AND rolcanlogin
    AND pg_has_role('mindfest_app','USAGE')
    AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
    AND NOT pg_has_role('pg_read_all_data','MEMBER')
    AND NOT pg_has_role('pg_write_all_data','MEMBER')
    AND NOT pg_has_role('mindfest_backup','MEMBER')
    AS api_cuenta,

    NOT has_database_privilege(current_database(),'CREATE')
    AND NOT has_schema_privilege('public','CREATE')
    AND NOT has_schema_privilege('seguridad','CREATE')
    AND NOT has_table_privilege('public.usuario','DELETE,TRUNCATE')
    AS api_restricciones,

    -- Comprobar cada columna por separado. Una lista de permisos en
    -- has_*_privilege es verdadera si se concede cualquiera de ellos.
    (SELECT bool_and(has_column_privilege('seguridad.eventos',columna,'INSERT'))
     FROM unnest(ARRAY['metodo','ruta','usuario_id','rol','recurso_id','estado']) AS campos(columna))
    AND NOT has_column_privilege('seguridad.eventos','fecha','INSERT')
    AND NOT has_column_privilege('seguridad.eventos','id','INSERT')
    AND NOT has_any_column_privilege('seguridad.eventos','SELECT,UPDATE')
    AND NOT has_any_column_privilege('seguridad.cambios','SELECT,INSERT,UPDATE')
    AND NOT has_table_privilege('seguridad.eventos','DELETE,TRUNCATE')
    AND NOT has_table_privilege('seguridad.cambios','DELETE,TRUNCATE')
    AS api_auditoria,

    has_schema_privilege('public','USAGE') AND has_schema_privilege('seguridad','USAGE')
    AND (SELECT bool_and(has_table_privilege(tabla,permiso)) FROM (VALUES
        ('public.usuario','SELECT'), ('public.producto','SELECT'), ('public.producto','UPDATE'),
        ('public.pago_orden','SELECT'), ('public.pago_orden','INSERT'), ('public.pago_orden','UPDATE'),
        ('seguridad.factor','SELECT'), ('seguridad.factor','INSERT'), ('seguridad.factor','UPDATE')
    ) AS requeridos(tabla,permiso)) AS api_operaciones
FROM pg_roles WHERE rolname = current_user;
