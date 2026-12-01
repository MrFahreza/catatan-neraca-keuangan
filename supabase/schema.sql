create extension if not exists pgcrypto;

create or replace function public.is_owner()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'azerhafikzir@gmail.com'
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.salary_periods (
  id uuid primary key default gen_random_uuid(),
  label text not null default 'Gaji',
  start_month date not null,
  end_month date not null,
  amount bigint not null check (amount >= 0),
  created_at timestamptz not null default now(),
  check (end_month >= start_month)
);

create table if not exists public.salary_receipts (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.salary_periods(id) on delete cascade,
  month date not null,
  received_on date not null,
  amount bigint not null check (amount >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.incomes (
  id uuid primary key default gen_random_uuid(),
  received_on date not null,
  category text not null,
  amount bigint not null check (amount >= 0),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  creditor text not null,
  title text,
  created_at timestamptz not null default now()
);

create table if not exists public.installments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.debts(id) on delete cascade,
  seq int not null check (seq >= 1),
  due_date date not null,
  amount bigint not null check (amount >= 0),
  paid_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  amount bigint not null check (amount >= 0),
  due_day int not null check (due_day between 1 and 31),
  start_month date not null,
  end_month date,
  created_at timestamptz not null default now(),
  check (end_month is null or end_month >= start_month)
);

create table if not exists public.recurring_payments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.recurring_expenses(id) on delete cascade,
  month date not null,
  amount bigint not null check (amount >= 0),
  paid_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category text not null,
  amount bigint not null check (amount >= 0),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('income', 'expense')),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.loans_given (
  id uuid primary key default gen_random_uuid(),
  borrower text not null,
  title text,
  principal bigint not null check (principal >= 0),
  lent_on date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.loan_repayments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans_given(id) on delete cascade,
  seq int check (seq >= 1),
  due_date date,
  amount bigint not null check (amount >= 0),
  received_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.paylater_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  due_day int not null check (due_day between 1 and 31),
  bill_offset int not null default 0 check (bill_offset in (0, 1)),
  created_at timestamptz not null default now()
);

create table if not exists public.paylater_charges (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.paylater_accounts(id) on delete cascade,
  charged_on date not null,
  bill_month date not null,
  amount bigint not null check (amount >= 0),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.paylater_payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.paylater_accounts(id) on delete cascade,
  month date not null,
  amount bigint not null check (amount >= 0),
  paid_on date not null,
  created_at timestamptz not null default now()
);

alter table public.paylater_payments alter column paid_on drop not null;
alter table public.paylater_payments add column if not exists due_day int check (due_day between 1 and 31);

alter table public.loan_repayments alter column seq drop not null;
alter table public.loan_repayments alter column due_date drop not null;
alter table public.salary_receipts drop constraint if exists salary_receipts_period_id_month_key;
alter table public.recurring_payments drop constraint if exists recurring_payments_expense_id_month_key;

do $$
declare
  t text;
begin
  foreach t in array array[
    'salary_periods', 'salary_receipts', 'incomes', 'debts', 'installments',
    'recurring_expenses', 'recurring_payments', 'expenses',
    'paylater_accounts', 'paylater_charges', 'paylater_payments', 'categories',
    'loans_given', 'loan_repayments'
  ]
  loop
    execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', t);
    execute format('alter table public.%I add column if not exists deleted_at timestamptz', t);
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using (public.is_owner()) with check (public.is_owner())', t);
  end loop;
end $$;

create unique index if not exists salary_receipts_active_uq on public.salary_receipts (period_id, month) where deleted_at is null;
create unique index if not exists recurring_payments_active_uq on public.recurring_payments (expense_id, month) where deleted_at is null;

create unique index if not exists paylater_payments_active_uq on public.paylater_payments (account_id, month) where deleted_at is null;
create index if not exists paylater_charges_idx on public.paylater_charges (account_id, bill_month);

create unique index if not exists categories_active_uq on public.categories (type, lower(name)) where deleted_at is null;

insert into public.categories (type, name)
select 'income', n from unnest(array['Bonus', 'Uang Dinas', 'THR', 'Pemberian', 'Lainnya']) as n
where not exists (select 1 from public.categories where type = 'income');

insert into public.categories (type, name)
select 'expense', n from unnest(array['Makan', 'Transport', 'Belanja', 'Kesehatan', 'Hiburan', 'Pendidikan', 'Lainnya']) as n
where not exists (select 1 from public.categories where type = 'expense');

create index if not exists loan_repayments_due_idx on public.loan_repayments (due_date);
create index if not exists loan_repayments_loan_idx on public.loan_repayments (loan_id);

create index if not exists installments_due_idx on public.installments (due_date);
create index if not exists installments_debt_idx on public.installments (debt_id);
create index if not exists incomes_date_idx on public.incomes (received_on);
create index if not exists expenses_date_idx on public.expenses (spent_on);
