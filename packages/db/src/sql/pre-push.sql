-- Drops unmanaged composite tenant FKs right before drizzle-kit push so push never fails with 2BP01,
-- and clears derived GL snapshot cache tables so drizzle-kit never blocks on UNIQUE NULLS NOT DISTINCT prompts.
-- Immediately recreated atomically by src/sql/rls-and-invariants.sql right after push.
DO $$
DECLARE
  rec RECORD;
BEGIN
  IF to_regclass('public.account_monthly_snapshots') IS NOT NULL
     AND to_regclass('public.account_month_snapshot_manifests') IS NOT NULL THEN
    TRUNCATE TABLE account_monthly_snapshots, account_month_snapshot_manifests;
  END IF;

  IF to_regclass('public.product_brands') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'product_brands' AND column_name = 'active'
    ) THEN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'product_brands' AND column_name = 'status'
      ) THEN
        ALTER TABLE product_brands
          ALTER COLUMN active DROP DEFAULT,
          ALTER COLUMN active TYPE varchar(20) USING CASE WHEN active THEN 'active' ELSE 'inactive' END;
        ALTER TABLE product_brands RENAME COLUMN active TO status;
        ALTER TABLE product_brands
          ALTER COLUMN status SET DEFAULT 'active',
          ALTER COLUMN status SET NOT NULL;
      ELSE
        IF EXISTS (
          SELECT 1 FROM product_brands
          WHERE active IS NULL
             OR status IS DISTINCT FROM (CASE WHEN active THEN 'active' ELSE 'inactive' END)
        ) THEN
          RAISE EXCEPTION 'Inconsistent product_brands.active and status values; reconcile before dropping active';
        END IF;
        ALTER TABLE product_brands DROP COLUMN active;
      END IF;
    END IF;
  END IF;

  IF to_regclass('public.price_lists') IS NOT NULL THEN
    WITH ranked AS (
      SELECT id, organization_id, row_number() OVER (PARTITION BY organization_id ORDER BY name, id) AS position
        FROM price_lists WHERE is_default AND status = 'active'
    )
    UPDATE price_lists p SET is_default = false
      FROM ranked r WHERE p.organization_id = r.organization_id AND p.id = r.id AND r.position > 1;
  END IF;

  FOR rec IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'f'
      AND conname LIKE 'fk_%_org_%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', rec.tbl, rec.conname);
  END LOOP;
END $$;
