-- Ejecutar como propietario tras restaurar roles con identificadores explícitos.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.rol IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE
    candidate bigint;
    next_free bigint;
BEGIN
    IF pg_get_serial_sequence('public.rol','rolid') IS DISTINCT FROM 'public.rol_rolid_seq' THEN
        RAISE EXCEPTION 'Comprueba la secuencia de roles antes de continuar';
    END IF;
    SELECT last_value + CASE WHEN is_called THEN 1 ELSE 0 END
        INTO candidate FROM public.rol_rolid_seq;
    IF EXISTS (SELECT FROM public.rol WHERE rolid = candidate) THEN
        SELECT max(rolid)::bigint + 1 INTO next_free FROM public.rol;
        EXECUTE format('ALTER SEQUENCE public.rol_rolid_seq RESTART WITH %s', next_free);
    END IF;
END;
$$;
COMMIT;
