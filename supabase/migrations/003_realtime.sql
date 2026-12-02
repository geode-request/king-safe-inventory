-- Live sync between the website and the Android app.
-- Row Level Security still applies to Realtime: users only receive rows they may read.
alter publication supabase_realtime add table public.products;
