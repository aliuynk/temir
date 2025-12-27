-- ═══════════════════════════════════════════════════════════════════════════════
-- Temir Database Initialization
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- This script initializes the TWO SEPARATE databases for Temir:
--
--   1. temir_control - Operational control plane data (tenants, helpers, runs, etc.)
--   2. temir_ledger  - Append-only financial ledger (ledger entries, accounts)
--
-- Architecture Rationale:
--   - Separate databases allow independent scaling, backup, and replication
--   - Ledger isolation protects financial data from accidental schema changes
--   - Enables stricter privileges and audit requirements on financial data
--   - Each database can be hosted on different infrastructure if needed
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Create the control database for operational data
CREATE DATABASE temir_control
    WITH 
    ENCODING = 'UTF8'
    LC_COLLATE = 'en_US.utf8'
    LC_CTYPE = 'en_US.utf8'
    TEMPLATE = template0;

-- Create the ledger database for financial data (append-only)
CREATE DATABASE temir_ledger
    WITH 
    ENCODING = 'UTF8'
    LC_COLLATE = 'en_US.utf8'
    LC_CTYPE = 'en_US.utf8'
    TEMPLATE = template0;

-- Grant privileges (adjust for production with dedicated users)
GRANT ALL PRIVILEGES ON DATABASE temir_control TO postgres;
GRANT ALL PRIVILEGES ON DATABASE temir_ledger TO postgres;

-- Connect to temir_control and enable extensions
\connect temir_control
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
COMMENT ON DATABASE temir_control IS 'Temir control plane - operational data';

-- Connect to temir_ledger and enable extensions  
\connect temir_ledger
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
COMMENT ON DATABASE temir_ledger IS 'Temir ledger - append-only financial data';
