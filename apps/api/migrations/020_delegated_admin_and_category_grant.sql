-- Delegated sub-administrator role and standalone component-category management grant.
-- Deployment super-administrator (`administrator`) stays exclusive to system access settings and
-- granting/revoking `delegated_admin`; delegated admins manage ordinary non-admin members and categories.
ALTER TABLE managed_accounts
  ADD COLUMN IF NOT EXISTS delegated_admin boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_manage_categories boolean NOT NULL DEFAULT false;
