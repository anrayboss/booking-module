-- 更新 bookings.service_type 允許值：新增流年（annual_transit）與合盤（composite），保留 ear_rental 相容歷史單
alter table public.bookings
  drop constraint if exists bookings_service_type_check;

alter table public.bookings
  add constraint bookings_service_type_check
  check (service_type in ('reading', 'annual_transit', 'composite', 'ear_rental', 'test_zero'));
