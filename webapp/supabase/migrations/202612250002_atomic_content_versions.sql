-- Atomic post edit + version snapshot. Invoked only by server code using
-- the Supabase service role after validating the signed-in workspace owner.

create or replace function public.save_content_post_with_version(
  p_user_id uuid,
  p_post_id uuid,
  p_title text,
  p_body text,
  p_category text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  target_post public.content_posts%rowtype;
  next_version integer;
begin
  if length(trim(p_title)) < 1 or length(p_title) > 300 or length(p_body) > 10000 then
    raise exception 'Invalid post content' using errcode = '22023';
  end if;

  select *
    into target_post
    from public.content_posts
   where id = p_post_id
     and user_id = p_user_id
   for update;

  if not found then
    raise exception 'Post not found for this workspace owner' using errcode = 'P0002';
  end if;

  update public.content_posts
     set title = trim(p_title),
         body = p_body,
         category = p_category
   where id = p_post_id
     and user_id = p_user_id;

  select coalesce(max(version_number), 0) + 1
    into next_version
    from public.content_versions
   where post_id = p_post_id
     and user_id = p_user_id;

  insert into public.content_versions (
    user_id, post_id, version_number, title, body, change_note
  ) values (
    p_user_id, p_post_id, next_version, trim(p_title), p_body,
    'Saved from Content Studio editor.'
  );

  return jsonb_build_object(
    'post_id', p_post_id,
    'version_number', next_version
  );
end;
$$;

revoke all on function public.save_content_post_with_version(uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.save_content_post_with_version(uuid, uuid, text, text, text)
  to service_role;
