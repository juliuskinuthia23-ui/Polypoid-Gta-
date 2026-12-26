-- UW World — Supabase grants fix
--
-- The schema already exists in the project: tables (uw_users, uw_posts,
-- uw_videos, uw_stories, uw_announce, uw_reports, uw_claims, uw_likes,
-- uw_admins), RLS policies, the RPCs (uw_earn, uw_like, is_admin,
-- is_blocked, set_blocked), triggers, and the private `uw-videos` bucket
-- (50 MB, video/*) with its storage policies.
--
-- The app's "401 permission denied" was caused by missing table privileges
-- for the `authenticated` role. This script grants only what the app needs
-- and is safe to re-run.
--
-- uw_users is intentionally limited to column-level INSERT/UPDATE on
-- (email, username). Coins and the `blocked` flag may only change through
-- the SECURITY DEFINER RPCs (uw_earn, set_blocked, uw_like), so a user
-- cannot award themselves coins by calling the REST API directly.

grant select on public.uw_users to authenticated;
grant insert (email, username) on public.uw_users to authenticated;
grant update (email, username) on public.uw_users to authenticated;

grant select, insert, update, delete on public.uw_posts to authenticated;
grant select, insert, update, delete on public.uw_videos to authenticated;
grant select, insert, update, delete on public.uw_stories to authenticated;
grant select, insert, update, delete on public.uw_announce to authenticated;
grant select, insert, update, delete on public.uw_reports to authenticated;

grant usage, select on all sequences in schema public to authenticated;

-- Make the owner an admin (is_admin() checks uw_admins). Idempotent.
insert into public.uw_admins (user_id)
select id from auth.users where email = 'juliuskinuthia23@gmail.com'
on conflict do nothing;

-- Give the owner a uw_users row so the feed/leaderboard render. Idempotent.
insert into public.uw_users (id, email, username, coins, blocked)
select id, email, split_part(email, '@', 1), 500, false
from auth.users where email = 'juliuskinuthia23@gmail.com'
on conflict (id) do update
  set email = excluded.email,
      username = excluded.username;

-- Auth settings (configured via dashboard / Management API, not by SQL):
--   Site URL       : https://juliuskinuthia23-ui.github.io/Polypoid-Gta-/
--   Redirect allow : that URL, its /** variant, and http://localhost:3000/**
--   Confirm email  : OFF (autoconfirm) so signup logs the user in immediately.
