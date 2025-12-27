-- ═══════════════════════════════════════════════════════════════════════════════
-- V4: Add Contra Account Type Support
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- The @temir/schemas ledger contract supports `account_type = 'contra'`.
-- The initial ledger migrations did not include it in CHECK constraints,
-- which made `LedgerService.recordRefund()` unusable.
--
-- This migration updates constraints to include 'contra' for both accounts and entries.
--
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER TABLE ledger_accounts
  DROP CONSTRAINT IF EXISTS chk_account_type;

ALTER TABLE ledger_accounts
  ADD CONSTRAINT chk_account_type
  CHECK (type IN ('asset', 'liability', 'equity', 'revenue', 'expense', 'contra'));

ALTER TABLE ledger_entries
  DROP CONSTRAINT IF EXISTS chk_entry_account_type;

ALTER TABLE ledger_entries
  ADD CONSTRAINT chk_entry_account_type
  CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense', 'contra'));

