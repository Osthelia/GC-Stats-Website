/**
 * GC-Stats — lol types module
 *
 * Subset of Riot's Match-V5 match and timeline DTOs that the LoL import reads.
 * Only fields the mapper uses are typed; Riot adds fields all the time, and
 * anything extra in the JSON is simply ignored.
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

/** Riot team ids: 100 is the blue side, 200 the red side. */
export type RiotTeamId = 100 | 200;

export interface RiotMatchMetadataDto {
  dataVersion: string;
  matchId: string;
  participants: string[]; // puuids, in participantId order
}

export interface RiotPerkSelectionDto {
  perk: number; // rune id
  var1?: number;
  var2?: number;
  var3?: number;
}

export interface RiotStatPerksDto {
  offense: number;
  flex: number;
  defense: number;
}

export interface RiotPerkStyleDto {
  style: number;
  selections: RiotPerkSelectionDto[];
}

export interface RiotParticipantDto {
  puuid: string;
  riotIdGameName?: string; // shown in the import preview, e.g. "SLYA Pivotless"
  riotIdTagline?: string;
  summonerName?: string; // the name before Riot IDs (late 2023), e.g. "BIG Crowmac"
  participantId: number; // 1–10
  teamId: RiotTeamId;
  teamPosition: string; // TOP | JUNGLE | MIDDLE | BOTTOM | UTILITY | "" when unknown; AFK or shuffled in tournament games
  positionAssignedByMatchmaking?: string; // TOP | JUNGLE | ...; the lobby order in tournament games. Missing in older games (2025)
  championId: number; // Riot's numeric champion id; the display name comes from Data Dragon
  championName: string; // Riot's internal id, e.g. "JarvanIV"; the fallback when the id is unknown
  kills: number;
  deaths: number;
  assists: number;
  totalMinionsKilled: number;
  neutralMinionsKilled: number;
  goldEarned: number;
  totalDamageDealtToChampions: number;
  visionScore: number;
  item0: number;
  item1: number;
  item2: number;
  item3: number;
  item4: number;
  item5: number;
  item6: number;
  /** The role quest item (support or jungle quest). Not one of the item slots; 0 or missing when there is none. */
  roleBoundItem?: number;
  perks: { styles: RiotPerkStyleDto[]; statPerks?: RiotStatPerksDto };
  spell1Id: number; // summoner spell ids, e.g. 4 Flash, 14 Ignite
  spell2Id: number;
  win: boolean;
  gameEndedInSurrender?: boolean;
  gameEndedInEarlySurrender?: boolean;
}

export interface RiotObjectiveDto {
  first: boolean;
  kills: number;
}

export interface RiotTeamDto {
  teamId: RiotTeamId;
  win: boolean;
  bans: { championId: number; pickTurn: number }[];
  objectives: {
    baron: RiotObjectiveDto;
    champion: RiotObjectiveDto;
    dragon: RiotObjectiveDto;
    inhibitor: RiotObjectiveDto;
    riftHerald: RiotObjectiveDto;
    tower: RiotObjectiveDto;
    horde?: RiotObjectiveDto; // void grubs; missing in games from before they existed (2024)
    atakhan?: RiotObjectiveDto;
    [objective: string]: RiotObjectiveDto | undefined;
  };
}

export interface RiotMatchInfoDto {
  gameId: number;
  platformId: string; // e.g. "EUW1"
  gameCreation: number; // epoch ms
  gameDuration: number; // seconds
  gameVersion: string;
  mapId: number;
  queueId: number;
  participants: RiotParticipantDto[];
  teams: RiotTeamDto[];
}

/** Riot Match-V5 `/lol/match/v5/matches/{matchId}` response. */
export interface RiotMatchDto {
  metadata: RiotMatchMetadataDto;
  info: RiotMatchInfoDto;
}

export interface RiotTimelineParticipantDto {
  puuid: string;
  participantId: number;
}

/** Riot's per-frame damage totals. The two named fields are the ones the rows keep. */
export interface RiotDamageStatsDto {
  totalDamageDoneToChampions: number;
  totalDamageTaken: number;
  [stat: string]: number;
}

export interface RiotParticipantFrameDto {
  totalGold: number;
  currentGold: number;
  xp: number;
  level: number;
  minionsKilled: number;
  jungleMinionsKilled: number;
  position: { x: number; y: number };
  championStats: Record<string, number>;
  damageStats: RiotDamageStatsDto;
}

export interface RiotTimelineEventDto {
  type: string;
  timestamp: number; // ms from game start
  realTimestamp?: number;
  participantId?: number;
  killerId?: number;
  victimId?: number;
  creatorId?: number;
  assistingParticipantIds?: number[];
  // 100 or 200 for a side; also 300 for a monster that died to neutral damage (no side took it) and 0 on a dragon
  // soul notice (DRAGON_SOUL_GIVEN). Not RiotTeamId, so no code maps those to a side by accident.
  teamId?: number;
  killerTeamId?: number;
  position?: { x: number; y: number };
  monsterType?: string;
  monsterSubType?: string;
  buildingType?: string;
  towerType?: string;
  laneType?: string;
  wardType?: string;
  killType?: string;
  transformType?: string;
  itemId?: number;
  skillSlot?: number;
  bounty?: number;
  name?: string; // DRAGON_SOUL_GIVEN
  [field: string]: unknown;
}

export interface RiotTimelineFrameDto {
  timestamp: number;
  participantFrames: Record<string, RiotParticipantFrameDto>; // keyed by participantId "1"–"10"
  events: RiotTimelineEventDto[];
}

/** Riot Match-V5 `/lol/match/v5/matches/{matchId}/timeline` response. */
export interface RiotTimelineDto {
  metadata: RiotMatchMetadataDto;
  info: {
    frameInterval: number;
    gameId: number;
    participants: RiotTimelineParticipantDto[];
    frames: RiotTimelineFrameDto[];
  };
}
