# GCS Rating

How the GCS rating works, as implemented in `src/rating/` (formula version 2).

The rating is one number per player per map, read like HLTV or VLR: around `1.00` is average, higher is better, lower is worse. Each player is compared to what is normally expected from **their agent, on the sides they played**, so a Controller at `1.15` and a Duelist at `1.15` both performed equally far above their job.

---

## 1. The calculation at a glance

1. **Win probability**: every kill and plant changes the attackers' chance to win the round. That change is credited to the players involved.
2. **Seven components** are measured per round for each player.
3. Each component is **compared to the baseline** of the agent, which gives a z score.
4. The z scores are **weighted by role** and added up.
5. The sum is **scaled** around `1.00`, then the **clutch bonus** is added.

```
z_c    = clamp((value_c - expected_c) / sd_c, -3, 3)
S      = Σ_c weight[role][c] × z_c
rating = max(0, 1 + k × S + clutchBonus)
```

---

## 2. The seven components

Each one is a sum over the map divided by the rounds played.

| Code | Name | What is summed |
|---|---|---|
| `imp` | Impact | Win probability credits (section 3) |
| `kil` | Kills | Kills on opponents, each weighted by the eco factor |
| `srv` | Survival | `1` per round, minus `1` for a death, minus only `0.5` for a traded death |
| `dmg` | Damage | Damage dealt to opponents (ADR) |
| `kst` | KAST | Rounds with a kill, an assist, a survival or a traded death |
| `ast` | Assists | `1` per utility assist, `0.5` per damage assist |
| `opn` | Opening duels | `+1` for the first kill, `-1` for the first death (`-0.5` if traded) |

**Eco factor**: `clamp(√(victimLoadout / killerLoadout), 0.6, 1.4)`. Killing a better equipped player is worth more. Loadouts have a floor of 400.

**Trade**: a death is traded when a teammate of the victim kills the killer within 3 seconds.

**Utility and damage assists**: Riot does not say why a player got an assist. If the assistant dealt no damage to the victim during the round, it is a **utility assist** (flash, reveal, stun...). Otherwise it is a **damage assist**.

`imp` overlaps with `kil` and `opn` on purpose: `imp` measures the context, the others measure the raw output.

---

## 3. Impact (win probability)

### 3.1 Round state

A state is made of:

* attackers alive and defenders alive,
* spike planted or not,
* economy advantage: attackers, even or defenders.

The economy comes from each team's total loadout: eco (up to 5000), force (up to 20000) or full buy. Teams in the same tier are even, and pistol rounds (1 and 13) are always even.

A revived player (Sage, Clove) is counted as alive again.

### 3.2 Win probability table

`P(state)` is the probability that the attackers win the round. It is learned from all stored maps.

Rare states are smoothed toward simpler ones, in this order: planted or not, then player difference, then player counts, then the full state with economy.

```
P(level) = (atkWins + 20 × P(previous level)) / (visits + 20)        starting from 0.5
```

Two states are fixed: all defenders dead gives `1`, all attackers dead gives `0` (even after a plant).

### 3.3 Who gets the credit

`Δ` is the change of win probability, seen from the team that benefits.

| Event | Credit |
|---|---|
| Kill | Killer `+Δ`, victim `-Δ` (`-0.5 × Δ` if traded) |
| Utility assist | `+0.25 × Δ`, taken from the killer's share |
| Damage assist | `+0.15 × Δ`, taken from the killer's share |
| Several assists | Together capped at `0.5 × Δ`, so the killer keeps at least half |
| Plant | Planter `+Δ` |
| Team kill | Killer `-Δ`, the victim loses no impact |
| Death to one's own utility or weapon | Victim `-Δ` |
| Fall caused by an enemy | A normal kill |
| Environment death (fall with no killer, spike explosion, crush) | Nothing: no impact, no survival or KAST penalty |
| Defuse, detonation, time out | Nothing |

A team kill or a self inflicted death still counts against the victim's survival.

### 3.4 Example (illustrative numbers)

5v5, both teams full buy, `P = 0.50`. Neon (attack) kills a defender after a Breach flash. The state becomes 5v4, `P = 0.64`, so `Δ = 0.14`.

| Player | Impact |
|---|---:|
| Neon (killer) | `+0.105` |
| Breach (utility assist) | `+0.035` |
| Victim (not traded) | `-0.140` |

A fifth kill when already 5v1 after the plant moves `P` by very little, so an exit frag is worth almost nothing.

---

## 4. Comparing to the expected value

### 4.1 Baselines

For every agent, every role and the whole database, the model stores the mean of each component per side, and its standard deviation per map (maps of at least 10 rounds).

A baseline with little data is pulled toward the level above:

```
role  = blend of (role, global),  global counting as 5000 rounds
agent = blend of (agent, role),   role counting as 2000 rounds

blend = (n × child + M × parent) / (n + M)        n = rounds of the child, M = rounds of the parent
```

So a popular agent uses its own numbers, and a new agent starts close to its role average.

### 4.2 Side mix

```
expected = (atkRounds × atkMean + defRounds × defMean) / (atkRounds + defRounds)
```

A player who played more rounds in attack is compared to a more attack heavy expectation.

### 4.3 Z score

The z score says how many standard deviations the player is above or below the expectation. It is limited to `[-3, 3]` so one extreme stat cannot take over the rating.

---

## 5. Role weights

The role is the role of the agent picked **on that map**. Each column adds up to 1.

| Component | Duelist | Initiator | Controller | Sentinel | Unknown agent |
|---|---:|---:|---:|---:|---:|
| Impact | 0.30 | 0.30 | 0.30 | 0.30 | 0.30 |
| Kills | 0.18 | 0.12 | 0.14 | 0.14 | 0.145 |
| Survival | 0.07 | 0.08 | 0.16 | 0.16 | 0.1175 |
| Damage | 0.10 | 0.08 | 0.08 | 0.08 | 0.085 |
| KAST | 0.07 | 0.13 | 0.18 | 0.16 | 0.135 |
| Assists | 0.03 | 0.20 | 0.10 | 0.06 | 0.0975 |
| Opening duels | 0.25 | 0.09 | 0.04 | 0.10 | 0.12 |

* **Duelist**: takes the first duel and converts it. Dying is less of a problem.
* **Initiator**: sets up teammates, so assists matter most.
* **Controller**: must stay alive for smokes, post plant and retake.
* **Sentinel**: anchors and holds, so survival and consistency matter.

The weights apply to the **gap with the agent norm**, not to raw numbers. A Duelist with a normal opening record for a Duelist gets about `0` there.

Agent roles are a static table in `agent-roles.ts`. **Add new agents to it**, otherwise they use the unknown column.

---

## 6. Scale and clutch bonus

**`k`** is computed at each model rebuild so that per map ratings have a standard deviation of **0.40**. Most ratings therefore fall between 0 and 2, with an average close to `1.00`.

**Clutch**: a player is in a clutch when they become the last one alive on their team while at least one opponent is alive. If the team wins the round:

| Situation | 1v1 | 1v2 | 1v3 | 1v4 | 1v5 |
|---|---:|---:|---:|---:|---:|
| Bonus | 0.03 | 0.06 | 0.10 | 0.15 | 0.20 |

```
clutchBonus = sum of bonuses × 20 / roundsPlayed
```

It is only ever a bonus, added after scaling.

---

## 7. Over several maps

```
rating = Σ (mapRating × rounds) / Σ rounds
```

A 26 round map counts twice as much as a 13 round map. Maps without a rating are ignored.

Display: green from `1.10`, red at `0.90` or lower, `-` when there is no rating.

---

## 8. Model, storage and recompute

The **model** (win probability table, baselines, `k`) is stored in `rating_models`, with one active row. New matches are rated with the active model and do not change it, so existing ratings never move on their own.

Each row of `map_player_stats` stores `rating`, `rating_rounds`, `rating_components` (value and z score of each component, plus the clutch bonus) and `rating_model_id`.

From `apps/web`:

```bash
npm run ratings:recompute -- --dry-run   # print the report only
npm run ratings:recompute                # new model, then rewrite every rating
```

**When you change the formula or a constant**, bump `RATING_FORMULA_VERSION` in `constants.ts`, then run the recompute. Until then, new matches stay unrated, because a model built with another version is ignored.

A map is **not rated** when:

* there is no active model for the current formula version,
* it has no usable round data (rounds, winner and sides),
* a player is not linked to a person.

---

## 9. Code map

| File | Content |
|---|---|
| `constants.ts` | Every tunable value and the role weights |
| `agent-roles.ts` | Agent to role table |
| `kill-cause.ts` | Player, self or environment death |
| `win-probability.ts` | Round timeline and win probability table |
| `components.ts` | The seven components and clutches |
| `rating.ts` | Baselines, calibration and final rating |
| `from-riot.ts` | Input built from a Riot match |
| `apps/web/src/lib/rating/` | Input from stored data, recompute, active model |
