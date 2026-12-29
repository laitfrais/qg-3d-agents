-- Durcissement : lecture navigateur limitée au monde publié,
-- et RPC d'upsert live réservée au rôle service.

create table if not exists public.qg_app (
  id boolean primary key default true check (id),
  world_id uuid not null references public.worlds(id) on delete cascade
);

alter table public.qg_app enable row level security;

create or replace function public.qg_current_world()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select world_id from public.qg_app where id = true
$$;

revoke all on function public.qg_current_world() from public;
grant execute on function public.qg_current_world() to anon, authenticated, service_role;

drop policy if exists worlds_read on public.worlds;
drop policy if exists layouts_read on public.world_layouts;
drop policy if exists agents_read on public.agents;
drop policy if exists agent_state_read on public.agent_state;
drop policy if exists messages_read on public.agent_messages;
drop policy if exists screens_read on public.screens;
drop policy if exists metrics_read on public.metrics;
drop policy if exists metric_points_read on public.metric_points;
drop policy if exists live_data_read on public.live_data;

create policy worlds_read on public.worlds for select to anon, authenticated using (id = public.qg_current_world());
create policy layouts_read on public.world_layouts for select to anon, authenticated using (world_id = public.qg_current_world());
create policy agents_read on public.agents for select to anon, authenticated using (active = true and world_id = public.qg_current_world());
create policy agent_state_read on public.agent_state for select to anon, authenticated using (world_id = public.qg_current_world());
create policy messages_read on public.agent_messages for select to anon, authenticated using (world_id = public.qg_current_world());
create policy screens_read on public.screens for select to anon, authenticated using (world_id = public.qg_current_world());
create policy metrics_read on public.metrics for select to anon, authenticated using (world_id = public.qg_current_world());
create policy metric_points_read on public.metric_points for select to anon, authenticated using (world_id = public.qg_current_world());
create policy live_data_read on public.live_data for select to anon, authenticated using (world_id = public.qg_current_world());

revoke all on function public.qg_live_upsert(uuid, text, jsonb, text) from public;
revoke all on function public.qg_live_upsert(uuid, text, jsonb, text) from anon, authenticated;
grant execute on function public.qg_live_upsert(uuid, text, jsonb, text) to service_role;
