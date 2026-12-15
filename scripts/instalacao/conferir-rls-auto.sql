-- Devolve aberta = true se visitantes (anon) ou a equipe (authenticated)
-- ainda puderem chamar public.rls_auto_enable().
select coalesce(bool_or(has_function_privilege(v.papel, 'public.rls_auto_enable()', 'execute')), false) as aberta
from (values ('anon'), ('authenticated')) as v(papel)
where to_regprocedure('public.rls_auto_enable()') is not null;
