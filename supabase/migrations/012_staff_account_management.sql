-- ================================================================
-- Migration 012 — Staff account activation state
--
-- Disabling a staff account preserves staff rows referenced by cash
-- collections and payments, while server guards reject inactive users.
-- ================================================================

alter table public.staff
  add column if not exists is_active boolean not null default true;
