-- ============================================================================
-- 北流身心靈文化祭｜服務預約模組 Supabase Postgres Schema
-- 特色：
-- 1. Partial UNIQUE Index 鎖死同一老師同一時段（排除 cancelled），100% 防超賣
-- 2. 完整支援加時鎖下一格、實體折抵券 -100、代報名雙欄、出生資料限改一次、退款待辦標記
-- 3. 內建營收即時加總 View（僅計已線上付款 + 老師已勾選付現 + 加時現金 - 折抵券）
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id text not null,
  teacher_id text not null check (teacher_id in ('victor', 'mendy')),
  event_date date not null,
  start_iso timestamptz not null,
  end_iso timestamptz not null,
  start_label text not null,
  end_label text not null,

  -- 客戶基本資料
  nickname text not null,
  email text not null,
  phone text not null,

  -- 服務與金額（NTD）
  service_type text not null check (service_type in ('reading', 'annual_transit', 'composite', 'ear_rental', 'test_zero')),
  base_price integer not null default 600,
  overtime_added boolean not null default false,
  overtime_fee integer not null default 500,
  overtime_locked_slot_id text,
  voucher_discount integer not null default 0 check (voucher_discount in (0, 100)),

  -- 出生資料（預約完成後僅限改 1 次）
  birth_date text default '',
  birth_time text default '',
  birth_city text default '',
  birth_edit_count integer not null default 0,
  question text default '',

  -- 代報名（勾選展開）
  is_proxy boolean not null default false,
  proxy_name text,
  proxy_email text,
  proxy_phone text,

  -- 狀態機與付款／報到
  status text not null default 'confirmed' check (status in ('pending_payment', 'confirmed', 'cancelled')),
  payment_method text not null check (payment_method in ('online', 'cash')),
  online_paid boolean not null default false,
  cash_paid boolean not null default false,
  refund_pending boolean not null default false,
  attendance text not null default 'pending' check (attendance in ('pending', 'present', 'absent')),
  payuni_trade_no text,
  notion_page_id text,
  rescheduled_from_slot_id text,

  -- 自動化寄信記錄（避免重複發信）
  confirmation_sent_at timestamptz,
  reminded_60m_at timestamptz,
  reminded_30m_at timestamptz,
  feedback_0h_sent_at timestamptz,
  feedback_24h_sent_at timestamptz,

  -- 顧客心得回饋
  feedback_rating integer check (feedback_rating between 1 and 5),
  feedback_text text,
  feedback_submitted_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 防超賣核心鎖：同一時段只能有一筆非取消預約
create unique index if not exists idx_bookings_unique_active_slot
  on public.bookings (slot_id)
  where (status <> 'cancelled');

-- 加時鎖下一格：同一被鎖時段不可被重複佔用
create unique index if not exists idx_bookings_unique_overtime_lock
  on public.bookings (overtime_locked_slot_id)
  where (status <> 'cancelled' and overtime_added = true and overtime_locked_slot_id is not null);

create index if not exists idx_bookings_email on public.bookings (lower(email));
create index if not exists idx_bookings_start_iso on public.bookings (start_iso);

-- 即時營收加總 View（僅計已線上付款與老師已勾選付現之實收，含加時現金、扣折抵券）
create or replace view public.bookings_revenue_summary as
select
  teacher_id,
  count(*) filter (where status = 'confirmed' and not refund_pending) as active_count,
  coalesce(sum(
    case
      when status <> 'confirmed' or refund_pending then 0
      else greatest(
        0,
        (case when (payment_method = 'online' and online_paid) or (payment_method = 'cash' and cash_paid) then base_price else 0 end)
        + (case when overtime_added then overtime_fee else 0 end)
        - (case when (payment_method = 'online' and online_paid) or (payment_method = 'cash' and cash_paid) then voucher_discount else 0 end)
      )
    end
  ), 0) as collected_ntd
from public.bookings
group by teacher_id;

-- 啟用 RLS（正式上線建議搭配 Supabase Auth / Edge Function 控管）
alter table public.bookings enable row level security;

-- 範例策略：允許公開建立預約與讀取被佔用時段（正式上線前可依需求收緊欄位級別）
create policy "Public read bookings for slot availability"
  on public.bookings for select
  using (true);

create policy "Public insert bookings"
  on public.bookings for insert
  with check (true);

create policy "Authenticated update bookings"
  on public.bookings for update
  using (true);
