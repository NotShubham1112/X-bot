-- Content Studio initial schema.
-- Apply with Supabase CLI or SQL Editor. All user-owned tables use RLS.
-- The service-role key is server-only; never ship it to the browser.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.content_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content_date date not null,
  slot_number smallint not null check (slot_number between 1 and 5),
  title text not null,
  category text not null,
  content_type text not null default 'technical-post',
  body text not null default '',
  notes text not null default '',
  status text not null default 'generated'
    check (status in ('delivered', 'generated', 'in_review', 'needs_attention', 'planned')),
  quality_score numeric(4,2) check (quality_score between 0 and 10),
  source_ids uuid[] not null default '{}',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, content_date, slot_number)
);

create table if not exists public.content_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.content_posts(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  title text not null,
  body text not null,
  change_note text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (post_id, version_number)
);

create table if not exists public.research_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null,
  summary text not null default '',
  url text not null,
  domain text not null default '',
  publication_date date,
  discovered_at timestamptz not null default timezone('utc', now()),
  category text not null,
  verification text not null default 'unverified'
    check (verification in ('verified', 'unverified', 'disputed')),
  relevance numeric(4,2) check (relevance between 0 and 10),
  key_points jsonb not null default '[]',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, url)
);

create table if not exists public.design_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid references public.content_posts(id) on delete set null,
  title text not null,
  asset_type text not null check (asset_type in ('svg', 'png')),
  storage_path text not null,
  mime_type text not null,
  width integer,
  height integer,
  file_size_bytes bigint,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trigger text not null default 'manual' check (trigger in ('manual', 'schedule', 'retry')),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed', 'paused', 'cancelled')),
  started_at timestamptz,
  completed_at timestamptz,
  posts_created integer not null default 0,
  total_cost_usd numeric(12,6) not null default 0,
  error_message text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.agent_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  run_id uuid not null references public.agent_runs(id) on delete cascade,
  agent_key text not null,
  task_key text not null,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed', 'skipped')),
  input jsonb not null default '{}',
  output jsonb,
  error_message text,
  attempts integer not null default 0,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (run_id, task_key)
);

create table if not exists public.brand_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  memory_key text not null,
  group_name text not null check (group_name in ('textual', 'visual', 'project', 'research')),
  title text not null,
  content text not null default '',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, memory_key)
);

create table if not exists public.model_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  run_id uuid references public.agent_runs(id) on delete set null,
  task_id uuid references public.agent_tasks(id) on delete set null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(12,6) not null default 0,
  latency_ms integer,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.slack_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  run_id uuid references public.agent_runs(id) on delete set null,
  destination_id text not null,
  status text not null default 'pending'
    check (status in ('pending', 'delivered', 'failed')),
  slack_message_ts text,
  error_message text,
  delivered_at timestamptz,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.workflow_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  run_id uuid references public.agent_runs(id) on delete cascade,
  event_type text not null,
  message text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists content_posts_user_date_idx
  on public.content_posts (user_id, content_date desc);
create index if not exists research_items_user_discovered_idx
  on public.research_items (user_id, discovered_at desc);
create index if not exists agent_runs_user_created_idx
  on public.agent_runs (user_id, created_at desc);
create index if not exists agent_tasks_run_status_idx
  on public.agent_tasks (run_id, status);
create index if not exists design_assets_post_idx
  on public.design_assets (post_id);
create index if not exists model_usage_user_created_idx
  on public.model_usage (user_id, created_at desc);
create index if not exists workflow_events_run_created_idx
  on public.workflow_events (run_id, created_at);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'content_posts', 'content_versions', 'research_items',
    'design_assets', 'agent_runs', 'agent_tasks', 'brand_memory',
    'model_usage', 'slack_deliveries', 'workflow_events'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end;
$$;

create policy "profile owner can read own profile" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profile owner can update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'content_posts', 'content_versions', 'research_items', 'design_assets',
    'agent_runs', 'agent_tasks', 'brand_memory', 'model_usage',
    'slack_deliveries', 'workflow_events'
  ]
  loop
    execute format(
      'create policy "owner manages own %I" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
      table_name, table_name
    );
  end loop;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger content_posts_set_updated_at before update on public.content_posts
  for each row execute function public.set_updated_at();
create trigger agent_runs_set_updated_at before update on public.agent_runs
  for each row execute function public.set_updated_at();
create trigger agent_tasks_set_updated_at before update on public.agent_tasks
  for each row execute function public.set_updated_at();
create trigger brand_memory_set_updated_at before update on public.brand_memory
  for each row execute function public.set_updated_at();
