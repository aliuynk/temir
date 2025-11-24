alter table app_control.receipts
  add column if not exists signature_jws text;
