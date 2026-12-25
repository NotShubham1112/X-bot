-- Tighten RLS evaluation, function privileges, and supporting indexes.
-- Applied to the X-bot Supabase project on 2026-12-25.

drop policy if exists "profile owner can read own profile" on public.profiles;
create policy "profile owner can read own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "profile owner can update own profile" on public.profiles;
create policy "profile owner can update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'content_posts','content_versions','research_items','design_assets',
    'agent_runs','agent_tasks','brand_memory','model_usage',
    'slack_deliveries','workflow_events'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', 'owner manages own ' || table_name, table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      'owner manages own ' || table_name, table_name
    );
  end loop;
end;
$$;

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create index if not exists agent_tasks_user_id_idx on public.agent_tasks (user_id);
create index if not exists content_versions_user_id_idx on public.content_versions (user_id);
create index if not exists design_assets_user_id_idx on public.design_assets (user_id);
create index if not exists model_usage_run_id_idx on public.model_usage (run_id);
create index if not exists model_usage_task_id_idx on public.model_usage (task_id);
create index if not exists slack_deliveries_run_id_idx on public.slack_deliveries (run_id);
create index if not exists slack_deliveries_user_id_idx on public.slack_deliveries (user_id);
create index if not exists workflow_events_user_id_idx on public.workflow_events (user_id);
