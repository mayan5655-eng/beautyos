-- STATUS: APPLIED 2026-12-28 (owner pre-approved). Verified live: grants, storage policies, bucket limits, rate_limit_hit.
--
-- client_images_tenant_folder_2026-12-27.sql  (audit 2026-12-27, HI-07 + HI-08)
--
-- Read live 2026-12-27 (read-only):
--   storage.objects had ONE policy for the private bucket: "allow upload to client-images", INSERT, role PUBLIC,
--   WITH CHECK (bucket_id = 'client-images'). So anyone holding the public anon key could upload any file, of any size and
--   type, into any business's folder. There was NO SELECT and NO DELETE policy, so the owner's own browser could not sign
--   (SignedImage in app/beautyos.jsx, resolveImageRef in app/design/images.js) or remove (photo delete, before/after
--   cleanup) the files it had uploaded.
--   storage.buckets client-images: public=false, file_size_limit NULL, allowed_mime_types NULL.
--   What is in it: 53 image/png (max 2.3 MB), 16 image/jpeg (max 5.6 MB), 11 video/mp4 (max 19.6 MB); 77 of 80 objects
--   sit under <tenant uuid>/...; 3 old jpegs do not (legacy, they will keep not signing, as SignedImage already expects).
--
-- Every upload into client-images, checked in code (all signed-in owner sessions; no anonymous/public flow uploads here):
--   app/beautyos.jsx       client photo, before/after photo, skin-scan image  -> <tenant>/clients/<client>/<file>  (lib/clientImages.clientImagePath)
--   app/ResultsManager.jsx before/after result draft                          -> <tenant>/results/<side>_<uuid>.jpg
--   app/design/exportPng.js design export (png) and reel (webm/mp4)           -> <tenant>/designs/<id>_<time>.<ext>
--   app/design/contentMedia.js content post picture (jpeg)                    -> <tenant>/content/<id>_<time>.jpg
--   app/CampaignTemplateWizard.jsx ad image (jpeg) or ad video (mp4/mov, up to 200 MB in the app's own check)
--                                                                             -> <tenant>/ads/<id>.<ext>
--   Server routes (app/api/results/photo, app/api/content/*, lib/facebook/templateRoutes.ts) use the service role, which
--   bypasses these policies; the bucket's size and type limits still apply to them, and they only write images.
--   The public skin scanner and intake forms do not upload to storage at all.
--
-- What this does:
--   1. drops "allow upload to client-images" (anon could write anywhere).
--   2. INSERT for authenticated only, and only into her own folder: (storage.foldername(name))[1] = get_user_tenant_id().
--   3. SELECT and DELETE for authenticated, same folder rule (HI-08: browser signing and removal start to work).
--      No UPDATE policy: no browser upload uses upsert.
--   4. bucket limits: 200 MB (the app's own video cap in CampaignTemplateWizard / lib/design/ownReel.js: a lower bucket limit
--      would break ad videos and reels that work today) and only the image/video types the app writes.
--
-- Risk: medium-low. An upload whose path does not start with the session's tenant id is now refused (none in code does).
-- A file type not in the list is refused (the app only writes jpeg/png/webp images and mp4/webm/quicktime video).
-- Rollback: recreate the old policy (see LO-11 snapshot) and set file_size_limit/allowed_mime_types back to null.

begin;

drop policy if exists "allow upload to client-images" on storage.objects;

drop policy if exists "client-images tenant insert" on storage.objects;
create policy "client-images tenant insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'client-images' and (storage.foldername(name))[1] = (select public.get_user_tenant_id())::text);

drop policy if exists "client-images tenant read" on storage.objects;
create policy "client-images tenant read" on storage.objects
  for select to authenticated
  using (bucket_id = 'client-images' and (storage.foldername(name))[1] = (select public.get_user_tenant_id())::text);

drop policy if exists "client-images tenant delete" on storage.objects;
create policy "client-images tenant delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'client-images' and (storage.foldername(name))[1] = (select public.get_user_tenant_id())::text);

update storage.buckets
   set file_size_limit = 209715200,  -- 200 MB
       allowed_mime_types = array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime']
 where id = 'client-images';

commit;

-- ── verify ──────────────────────────────────────────────────────────────────
-- 1. exactly three client-images policies, all for authenticated, none for public/anon
-- select policyname, roles::text, cmd, qual, with_check from pg_policies
--  where schemaname='storage' and tablename='objects' and (qual like '%client-images%' or with_check like '%client-images%');
--    -> "client-images tenant delete" {authenticated} DELETE, "client-images tenant insert" {authenticated} INSERT,
--       "client-images tenant read" {authenticated} SELECT
-- 2. the old open policy is gone
-- select count(*) from pg_policies where schemaname='storage' and policyname='allow upload to client-images';   -> 0
-- 3. bucket limits
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id='client-images';
--    -> false, 209715200, {image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime}
-- 4. by hand on the demo or a test tenant (never 448e9e45-...): open a client card with a photo at 430px and see it
--    render; upload a new client photo; delete it. With the anon key, an upload to client-images must be refused (403).
