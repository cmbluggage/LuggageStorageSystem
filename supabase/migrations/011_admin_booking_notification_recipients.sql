-- ================================================================
-- Migration 011 — Admin-configurable new booking notification emails
-- ================================================================

insert into public.app_settings (key, value, value_type, label, description, category, min_value, max_value)
values (
  'booking_notify_email',
  '""',
  'string',
  'New Booking Notification Emails',
  'Comma-separated addresses for new booking alerts. Leave blank to use BOOKING_NOTIFY_EMAIL from Vercel, then EMAIL_FROM.',
  'notifications',
  null,
  null
)
on conflict (key) do nothing;

-- app_settings remains publicly readable for the existing public booking
-- configuration, but the notification inbox is operational contact data.
drop policy if exists "Public can read app_settings" on public.app_settings;
create policy "Public can read app_settings" on public.app_settings
  for select using (key <> 'booking_notify_email');
