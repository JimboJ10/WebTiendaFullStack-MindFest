-- Usar la misma cuenta que la API. Solo se escribe en una transacción de prueba.
BEGIN;
DO $$
BEGIN
    IF NOT pg_has_role('mindfest_app', 'USAGE')
        OR has_database_privilege(current_database(), 'CREATE')
        OR has_schema_privilege('public', 'CREATE')
        OR has_schema_privilege('seguridad', 'CREATE')
        OR has_table_privilege('seguridad.eventos', 'SELECT, UPDATE, DELETE, TRUNCATE')
        OR has_table_privilege('seguridad.cambios', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
        OR has_table_privilege('usuario', 'DELETE, TRUNCATE')
        OR has_table_privilege('mindfest_reports', 'usuario', 'SELECT')
        OR has_column_privilege('mindfest_reports', 'venta', 'usuarioid', 'SELECT')
        OR has_table_privilege('mindfest_backup', 'producto', 'INSERT, UPDATE, DELETE, TRUNCATE')
    THEN
        RAISE EXCEPTION 'Permisos inesperados para uno de los roles';
    END IF;
END $$;
SELECT 1 FROM public.usuario LIMIT 0;
SELECT 1 FROM public.producto LIMIT 0;
UPDATE public.producto SET stock = stock WHERE false;
INSERT INTO seguridad.eventos (metodo, ruta, estado) VALUES ('TEST', '/prueba', 200);
ROLLBACK;
