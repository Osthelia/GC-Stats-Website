/**
 * GC-Stats - opendata datasets
 *
 * SQL of the OpenData datasets: public fields only, ghost and hidden rows
 * excluded the same way as the public pages. Matches are published whether
 * their stage is published or not. Runs on the dedicated OpenData pool with
 * a statement timeout, so a slow export can never hold the site.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { sql, type SQL } from "drizzle-orm";
import { db, openDataDb, readWithFallback } from "@gc-stats/db/client";
import { foldedIlikeExpr } from "@/lib/db-search";
import { stripAccents } from "@/lib/search-typo";
import { GAME_INFO, gameHasSeriesGames, gameHasVlr, type GameSlug } from "@gc-stats/db/game";
import {
  OPENDATA_LIST_VALUES,
  isIntegerColumnType,
  openDataDatasets,
  openDataMeta,
  type OpenDataDataset,
  type OpenDataFilter,
  type OpenDataRow,
} from "./datasets-meta";
const BROWSE_TIMEOUT_MS = 8_000;
const EXPORT_TIMEOUT_MS = 30_000;
const LIGHT_EXPORT_CHUNK = 2_000;
const LIGHT_EXPORT_PAUSE_MS = 250;
const isoDate = (expr: SQL) => sql`to_char(${expr}, 'YYYY-MM-DD')`;
const isoDateTime = (expr: SQL) => sql`to_char(${expr} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
// Each base query exposes exactly the columns of `openDataMeta`, under the same names. A query is only built for a
// dataset of its game (see `openDataDatasets`), the other ones name tables that don't exist.
function baseQueries(game: GameSlug): Record<OpenDataDataset, SQL> {
  const prefix = GAME_INFO[game].tablePrefix;
  const tb = (name: string) => sql.raw(`${prefix}_${name}`);
  // A ghost team keeps its name but gets no id (no public page).
  const publicTeamId = (column: SQL) => sql`(select pt.id from ${tb("teams")} pt where pt.id = ${column} and not pt.is_ghost)::int`;
  const vlrId = (column: SQL) => (gameHasVlr(game) ? sql`${column},` : sql``);
  const lanes = gameHasSeriesGames(game)
    ? sql`(select string_agg(rl.lane, ', ' order by rl.lane) from ${tb("roster_membership_lanes")} rl where rl.roster_membership_id = rm.id) as lanes,`
    : sql``;

  return {
    tournaments: sql`
    select
      t.id::int as id,
      t.name,
      t.status,
      ${isoDate(sql`t.start_date`)} as start_date,
      ${isoDate(sql`t.end_date`)} as end_date,
      t.region,
      t.category,
      t.location,
      t.prize_pool,
      (select count(*)::int from ${tb("entrants")} e where e.tournament_id = t.id and e.kind = 'team') as teams_count,
      o.id::int as organizer_id,
      o.name as organizer_name,
      t.liquipedia_link,
      t.socials
    from ${tb("tournaments")} t
    left join organizations o on o.id = t.organizer_organization_id
    where t.active and not t.is_ghost`,
    teams: sql`
    select
      t.id::int as id,
      t.name,
      t.short_name,
      t.country_code,
      t.secondary_country_code,
      t.is_active,
      (select count(distinct rm.person_id)::int from ${tb("roster_memberships")} rm
        join ${tb("people")} rp on rp.id = rm.person_id and not rp.is_ghost
        where rm.team_id = t.id and upper_inf(rm.period) and not rm.has_left and rm.role in ('player', 'player-igl')) as players_count,
      (select count(*)::int from ${tb("entrants")} e
        join ${tb("tournaments")} et on et.id = e.tournament_id and et.active and not et.is_ghost
        join ${tb("matches")} m on m.entrant_a_id = e.id or m.entrant_b_id = e.id
        where e.team_id = t.id) as matches_count,
      t.bio,
      ${vlrId(sql`t.vlr_id`)}
      t.liquipedia_link,
      t.socials
    from ${tb("teams")} t
    where not t.is_ghost`,
    players: sql`
    select
      p.id::int as id,
      p.handle,
      p.first_name,
      p.last_name,
      p.country_code,
      p.secondary_country_code,
      p.is_active,
      ct.team_id::int as current_team_id,
      ct.team_name as current_team_name,
      ct.role as current_role,
      p.bio,
      ${vlrId(sql`p.vlr_id`)}
      p.liquipedia_link,
      p.socials
    from ${tb("people")} p
    left join lateral (
      select rm.team_id, tm.name as team_name, rm.role
      from ${tb("roster_memberships")} rm
      join ${tb("teams")} tm on tm.id = rm.team_id and not tm.is_ghost
      where rm.person_id = p.id and upper_inf(rm.period) and not rm.has_left
      order by lower(rm.period) desc
      limit 1
    ) ct on true
    where not p.is_ghost`,
    matches: sql`
    select
      m.id::int as id,
      ${isoDateTime(sql`m.scheduled_at`)} as scheduled_at,
      m.status::text as status,
      t.id::int as tournament_id,
      t.name as tournament_name,
      s.name as stage_name,
      c.name as bracket_name,
      m.round,
      m.best_of,
      ${publicTeamId(sql`ea.team_id`)} as team_a_id,
      ea.display_name as team_a_name,
      m.score_a,
      m.score_b,
      ${publicTeamId(sql`eb.team_id`)} as team_b_id,
      eb.display_name as team_b_name,
      ${publicTeamId(sql`ew.team_id`)} as winner_team_id,
      m.is_forfeit,
      m.patch
    from ${tb("matches")} m
    join ${tb("stage_containers")} c on c.id = m.container_id
    join ${tb("stages")} s on s.id = c.stage_id
    join ${tb("tournaments")} t on t.id = s.tournament_id and t.active and not t.is_ghost
    left join ${tb("entrants")} ea on ea.id = m.entrant_a_id
    left join ${tb("entrants")} eb on eb.id = m.entrant_b_id
    left join ${tb("entrants")} ew on ew.id = m.winner_id`,
    maps: sql`
    select
      mp.id::int as id,
      m.id::int as match_id,
      ${isoDateTime(sql`coalesce(mp.started_at, m.scheduled_at)`)} as started_at,
      t.id::int as tournament_id,
      t.name as tournament_name,
      mp."order" as map_order,
      mp.map_name,
      mp.is_completed,
      ${publicTeamId(sql`ea.team_id`)} as team_a_id,
      ea.display_name as team_a_name,
      mp.team_a_score as score_a,
      mp.team_b_score as score_b,
      ${publicTeamId(sql`eb.team_id`)} as team_b_id,
      eb.display_name as team_b_name,
      ${publicTeamId(sql`case when not mp.is_completed or mp.team_a_score = mp.team_b_score then null
        when mp.team_a_score > mp.team_b_score then ea.team_id else eb.team_id end`)} as winner_team_id,
      (select rs.rounds_won from ${tb("map_team_round_summary")} rs where rs.map_id = mp.id and rs.entrant_id = m.entrant_a_id and rs.side = 'atk' order by rs.id desc limit 1) as team_a_atk_rounds_won,
      (select rs.rounds_won from ${tb("map_team_round_summary")} rs where rs.map_id = mp.id and rs.entrant_id = m.entrant_a_id and rs.side = 'def' order by rs.id desc limit 1) as team_a_def_rounds_won,
      (select rs.rounds_won from ${tb("map_team_round_summary")} rs where rs.map_id = mp.id and rs.entrant_id = m.entrant_b_id and rs.side = 'atk' order by rs.id desc limit 1) as team_b_atk_rounds_won,
      (select rs.rounds_won from ${tb("map_team_round_summary")} rs where rs.map_id = mp.id and rs.entrant_id = m.entrant_b_id and rs.side = 'def' order by rs.id desc limit 1) as team_b_def_rounds_won,
      mp.is_forfeit,
      m.patch
    from ${tb("maps")} mp
    join ${tb("matches")} m on m.id = mp.match_id
    join ${tb("stage_containers")} c on c.id = m.container_id
    join ${tb("stages")} s on s.id = c.stage_id
    join ${tb("tournaments")} t on t.id = s.tournament_id and t.active and not t.is_ghost
    left join ${tb("entrants")} ea on ea.id = m.entrant_a_id
    left join ${tb("entrants")} eb on eb.id = m.entrant_b_id`,
    // Scoreboard of completed maps, a ghost player keeps their handle but gets no id (no public page).
    map_players: sql`
    select
      ps.id::int as id,
      mp.id::int as map_id,
      m.id::int as match_id,
      ${isoDateTime(sql`coalesce(mp.started_at, m.scheduled_at)`)} as started_at,
      t.id::int as tournament_id,
      t.name as tournament_name,
      mp.map_name,
      case when p.is_ghost then null else p.id end::int as player_id,
      coalesce(p.handle, ps.val_name) as player_handle,
      ${publicTeamId(sql`e.team_id`)} as team_id,
      e.display_name as team_name,
      ps.agent_name as agent,
      ps.kills,
      ps.deaths,
      ps.assists,
      ps.acs,
      ps.adr,
      ps.kast_percentage::float8 as kast_percentage,
      ps.headshot_percentage::float8 as headshot_percentage,
      ps.first_kills,
      ps.first_deaths,
      (select coalesce(sum((cl.value ->> 'won')::numeric), 0)::int from jsonb_each(case when jsonb_typeof(ps.clutches) = 'object' then ps.clutches else '{}'::jsonb end) cl) as clutches_won,
      (select coalesce(sum((cl.value ->> 'total')::numeric), 0)::int from jsonb_each(case when jsonb_typeof(ps.clutches) = 'object' then ps.clutches else '{}'::jsonb end) cl) as clutches_played,
      coalesce((ps.multikills ->> '2k')::numeric, 0)::int as multikills_2k,
      coalesce((ps.multikills ->> '3k')::numeric, 0)::int as multikills_3k,
      coalesce((ps.multikills ->> '4k')::numeric, 0)::int as multikills_4k,
      coalesce((ps.multikills ->> '5k')::numeric, 0)::int as multikills_5k,
      ps.trade_kills,
      ps.traded_deaths
    from ${tb("map_player_stats")} ps
    join ${tb("maps")} mp on mp.id = ps.map_id and mp.is_completed
    join ${tb("matches")} m on m.id = mp.match_id
    join ${tb("stage_containers")} c on c.id = m.container_id
    join ${tb("stages")} s on s.id = c.stage_id
    join ${tb("tournaments")} t on t.id = s.tournament_id and t.active and not t.is_ghost
    join ${tb("entrants")} e on e.id = ps.entrant_id
    left join ${tb("people")} p on p.id = ps.person_id`,
    games: sql`
    select
      g.id::int as id,
      m.id::int as match_id,
      ${isoDateTime(sql`coalesce(g.started_at, m.scheduled_at)`)} as started_at,
      t.id::int as tournament_id,
      t.name as tournament_name,
      g."order" as game_order,
      g.duration_seconds,
      g.is_completed,
      ${publicTeamId(sql`be.team_id`)} as blue_team_id,
      be.display_name as blue_team_name,
      bs.kills as blue_kills,
      bs.towers as blue_towers,
      bs.dragons as blue_dragons,
      bs.barons as blue_barons,
      bs.gold as blue_gold,
      ${publicTeamId(sql`re.team_id`)} as red_team_id,
      re.display_name as red_team_name,
      rs.kills as red_kills,
      rs.towers as red_towers,
      rs.dragons as red_dragons,
      rs.barons as red_barons,
      rs.gold as red_gold,
      ${publicTeamId(sql`we.team_id`)} as winner_team_id,
      g.is_forfeit,
      m.patch
    from ${tb("games")} g
    join ${tb("matches")} m on m.id = g.match_id
    join ${tb("stage_containers")} c on c.id = m.container_id
    join ${tb("stages")} s on s.id = c.stage_id
    join ${tb("tournaments")} t on t.id = s.tournament_id and t.active and not t.is_ghost
    left join ${tb("game_team_stats")} bs on bs.game_id = g.id and bs.side = 'blue'
    left join ${tb("game_team_stats")} rs on rs.game_id = g.id and rs.side = 'red'
    left join ${tb("entrants")} be on be.id = bs.entrant_id
    left join ${tb("entrants")} re on re.id = rs.entrant_id
    left join ${tb("entrants")} we on we.id = g.winner_entrant_id`,
    // Scoreboard of completed games. A ghost player keeps their handle but gets no id (no public page).
    game_players: sql`
    select
      ps.id::int as id,
      g.id::int as game_id,
      m.id::int as match_id,
      ${isoDateTime(sql`coalesce(g.started_at, m.scheduled_at)`)} as started_at,
      t.id::int as tournament_id,
      t.name as tournament_name,
      case when p.is_ghost then null else p.id end::int as player_id,
      p.handle as player_handle,
      ${publicTeamId(sql`e.team_id`)} as team_id,
      e.display_name as team_name,
      ps.champion_name as champion,
      ps.role,
      ps.kills,
      ps.deaths,
      ps.assists,
      ps.cs,
      ps.gold,
      ps.damage,
      ps.vision,
      ps.gold_diff_15,
      ps.xp_diff_15,
      ps.cs_diff_15
    from ${tb("game_player_stats")} ps
    join ${tb("games")} g on g.id = ps.game_id and g.is_completed
    join ${tb("matches")} m on m.id = g.match_id
    join ${tb("stage_containers")} c on c.id = m.container_id
    join ${tb("stages")} s on s.id = c.stage_id
    join ${tb("tournaments")} t on t.id = s.tournament_id and t.active and not t.is_ghost
    join ${tb("entrants")} e on e.id = ps.entrant_id
    left join ${tb("people")} p on p.id = ps.person_id
    where ps.has_stats`,
    // A 1900-01-01 bound means "date unknown". Announcement sources are not published.
    roster_entries: sql`
    select
      rm.id::int as id,
      p.id::int as player_id,
      p.handle as player_handle,
      tm.id::int as team_id,
      tm.name as team_name,
      rm.role,
      ${lanes}
      ${isoDate(sql`nullif(lower(rm.period), date '1900-01-01')`)} as start_date,
      ${isoDate(sql`nullif(upper(rm.period), date '1900-01-01')`)} as end_date,
      rm.has_left,
      ${isoDate(sql`rm.inactive_since`)} as inactive_since
    from ${tb("roster_memberships")} rm
    join ${tb("people")} p on p.id = rm.person_id and not p.is_ghost
    join ${tb("teams")} tm on tm.id = rm.team_id and not tm.is_ghost`,
    // Organizations listed on the game. One running a team has no public page, so it is left out.
    organizations: sql`
    select
      o.id::int as id,
      o.name,
      nullif(array_to_string(o.tags, ', '), '') as tags,
      o.country_code,
      o.secondary_country_code,
      (select count(*)::int from ${tb("tournaments")} t where t.organizer_organization_id = o.id and t.active and not t.is_ghost) as tournaments_count,
      o.bio,
      o.liquipedia_link,
      o.socials
    from organizations o
    where ${game} = any(o.games)
      and not exists (select 1 from ${tb("teams")} tm where tm.organization_id = o.id)`,
    point_types: sql`
    select
      pt.id::int as id,
      pt.name,
      ${isoDate(sql`pt.start_date`)} as start_date,
      ${isoDate(sql`pt.end_date`)} as end_date,
      (select count(*)::int from ${tb("tournaments")} t where t.point_type_id = pt.id and t.active and not t.is_ghost) as tournaments_count
    from ${tb("point_types")} pt`,
    // The lines of the public point ranking (lib/point-ranking.ts): best placement per tournament, match wins per stage and
    // manual adjustments. A ghost tournament counts but has no page, so it gets no id. `id` only orders the rows.
    points: sql`
    select
      (row_number() over (order by l.point_type_id, l.team_id, l.kind, l.tournament_id, l.stage_id, l.entry_id))::int as id,
      pt.id::int as point_type_id,
      pt.name as point_type_name,
      tm.id::int as team_id,
      tm.name as team_name,
      l.kind,
      case when t.is_ghost then null else t.id end::int as tournament_id,
      t.name as tournament_name,
      l.stage_name,
      l.placement,
      l.wins,
      l.category,
      l.reason,
      ${isoDate(sql`l.awarded_at`)} as awarded_at,
      l.points
    from (
      (select distinct on (e.team_id, e.tournament_id)
        t.point_type_id, e.team_id, 'placement' as kind, e.tournament_id, null::bigint as stage_id, null::bigint as entry_id,
        null::text as stage_name, q.placement::int as placement, null::int as wins, null::text as category, null::text as reason,
        null::date as awarded_at, q.points::int as points
      from ${tb("qualification_results")} r
      join ${tb("stage_qualifications")} q on q.id = r.qualification_id and q.destination_type = 'placement' and q.points is not null
      join ${tb("entrants")} e on e.id = r.entrant_id and e.team_id is not null
      join ${tb("tournaments")} t on t.id = e.tournament_id and (t.active or t.is_ghost) and t.point_type_id is not null
      order by e.team_id, e.tournament_id, q.points desc)
      union all
      select
        t.point_type_id, e.team_id, 'match_wins', t.id, s.id, null::bigint,
        s.name, null::int, count(*)::int, null::text, null::text, null::date, (count(*) * s.match_win_points)::int
      from ${tb("matches")} m
      join ${tb("stage_containers")} c on c.id = m.container_id
      join ${tb("stages")} s on s.id = c.stage_id and s.match_win_points > 0
      join ${tb("tournaments")} t on t.id = s.tournament_id and (t.active or t.is_ghost) and t.point_type_id is not null
      join ${tb("entrants")} e on e.id = m.winner_id and e.team_id is not null
      where m.status = 'completed' and not m.is_forfeit and m.entrant_a_id is not null and m.entrant_b_id is not null
      group by t.point_type_id, e.team_id, t.id, s.id, s.name, s.match_win_points
      union all
      select
        a.point_type_id, a.team_id, 'adjustment', null::bigint, null::bigint, a.id,
        null::text, null::int, null::int, nullif(a.category, ''), a.reason, a.awarded_at, a.amount
      from ${tb("point_entries")} a
      where a.qualification_result_id is null and a.amount <> 0
    ) l
    join ${tb("point_types")} pt on pt.id = l.point_type_id
    join ${tb("teams")} tm on tm.id = l.team_id and not tm.is_ghost
    left join ${tb("tournaments")} t on t.id = l.tournament_id`,
  };
}

const baseQuery = (game: GameSlug, dataset: OpenDataDataset): SQL => baseQueries(game)[dataset];

const SEARCH_COLUMNS: Record<OpenDataDataset, string[]> = {
  games: ["tournament_name", "blue_team_name", "red_team_name"],
  game_players: ["tournament_name", "player_handle", "team_name", "champion"],
  roster_entries: ["player_handle", "team_name", "role"],
  organizations: ["name", "tags"],
  point_types: ["name"],
  points: ["point_type_name", "team_name", "tournament_name", "category"],
  tournaments: ["name", "region", "category", "location", "organizer_name"],
  teams: ["name", "short_name"],
  players: ["handle", "first_name", "last_name", "current_team_name"],
  matches: ["tournament_name", "stage_name", "team_a_name", "team_b_name"],
  maps: ["tournament_name", "map_name", "team_a_name", "team_b_name"],
  map_players: ["tournament_name", "map_name", "player_handle", "team_name", "agent"],
};
function searchClause(dataset: OpenDataDataset, q: string): SQL {
  if (!q) return sql`true`;
  const pattern = stripAccents(q.toLowerCase());
  const clauses = SEARCH_COLUMNS[dataset].map((key) => foldedIlikeExpr(sql`d.${sql.identifier(key)}`, pattern));
  return sql`(${sql.join(clauses, sql` or `)})`;
}
// Filters are validated by parseBrowseQuery, columns and list values are known here.
function filterClauses(game: GameSlug, dataset: OpenDataDataset, filters: OpenDataFilter[]): SQL[] {
  return filters.map(({ column: key, value }) => {
    const column = openDataMeta(game, dataset).columns.find((c) => c.key === key);
    if (!column) throw new Error("unknown filter column");
    const ref = sql`d.${sql.identifier(key)}`;
    if (column.type === "boolean") return sql`${ref} = ${value === "true"}`;
    if (OPENDATA_LIST_VALUES[column.type]) return sql`${ref} = ${value}`;
    if (isIntegerColumnType(column.type)) return sql`${ref} = ${Number(value)}`;
    return foldedIlikeExpr(sql`${ref}::text`, stripAccents(value.toLowerCase()));
  });
}
function sortExpression(game: GameSlug, dataset: OpenDataDataset, sort: string): SQL {
  const column = openDataMeta(game, dataset).columns.find((c) => c.key === sort);
  if (!column) throw new Error("unknown sort column");
  // A socials object has no natural order, it sorts by how many links it holds.
  if (column.type === "socials") return sql`(select count(*) from jsonb_object_keys(d.socials))`;
  if (column.type === "text" || column.type === "longText") return sql`lower(d.${sql.identifier(sort)})`;
  return sql`d.${sql.identifier(sort)}`;
}
async function runWithTimeout<T extends Record<string, unknown>>(query: SQL, timeoutMs: number, client: typeof db = openDataDb): Promise<T[]> {
  const run = (target: typeof db) =>
    target.transaction(async (tx) => {
      await tx.execute(sql.raw(`set local statement_timeout = ${timeoutMs}`));
      const result = await tx.execute(query);
      return result.rows as T[];
    });
  // The portal tolerates replication lag. A caller passing another client (webhooks: read after write) stays on it.
  return client === openDataDb ? readWithFallback(run, openDataDb) : run(client);
}
export type OpenDataPageQuery = {
  game: GameSlug;
  dataset: OpenDataDataset;
  sort: string;
  direction: "asc" | "desc";
  page: number;
  perPage: number;
  q: string;
  filters: OpenDataFilter[];
};
/**
 * `light` is for a loaded site: the total is counted apart, so that the costly columns are only computed for the rows of
 * the page instead of every match of the selection.
 */
export async function queryOpenDataPage(query: OpenDataPageQuery, light = false): Promise<{ rows: OpenDataRow[]; total: number }> {
  const { game, dataset, sort, direction, page, perPage, q, filters } = query;
  const where = sql.join([searchClause(dataset, q), ...filterClauses(game, dataset, filters)], sql` and `);
  const order = sql`${sortExpression(game, dataset, sort)} ${direction === "asc" ? sql`asc` : sql`desc`} nulls last, d.id asc`;
  const rows = await runWithTimeout<OpenDataRow & { __total?: number }>(
    sql`select d.*${light ? sql`` : sql`, count(*) over ()::int as __total`}
      from (${baseQuery(game, dataset)}) d
      where ${where}
      order by ${order}
      limit ${perPage} offset ${(page - 1) * perPage}`,
    BROWSE_TIMEOUT_MS,
  );
  if (light || (rows.length === 0 && page > 1)) {
    const [countRow] = await runWithTimeout<{ total: number }>(
      sql`select count(*)::int as total from (${baseQuery(game, dataset)}) d where ${where}`,
      BROWSE_TIMEOUT_MS,
    );
    return { rows: rows.map(({ __total: _total, ...row }) => row), total: countRow?.total ?? 0 };
  }
  const total = rows[0]?.__total ?? 0;
  return { rows: rows.map(({ __total: _total, ...row }) => row), total };
}

/** Runs one query of an export in a gate slot. `followUp` marks every part after the first. */
export type ExportGate = <T>(run: (light: boolean) => Promise<T>, followUp: boolean) => Promise<T>;

/** `light` is for a loaded site: the rows come in short queries with a pause between them, instead of one long one. */
export async function queryOpenDataExport(
  game: GameSlug,
  dataset: OpenDataDataset,
  q: string,
  filters: OpenDataFilter[],
  gate: ExportGate,
): Promise<OpenDataRow[]> {
  const where = sql.join([searchClause(dataset, q), ...filterClauses(game, dataset, filters)], sql` and `);
  const select = (after: SQL) => sql`select d.* from (${baseQuery(game, dataset)}) d where ${where} ${after}`;
  const chunkAfter = (id: number) =>
    runWithTimeout<OpenDataRow>(select(sql`and d.id > ${id} order by d.id asc limit ${LIGHT_EXPORT_CHUNK}`), EXPORT_TIMEOUT_MS);

  const first = await gate(
    async (light) => ({ light, rows: light ? await chunkAfter(0) : await runWithTimeout<OpenDataRow>(select(sql`order by d.id asc`), EXPORT_TIMEOUT_MS) }),
    false,
  );
  const { rows } = first;
  if (!first.light) return rows;

  // The slot is given back between chunks, so that a long export does not hold up every other query.
  let chunk = rows;
  while (chunk.length === LIGHT_EXPORT_CHUNK) {
    const last = chunk[chunk.length - 1]!.id as number;
    await new Promise((resolve) => setTimeout(resolve, LIGHT_EXPORT_PAUSE_MS));
    chunk = await gate(() => chunkAfter(last), true);
    rows.push(...chunk);
  }
  return rows;
}

export async function queryOpenDataCounts(game: GameSlug): Promise<Partial<Record<OpenDataDataset, number>>> {
  const counts = openDataDatasets(game).map((dataset) => sql`(select count(*)::int from (${baseQuery(game, dataset)}) d) as ${sql.identifier(dataset)}`);
  const [row] = await runWithTimeout<Partial<Record<OpenDataDataset, number>>>(sql`select ${sql.join(counts, sql`, `)}`, BROWSE_TIMEOUT_MS);
  return row ?? {};
}

/** Public rows of these ids, keyed by id. Used by the webhooks (main pool): a hidden or ghost row is absent. */
export async function queryOpenDataRowsByIds(dataset: OpenDataDataset, ids: number[], game: GameSlug = "valorant"): Promise<Map<number, OpenDataRow>> {
  if (ids.length === 0) return new Map();
  const rows = await runWithTimeout<OpenDataRow>(
    sql`select d.* from (${baseQuery(game, dataset)}) d where d.id = any(${sql.raw(`array[${ids.map((id) => Math.trunc(id)).join(",")}]::int[]`)})`,
    EXPORT_TIMEOUT_MS,
    db,
  );
  return new Map(rows.map((row) => [row.id as number, row]));
}
