-- ═══════════════════════════════════════════════════════════════════════════════
-- V16: Remove Declarative Apps Layer (app_control.apps + app_control.app_versions)
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Temir is helper-first. We intentionally removed the declarative Apps layer to
-- keep the platform simple and avoid maintaining an additional control-plane
-- product surface.
--
-- This migration is idempotent (safe to re-run).
--
-- ═══════════════════════════════════════════════════════════════════════════════

DROP TABLE IF EXISTS app_control.app_versions;
DROP TABLE IF EXISTS app_control.apps;
