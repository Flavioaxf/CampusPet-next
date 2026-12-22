-- B-53 (teste de instalação com participantes, 18/12/2026): o telefone geral da instituição passa a
-- guardar o "+" do código do país, escolhido numa lista na tela de Configurações. Sem ele, um número
-- estrangeiro pode ser igual a um brasileiro com DDD, e o portal não saberia qual mostrar.
--
-- Só muda a validação de contatos gerais: aceita um "+" no começo e o conserva. Telefones já salvos,
-- sem "+", continuam válidos e não são alterados. O WhatsApp de adoção continua só com dígitos e DDI.
--
-- CREATE OR REPLACE conserva assinatura, dono e grants; o fechamento é reaplicado por segurança.
create or replace function app_private.validate_general_contacts(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_email text;
  v_phone text;
  v_address text;
  v_out jsonb := '{}'::jsonb;
begin
  if p is null or p = 'null'::jsonb then
    return v_out;
  end if;
  perform app_private.reject_unknown_keys(p, array['email', 'phone', 'address']);
  v_email := lower(app_private.opt_text(app_private.json_text(p, 'email'), 254, 'invalid_contact_email'));
  v_phone := app_private.opt_text(regexp_replace(coalesce(app_private.json_text(p, 'phone'), ''), '[\s().-]', '', 'g'),
                                  16, 'invalid_contact_phone');
  v_address := app_private.opt_text(app_private.json_text(p, 'address'), 200, 'invalid_contact_address');
  if v_email is not null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'invalid_contact_email' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object('email', v_email);
  end if;
  if v_phone is not null then
    if v_phone !~ '^\+?[0-9]{8,15}$' then
      raise exception 'invalid_contact_phone' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object('phone', v_phone);
  end if;
  if v_address is not null then
    v_out := v_out || jsonb_build_object('address', v_address);
  end if;
  return v_out;
end;
$$;

revoke all on function app_private.validate_general_contacts(jsonb) from public, anon, authenticated;
