-- Harden JSON input validation for the internal run queue RPC.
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
  if p_tasks is null then
    raise exception 'A task array is required';
  end if;
  if jsonb_typeof(p_tasks) is distinct from 'array' then
    raise exception 'Tasks must be provided as a JSON array';
  end if;
  if jsonb_array_length(p_tasks) < 1 or jsonb_array_length(p_tasks) > 20 then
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
