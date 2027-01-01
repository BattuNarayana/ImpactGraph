-- Run once in the intended ImpactGraph PostgreSQL database while the app is stopped.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS clerk_user_id varchar(255);
CREATE INDEX IF NOT EXISTS idx_projects_clerk_user_id ON projects (clerk_user_id);
COMMIT;
SELECT id, project_name FROM projects WHERE clerk_user_id IS NULL ORDER BY id;
