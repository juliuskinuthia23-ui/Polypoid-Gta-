-- UW World — Supabase grants fix
--
-- The schema already exists in the project: tables (uw_users, uw_posts,
-- uw_videos, uw_stories, uw_announce, uw_reports, uw_claims, uw_likes,
-- uw_admins), RLS policies, the RPCs (uw_earn, uw_like, is_admin,
-- is_blocked, set_blocked), triggers, and the private `uw-videos` bucket
-- (50 MB, video/*) with its storage policies.
--
-- The app's "401 permission denied" was caused by missing table privileges
-- for the `authenticated` role. This script grants them and is safe to re-run.

grant select, insert, update, delete on
  public.uw_users,
  public.uw_posts,
  public.uw_videos,
  public.uw_stories,
  public.uw_announce,
  public.uw_reports
to authenticated;

grant usage, select on all sequences in schema public to authenticated;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;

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
