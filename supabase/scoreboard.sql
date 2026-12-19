-- Shared scoreboards for mini-games.
-- Paste all of this into Supabase: SQL Editor -> New query -> Run. Running it again is safe.
--
-- Anyone with the site's public key may READ scores and ADD a score that passes the checks
-- below. Nobody can change or delete scores through the website (you can in the Table Editor).

create table if not exists public.scores (
    id bigint generated always as identity primary key,
    game text not null,
    -- Difficulty or game length: solitaire easy|hard, spider one-suit|two-suit|four-suit,
    -- animals 5|10|15 (minutes), literki easy|normal|hard (computer level).
    variant text not null,
    nickname text not null,
    -- Card games: seconds to win (lower is better). Animals, Literki: points (higher is better).
    value integer not null,
    -- Card games: moves made. Empty for the others.
    moves integer,
    created_at timestamptz not null default now(),

    constraint scores_game_variant check (
        (game = 'solitaire' and variant in ('easy', 'hard')) or
        (game = 'spider' and variant in ('one-suit', 'two-suit', 'four-suit')) or
        (game = 'animals' and variant in ('5', '10', '15')) or
        (game = 'literki' and variant in ('easy', 'normal', 'hard'))
    ),

    -- Nicknames: 2-16 letters, digits, spaces, _ . -
    constraint scores_nickname_shape check (
        char_length(btrim(nickname)) between 2 and 16
        and nickname ~ '^[A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż _.-]+$'
    ),
    constraint scores_nickname_polite check (
        nickname !~* '(kurw|chuj|huj|pierd|jeb|pizd|kutas|ciot|peda[lł]|cwel|dziwk|sukinsyn|g[oó]wn|fiut|fuck|shit|nigg|hitler)'
    ),

    -- Scores no honest game can reach are refused.
    constraint scores_value_possible check (
        (game = 'solitaire' and value between 30 and 86400 and moves between 52 and 10000) or
        (game = 'spider' and value between 60 and 86400 and moves between 40 and 20000) or
        (game = 'animals' and moves is null and value between 1 and
            case variant when '5' then 3000 when '10' then 6000 else 9000 end) or
        (game = 'literki' and value between 1 and 2000 and moves is null)
    )
);

create index if not exists scores_board on public.scores (game, variant, value);

-- The same nickname can't send another score for the same game within 10 seconds.
create or replace function public.scores_slow_down() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    if exists (
        select 1 from public.scores
        where game = new.game
          and lower(nickname) = lower(new.nickname)
          and created_at > now() - interval '10 seconds'
    ) then
        raise exception 'Too many scores, slow down';
    end if;
    return new;
end;
$$;

drop trigger if exists scores_slow_down on public.scores;
create trigger scores_slow_down before insert on public.scores
for each row execute function public.scores_slow_down();

-- Each player's best score per board: the top 10 isn't filled by one person.
create or replace view public.leaderboard with (security_invoker = true) as
select distinct on (game, variant, lower(nickname))
    game, variant, nickname, value, moves, created_at
from public.scores
order by
    game, variant, lower(nickname),
    case when game in ('solitaire', 'spider') then value end asc,
    case when game in ('animals', 'literki') then value end desc,
    created_at asc;

-- Row level security: read everything, insert only (the checks above still apply).
alter table public.scores enable row level security;

drop policy if exists "Anyone can read scores" on public.scores;
create policy "Anyone can read scores" on public.scores
    for select to anon, authenticated using (true);

drop policy if exists "Anyone can add a score" on public.scores;
create policy "Anyone can add a score" on public.scores
    for insert to anon, authenticated with check (true);

revoke all on public.scores from anon, authenticated;
grant select, insert on public.scores to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;
