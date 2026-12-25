-- Private bucket for generated SVG originals and PNG previews.
-- Object paths are scoped as: {auth-user-id}/YYYY/MM/DD/post-01.svg

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'content-assets',
  'content-assets',
  false,
  20971520,
  array['image/svg+xml', 'image/png']::text[]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Content assets: owner uploads" on storage.objects;
create policy "Content assets: owner uploads"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'content-assets'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Content assets: owner reads" on storage.objects;
create policy "Content assets: owner reads"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'content-assets'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
