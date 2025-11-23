alter table app_control.runs drop constraint runs_surface_check;
alter table app_control.runs add constraint runs_surface_check check (surface in ('slack','hosted','embed','api','console'));
