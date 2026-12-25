-- Durable, idempotent agent-run queue and worker task lifecycle.
-- Existing runs remain valid: idempotency keys and task leases are nullable for legacy records.

alter table public.agent_runs
  add column if not exists idempotency_key text;

create unique index if not exists agent_runs_user_idempotency_key_idx
  on public.agent_runs (user_id, idempotency_key)
  where idempotency_key is not null;

alter table public.agent_tasks
  add column if not exists sequence_number integer,
  add column if not exists claimed_by text,
  add column if not exists claim_token uuid,
  add column if not exists lease_expires_at timestamptz;

with numbered_tasks as (
  select id, row_number() over (partition by run_id order by created_at, id) - 1 as sequence_number
  from public.agent_tasks
  where sequence_number is null
)
update public.agent_tasks as task
set sequence_number = numbered_tasks.sequence_number
from numbered_tasks
where task.id = numbered_tasks.id;

alter table public.agent_tasks
  alter column sequence_number set default 0,
  alter column sequence_number set not null;

create unique index if not exists agent_tasks_run_sequence_idx
  on public.agent_tasks (run_id, sequence_number);

create index if not exists agent_tasks_queue_lease_idx
  on public.agent_tasks (status, lease_expires_at, created_at);

create or replace function public.queue_agent_run(
  p_user_id uuid,
  p_trigger text,
  p_idempotency_key text,
  p_tasks jsonb
)
returns jsonb
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  v_run_id uuid;
  v_created boolean := false;
  v_task_count integer := 0;
  v_item jsonb;
  v_input jsonb;
  v_agent_key text;
  v_task_key text;
  v_ordinality bigint;
begin
  if p_user_id is null then
    raise exception 'A user ID is required';
  end if;
  if p_trigger is null or p_trigger not in ('manual', 'schedule', 'retry') then
    raise exception 'Invalid run trigger';
  end if;
  if p_idempotency_key is null
     or length(btrim(p_idempotency_key)) < 16
     or length(p_idempotency_key) > 200 then
    raise exception 'The idempotency key must contain between 16 and 200 characters';
  end if;
  if p_tasks is null
     or jsonb_typeof(p_tasks) is distinct from 'array'
     or jsonb_array_length(p_tasks) < 1
     or jsonb_array_length(p_tasks) > 20 then
    raise exception 'A run must contain between 1 and 20 tasks';
  end if;

  insert into public.agent_runs (user_id, "trigger", status, idempotency_key)
  values (p_user_id, p_trigger, 'queued', p_idempotency_key)
  on conflict (user_id, idempotency_key)
    where idempotency_key is not null
    do nothing
  returning id into v_run_id;

  if v_run_id is null then
    select id into v_run_id
    from public.agent_runs
    where user_id = p_user_id and idempotency_key = p_idempotency_key;

    select count(*)::integer into v_task_count
    from public.agent_tasks
    where user_id = p_user_id and run_id = v_run_id;

    return jsonb_build_object(
      'run_id', v_run_id,
      'created', false,
      'task_count', v_task_count
    );
  end if;

  v_created := true;

  for v_item, v_ordinality in
    select value, ordinality
    from jsonb_array_elements(p_tasks) with ordinality as task(value, ordinality)
  loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Each task must be a JSON object';
    end if;

    v_agent_key := nullif(btrim(v_item ->> 'agentKey'), '');
    v_task_key := nullif(btrim(v_item ->> 'taskKey'), '');
    v_input := coalesce(v_item -> 'input', '{}'::jsonb);

    if v_agent_key is null or length(v_agent_key) > 100 then
      raise exception 'Each task requires a valid agent key';
    end if;
    if v_task_key is null or length(v_task_key) > 100 then
      raise exception 'Each task requires a valid task key';
    end if;
    if jsonb_typeof(v_input) is distinct from 'object' then
      raise exception 'Task input must be a JSON object';
    end if;

    insert into public.agent_tasks (
      user_id, run_id, agent_key, task_key, sequence_number, status, input
    )
    values (
      p_user_id, v_run_id, v_agent_key, v_task_key,
      (v_ordinality - 1)::integer, 'queued', v_input
    );

    v_task_count := v_task_count + 1;
  end loop;

  insert into public.workflow_events (user_id, run_id, event_type, message, details)
  values (
    p_user_id,
    v_run_id,
    'run.queued',
    'Manual run queued with ' || v_task_count::text || ' sequential pipeline tasks.',
    jsonb_build_object('task_count', v_task_count, 'trigger', p_trigger)
  );

  return jsonb_build_object(
    'run_id', v_run_id,
    'created', v_created,
    'task_count', v_task_count
  );
end;
$function$;

create or replace function public.claim_next_agent_task(
  p_worker_id text,
  p_run_id uuid default null,
  p_lease_seconds integer default 900
)
returns jsonb
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  v_task public.agent_tasks%rowtype;
  v_previous_status text;
begin
  if p_worker_id is null or length(btrim(p_worker_id)) < 1 or length(p_worker_id) > 128 then
    raise exception 'A worker ID between 1 and 128 characters is required';
  end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 3600 then
    raise exception 'Task lease must be between 30 and 3600 seconds';
  end if;

  select task.*
  into v_task
  from public.agent_tasks as task
  join public.agent_runs as run
    on run.id = task.run_id and run.user_id = task.user_id
  where run.status in ('queued', 'running', 'paused')
    and (p_run_id is null or task.run_id = p_run_id)
    and (
      task.status = 'queued'
      or (
        task.status = 'running'
        and (task.lease_expires_at is null or task.lease_expires_at <= now())
      )
    )
    and task.sequence_number = (
      select min(previous.sequence_number)
      from public.agent_tasks as previous
      where previous.run_id = task.run_id
        and previous.status not in ('completed', 'skipped')
    )
  order by run.created_at asc, task.sequence_number asc
  for update of task skip locked
  limit 1;

  if not found then
    return null;
  end if;

  v_previous_status := v_task.status;

  update public.agent_tasks
  set status = 'running',
      attempts = attempts + 1,
      started_at = now(),
      completed_at = null,
      error_message = null,
      claimed_by = p_worker_id,
      claim_token = gen_random_uuid(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      updated_at = now()
  where id = v_task.id
  returning * into v_task;

  update public.agent_runs
  set status = 'running',
      started_at = coalesce(started_at, now()),
      completed_at = null,
      error_message = null,
      updated_at = now()
  where id = v_task.run_id;

  insert into public.workflow_events (user_id, run_id, event_type, message, details)
  values (
    v_task.user_id,
    v_task.run_id,
    case when v_previous_status = 'running' then 'task.reclaimed' else 'task.claimed' end,
    'Worker ' || p_worker_id || ' claimed task ' || v_task.task_key || '.',
    jsonb_build_object(
      'task_id', v_task.id,
      'task_key', v_task.task_key,
      'agent_key', v_task.agent_key,
      'attempt', v_task.attempts,
      'worker_id', p_worker_id,
      'lease_expires_at', v_task.lease_expires_at
    )
  );

  return jsonb_build_object(
    'task_id', v_task.id,
    'user_id', v_task.user_id,
    'run_id', v_task.run_id,
    'agent_key', v_task.agent_key,
    'task_key', v_task.task_key,
    'sequence_number', v_task.sequence_number,
    'input', v_task.input,
    'attempts', v_task.attempts,
    'claim_token', v_task.claim_token,
    'lease_expires_at', v_task.lease_expires_at
  );
end;
$function$;

create or replace function public.complete_agent_task(
  p_task_id uuid,
  p_claim_token uuid,
  p_status text,
  p_output jsonb default null,
  p_error_message text default null
)
returns jsonb
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  v_task public.agent_tasks%rowtype;
  v_has_failure boolean := false;
  v_run_error text;
  v_run_status text;
begin
  if p_task_id is null or p_claim_token is null then
    raise exception 'Task ID and claim token are required';
  end if;
  if p_status is null or p_status not in ('completed', 'failed', 'skipped') then
    raise exception 'Task result must be completed, failed, or skipped';
  end if;
  if p_output is not null and (
    jsonb_typeof(p_output) is distinct from 'object'
    or octet_length(p_output::text) > 100000
  ) then
    raise exception 'Task output must be a JSON object no larger than 100 KB';
  end if;
  if p_error_message is not null and length(p_error_message) > 1000 then
    raise exception 'Task error message is limited to 1000 characters';
  end if;

  update public.agent_tasks
  set status = p_status,
      output = p_output,
      error_message = case
        when p_status = 'failed' then coalesce(nullif(btrim(p_error_message), ''), 'Task execution failed.')
        else null
      end,
      completed_at = now(),
      claimed_by = null,
      claim_token = null,
      lease_expires_at = null,
      updated_at = now()
  where id = p_task_id
    and status = 'running'
    and claim_token = p_claim_token
    and lease_expires_at > now()
  returning * into v_task;

  if not found then
    raise exception 'Task claim is missing, expired, or already completed';
  end if;

  insert into public.workflow_events (user_id, run_id, event_type, message, details)
  values (
    v_task.user_id,
    v_task.run_id,
    'task.' || p_status,
    'Task ' || v_task.task_key || ' ' || p_status || '.',
    jsonb_build_object(
      'task_id', v_task.id,
      'task_key', v_task.task_key,
      'agent_key', v_task.agent_key,
      'attempt', v_task.attempts
    )
  );

  if p_status = 'failed' then
    update public.agent_runs
    set status = 'failed',
        completed_at = now(),
        error_message = left(coalesce(nullif(btrim(p_error_message), ''), 'Task ' || v_task.task_key || ' failed.'), 1000),
        updated_at = now()
    where id = v_task.run_id
    returning status into v_run_status;

    insert into public.workflow_events (user_id, run_id, event_type, message, details)
    values (
      v_task.user_id, v_task.run_id, 'run.failed',
      'Run stopped because task ' || v_task.task_key || ' failed.',
      jsonb_build_object('task_id', v_task.id, 'task_key', v_task.task_key)
    );
  elsif not exists (
    select 1
    from public.agent_tasks
    where run_id = v_task.run_id
      and status in ('queued', 'running')
  ) then
    select coalesce(bool_or(status = 'failed'), false)
    into v_has_failure
    from public.agent_tasks
    where run_id = v_task.run_id;

    select string_agg(error_message, '; ' order by sequence_number)
    into v_run_error
    from public.agent_tasks
    where run_id = v_task.run_id and status = 'failed' and error_message is not null;

    update public.agent_runs
    set status = case when v_has_failure then 'failed' else 'completed' end,
        completed_at = now(),
        error_message = left(v_run_error, 1000),
        updated_at = now()
    where id = v_task.run_id
    returning status into v_run_status;

    insert into public.workflow_events (user_id, run_id, event_type, message, details)
    values (
      v_task.user_id,
      v_task.run_id,
      case when v_has_failure then 'run.failed' else 'run.completed' end,
      case when v_has_failure then 'Run finished with failed tasks.' else 'All pipeline tasks completed.' end,
      jsonb_build_object('task_id', v_task.id)
    );
  else
    select status into v_run_status
    from public.agent_runs
    where id = v_task.run_id;
  end if;

  return jsonb_build_object(
    'task_id', v_task.id,
    'task_status', v_task.status,
    'run_id', v_task.run_id,
    'run_status', v_run_status
  );
end;
$function$;

create or replace function public.retry_failed_agent_task(
  p_user_id uuid,
  p_task_id uuid
)
returns jsonb
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  v_task public.agent_tasks%rowtype;
begin
  if p_user_id is null or p_task_id is null then
    raise exception 'User ID and task ID are required';
  end if;

  update public.agent_tasks
  set status = 'queued',
      output = null,
      error_message = null,
      started_at = null,
      completed_at = null,
      claimed_by = null,
      claim_token = null,
      lease_expires_at = null,
      updated_at = now()
  where id = p_task_id
    and user_id = p_user_id
    and status = 'failed'
  returning * into v_task;

  if not found then
    raise exception 'Only a failed task owned by this workspace can be retried';
  end if;

  update public.agent_runs
  set status = 'queued',
      completed_at = null,
      error_message = null,
      updated_at = now()
  where id = v_task.run_id
    and user_id = p_user_id;

  insert into public.workflow_events (user_id, run_id, event_type, message, details)
  values (
    p_user_id,
    v_task.run_id,
    'task.requeued',
    'Failed task ' || v_task.task_key || ' was queued for retry.',
    jsonb_build_object('task_id', v_task.id, 'task_key', v_task.task_key, 'attempts', v_task.attempts)
  );

  return jsonb_build_object(
    'task_id', v_task.id,
    'run_id', v_task.run_id,
    'task_status', 'queued',
    'run_status', 'queued'
  );
end;
$function$;

revoke all on function public.queue_agent_run(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.claim_next_agent_task(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.complete_agent_task(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.retry_failed_agent_task(uuid, uuid) from public, anon, authenticated;

grant execute on function public.queue_agent_run(uuid, text, text, jsonb) to service_role;
grant execute on function public.claim_next_agent_task(text, uuid, integer) to service_role;
grant execute on function public.complete_agent_task(uuid, uuid, text, jsonb, text) to service_role;
grant execute on function public.retry_failed_agent_task(uuid, uuid) to service_role;
