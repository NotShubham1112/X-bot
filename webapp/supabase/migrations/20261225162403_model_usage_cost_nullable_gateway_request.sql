-- Kilo reports token usage independently of whether a billable cost is available.
-- Keep unknown costs NULL instead of representing them as zero.
-- The gateway request ID makes usage records traceable and protects retries from duplicates.

alter table public.model_usage
  alter column cost_usd drop not null;

alter table public.model_usage
  add column if not exists gateway_request_id text;

create unique index if not exists model_usage_user_gateway_request_idx
  on public.model_usage (user_id, gateway_request_id)
  where gateway_request_id is not null;
