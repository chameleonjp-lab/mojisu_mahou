begin;
create schema if not exists private;
create table private.mojisu_contract_v1 (
  public_key text primary key,
  proof jsonb not null,
  sealed_at timestamptz not null default now()
);
alter table private.mojisu_contract_v1 enable row level security;
revoke all on private.mojisu_contract_v1 from public, anon, authenticated;
create function public.mojisu_seal_v1(p_proof jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare saved jsonb;
begin
  insert into private.mojisu_contract_v1(public_key,proof)
    values (p_proof->>'key',p_proof) on conflict(public_key) do nothing;
  select proof into strict saved from private.mojisu_contract_v1 where public_key=p_proof->>'key';
  return saved;
end;
$$;
revoke all on function public.mojisu_seal_v1(jsonb) from public, anon, authenticated;
grant execute on function public.mojisu_seal_v1(jsonb) to service_role;
commit;
