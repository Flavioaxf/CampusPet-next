-- Parte 2.5 do manual: a opção de RLS automático do Supabase cria esta função,
-- que qualquer visitante poderia chamar. Fecha o acesso, se a função existir.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;
