-- ═══════════════════════════════════════════════════════════════════════════════
-- Agent Commons Database Initialization
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- This script initializes the TWO SEPARATE databases for Agent Commons:
--
--   1. ac_control - Operational control plane data (tenants, helpers, runs, etc.)
--   2. ac_ledger  - Append-only financial ledger (ledger entries, accounts)
--
-- Architecture Rationale:
--   - Separate databases allow independent scaling, backup, and replication
--   - Ledger isolation protects financial data from accidental schema changes
--   - Enables stricter privileges and audit requirements on financial data
--   - Each database can be hosted on different infrastructure if needed
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Create the control database for operational data
CREATE DATABASE ac_control
    WITH 
    ENCODING = 'UTF8'
    LC_COLLATE = 'en_US.utf8'
    LC_CTYPE = 'en_US.utf8'
    TEMPLATE = template0;

-- Create the ledger database for financial data (append-only)
CREATE DATABASE ac_ledger
    WITH 
    ENCODING = 'UTF8'
    LC_COLLATE = 'en_US.utf8'
    LC_CTYPE = 'en_US.utf8'
    TEMPLATE = template0;

-- Grant privileges (adjust for production with dedicated users)
GRANT ALL PRIVILEGES ON DATABASE ac_control TO postgres;
GRANT ALL PRIVILEGES ON DATABASE ac_ledger TO postgres;

-- Connect to ac_control and enable extensions
\connect ac_control
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
COMMENT ON DATABASE ac_control IS 'Agent Commons control plane - operational data';

-- Connect to ac_ledger and enable extensions  
\connect ac_ledger
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
COMMENT ON DATABASE ac_ledger IS 'Agent Commons ledger - append-only financial data';
