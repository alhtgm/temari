-- step18: 利用者の情報（スタッフ用）と、スタッフのメモ・申し送り。
--
-- どちらもスタッフだけが読み書きできる。端末（利用者のスマホ）からは読めない
-- （本名や体調のメモなど、利用者本人のアプリに出す必要のない情報を置くため）。

-- ---------------------------------------------------------------------------
-- 利用者の情報（1人1行）
-- ---------------------------------------------------------------------------
create table public.user_profiles (
    user_id uuid primary key references public.app_users (id) on delete cascade,
    -- スタッフ用の表示名（本名など）。空ならアプリの呼び名を使う。
    display_name text not null default '' check (char_length(display_name) <= 40),
    -- 来所する曜日（0 = 日曜 … 6 = 土曜）。
    visit_weekdays smallint[] not null default '{}'
        check (visit_weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
    -- 利用終了なら true（一覧から隠す。記録は消さない）。
    ended boolean not null default false,
    ended_on date,
    updated_at timestamptz not null default now(),
    updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

-- ---------------------------------------------------------------------------
-- スタッフのメモ・申し送り（利用者ごと・日付つき）
-- ---------------------------------------------------------------------------
create table public.staff_notes (
    id bigint generated always as identity primary key,
    user_id uuid not null references public.app_users (id) on delete cascade,
    -- 何の日のメモか（書いた日と違ってよい）。
    note_date date not null default (now() at time zone 'Asia/Tokyo')::date,
    body text not null check (char_length(btrim(body)) between 1 and 2000),
    -- 書いた人。スタッフを消してもメモは残すので、名前は書いた時点のものを写しておく。
    author_uid uuid references auth.users (id) on delete set null,
    author_name text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index staff_notes_user_date_idx on public.staff_notes (user_id, note_date desc, id desc);
create index staff_notes_created_idx on public.staff_notes (created_at desc);
-- 外部キーの列にも索引を付ける（スタッフを消すときなどに速く探せるように）。
create index staff_notes_author_idx on public.staff_notes (author_uid);
create index user_profiles_updated_by_idx on public.user_profiles (updated_by);

-- 書いた人の ID と名前は、送られてきた値ではなくデータベースが決める（ほかの人の名前で書けないように）。
-- staff 表は自分の行しか読めないので、名前を引くところだけ security definer で動かす。
create function private.set_note_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' then
        new.author_uid := (select auth.uid());
        new.author_name := coalesce((select s.name from public.staff s where s.auth_uid = (select auth.uid())), '');
        new.created_at := now();
    else
        -- 直すときは、書いた人と書いた日時を変えさせない。
        new.author_uid := old.author_uid;
        new.author_name := old.author_name;
        new.created_at := old.created_at;
    end if;
    new.updated_at := now();
    return new;
end;
$$;

create trigger staff_notes_set_author
    before insert or update on public.staff_notes
    for each row execute function private.set_note_author();

-- 利用者の情報を直したら、直した人と日時を記録する。
create function private.set_profile_updated()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    new.updated_at := now();
    new.updated_by := (select auth.uid());
    return new;
end;
$$;

create trigger user_profiles_set_updated
    before insert or update on public.user_profiles
    for each row execute function private.set_profile_updated();

-- トリガーの関数は API から呼ばせない。
revoke execute on function private.set_note_author() from public, anon, authenticated;
revoke execute on function private.set_profile_updated() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS（誰が読めるか・書けるか）
-- ---------------------------------------------------------------------------
alter table public.user_profiles enable row level security;
alter table public.staff_notes enable row level security;

-- ログインしていない人には表そのものを触らせない。
revoke all on public.user_profiles from anon;
revoke all on public.staff_notes from anon;

-- 利用者の情報: スタッフだけが読める・足せる・直せる（消すのは利用者ごと消えるときだけ）。
create policy "スタッフが読める" on public.user_profiles
    for select to authenticated using ((select private.is_staff()));
create policy "スタッフが足せる" on public.user_profiles
    for insert to authenticated with check ((select private.is_staff()));
create policy "スタッフが直せる" on public.user_profiles
    for update to authenticated
    using ((select private.is_staff()))
    with check ((select private.is_staff()));

-- メモ: スタッフは全員分を読めて、足せる。直す・消すのは自分が書いたメモだけ。
create policy "スタッフが読める" on public.staff_notes
    for select to authenticated using ((select private.is_staff()));
create policy "スタッフが足せる" on public.staff_notes
    for insert to authenticated with check ((select private.is_staff()));
create policy "書いた人が直せる" on public.staff_notes
    for update to authenticated
    using ((select private.is_staff()) and author_uid = (select auth.uid()))
    with check ((select private.is_staff()) and author_uid = (select auth.uid()));
create policy "書いた人が消せる" on public.staff_notes
    for delete to authenticated
    using ((select private.is_staff()) and author_uid = (select auth.uid()));
