#!/usr/bin/env python3
"""Apply one upload bundle to the source data, then rebuild. The single way new information enters the system.

    npm run apply-upload -- data/uploads/2026-10-21-y81-week1            # validate, apply, log, npm run rebuild
    npm run apply-upload -- data/uploads/2026-10-21-y81-week1 --check    # validate only
    npm run apply-upload -- <dir> --no-rebuild                           # apply + log, skip the rebuild

A bundle is a folder data/uploads/<YYYY-MM-DD>-<slug>/ with
  manifest.json   the structured mutations (format below)
  notes.md        the uploader's free text, verbatim (optional)
  images/         copies of the screenshots (optional; a manifest may instead point at files elsewhere)

manifest.json
  id         unique id (the folder name); data/y80/mutations_log.json records applied ids, so a bundle applies once
  created    YYYY-MM-DD
  images     [{file, path?, shows?}] or groups [{group, path?, files: [...], shows?}]
  ai_steps   [{step, reason, trigger, ...}]: the AI work done to produce the mutations. Allowed steps only:
             transcribe | portrait→look | tag notes | speech | art | story | takes | tribute
  mutations  [{lane, op, target, value, source, reason, trigger}]
             source: "owner" or "image:<file or group in images>" (the story, takes and tribute lanes also take
             "data:<files read>"; the stats lane also takes "save:<file>", the game's own save, see save)
  save       {file, path, sha256, season, week, complete}: present when the bundle was read from the game's save by
             scripts/save_read.py; every "save:<file>" source must name this file. Reading a save is data entry, not
             an AI step (no ai_steps needed)

Lanes and ops (deterministic; nothing is inferred here):
  stats  player.set     target "POS:Name"           value {players.json fields}; creates the player if new.
                                                    Career totals never go down (a drop is a misread) unless
                                                    value has "_allow_decrease": true
         player.rename  target "POS:Old Name"       value "New Name": renames the player in players.json, owner_facts,
                                                    sprites, speeches, journal tags and every market_history snapshot.
                                                    Stories are not touched: rewrite them with story.set
         fact.set       target "players/<name>/<field>" (or any path in owner_facts.json)  value: the new value
         fact.add       target path to a list        value: item(s) appended if missing
         fact.remove    target path                  value: list item to drop, or null to delete the key
         superbowl.set  target "Y80"                 value {number, roman, winner, score, loser, your_result, your_team}
                                                    ("note": null removes the row's note once the gap it described is filled)
         coach.season   target "80"                  value {team, abbr, w, l, t, finish}
         coach.set      target "<field>"             value: coach.json field (record, bests, age…; currentStint
                                                    {team, abbr, from} = a club switch before the new club plays)
         record.set     target "<record name>"       value {mark, holder, year} plus, from a save, {week, opponent,
                                                    qb, exact}: a game or play's week and opposing club, the QB on a
                                                    play, the exact mark (2 decimals); a partial value merges
         baseline       target "<data file>"         value {sha256}: marks the file state a history starts from
         save.state     target "Y93w16"              value {season, week, club, settings, staff, counters, clubs,
                                                    coachGames, coachHistory, leagueGames, players, newPlayers}: the LIVE state read
                                                    from the game's save (ages, ratings and ceilings, contracts, salary,
                                                    signed_year, injuries, the season so far, club records, the coach's
                                                    game log; the Front Office's club state, coordinators and lifetime
                                                    counters), written whole to
                                                    data/y80/save_state.json. Source "save:<file>" only; players keyed
                                                    by Retro Vault key (POS:Name); never morale, height/weight or the
                                                    game's Hall of Fame flags
         save.careers   target "Y<season>"            value {"POS:Name": {born, delay, signed?, club?, left?, last_games?, number?}}:
                                                    each player's career clock read from the game's save (birth season:
                                                    age in season Y = Y - born; retirement delays; the season of the
                                                    coach's last transaction with him; his last club; a retiree's
                                                    final-season games; his jersey number, 0-99, for the figures), written whole to data/y80/save_careers.json
                                                    for scripts/infer_stints.py. Source "save:<file>" only
         extras.set     target "<section>/<key>"     value: the new entry in data/y80/screenshot_extras.json, or null to
                                                    delete it. <section> must be an existing section (season_lines,
                                                    player_cards, family, ...); the key can't be empty
  looks  sprite.set     target "<name>"              value {skin, hair, facial, accessories, build?, height?, pose?, notes?}
         sprite.image   target "<name>"              value {file: <path in the bundle>, as: <file name>} copied to
                                                    public/data/sprites/ and set as the look's image
         card.design    target "<name>"              value: the owner's card-design request (owner_facts card_design)
  notes  journal.add    target "<note id>"           value {text, kind, season?, players[], teams[], seasons[]}.
                                                    text must appear verbatim in notes.md: notes are never rewritten
  speech speech.set     target "<player name>"       value {reason, trigger, text}: writes (or rewrites) a Hall of Fame
                                                    induction speech in data/y80/speeches.json. Needs the 'speech' AI
                                                    step; the text must follow the CLAUDE.md speech rules (120-190
                                                    words, no em dashes, closing "..., welcome to the Hall of Fame.")
         speech.remove  target "<player name>"       value null: deletes the speech of a player who is no longer a Hall
                                                    of Famer (the owner changed the Hall of Fame rule)
  story  story.set      target "Y82"                 value {reason, trigger, tagline, articles[], didYouKnow[]?}: writes (or rewrites)
                                                    the season's story in data/y80/stories.json. Needs the 'story'
                                                    AI step; scripts/story_check.py checks the CLAUDE.md story rules
         story.remove   target "Y82"                 value null: deletes a season's story (the owner keeps only the
                                                    latest seasons' stories on the site)
                                                    (lengths, no em dashes, tags exist, every number cited in stats[]
                                                    and matching its source, quotes only from the owner's journal)
  takes  takes.set      target "Y90"                 value {reason, trigger, intro?, takes[]}: writes (or rewrites) the
                                                    season's Hot Takes in data/y80/hot_takes.json. Needs the 'takes' AI
                                                    step; scripts/story_check.py check_takes holds each take to the
                                                    story rules (every number cited and matching its source, no em
                                                    dashes, quotes only nicknames, no owner or second person), body
                                                    60-180 words, heat 1-3, ids y90-take-<slug> unique everywhere
  tribute tribute.set   target "RB:Ryland Maxwell"   value {reason, trigger, nickname?, deck, chapters[]}: writes (or
                                                    rewrites) a player's tribute in data/y80/tributes.json, a long-form
                                                    feature on his whole career. Needs the 'tribute' AI step;
                                                    scripts/story_check.py check_tribute holds every chapter to the
                                                    story rules (each figure cited and matching its source, no em
                                                    dashes, quotes only nicknames, no owner or second person), kinds
                                                    chapter | trade | market | rival | lastlap | numbers
          tribute.remove target "RB:Ryland Maxwell"  value null: deletes a player's tribute
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "y80"
sys.path.insert(0, str(ROOT / "scripts"))
import story_check  # noqa: E402
LOG = SRC / "mutations_log.json"
FILES = {
    "players": SRC / "players.json",
    "facts": SRC / "owner_facts.json",
    "super_bowls": SRC / "super_bowls.json",
    "coach": SRC / "coach.json",
    "records": SRC / "records.json",
    "sprites": SRC / "sprites.json",
    "journal": SRC / "journal.json",
    "speeches": SRC / "speeches.json",
    "extras": SRC / "screenshot_extras.json",
    "stories": SRC / "stories.json",
    "takes": SRC / "hot_takes.json",
    "tributes": SRC / "tributes.json",
    "schedules": SRC / "schedules.json",
    "save_state": SRC / "save_state.json",
    "save_careers": SRC / "save_careers.json",
}
MARKET = SRC / "market_history.json"  # written by market_snapshot.ts in its own compact layout; renamed as text
SPRITE_IMAGES = ROOT / "public" / "data" / "sprites"
STORIES_ABOUT = ("Season Story: the third AI-authored lane (owner-approved). One news package per completed season, "
                 "written only by a story.set upload mutation; facts only from the data, every number cited in stats[] "
                 "with its source (scripts/story_check.py). Never hand-edit.")

TAKES_ABOUT = ("Hot Takes: the fourth AI-authored lane (owner-approved 2026-11-12, \"New AI lane\"). Columnist opinions "
               "per completed season, written only by a takes.set upload mutation; every figure cited in stats[] with its "
               "source and checked like the Season Story (scripts/story_check.py check_takes). Never hand-edit.")

TRIBUTES_ABOUT = ("Player Tributes: the fifth AI-authored lane (owner-approved 2026-11-14, \"both yes\"). A long-form "
                  "feature per player on his whole career, keyed POS:Name, written only by a tribute.set upload mutation; "
                  "every figure cited in stats[] with its source and checked like the Season Story "
                  "(scripts/story_check.py check_tribute). Never hand-edit.")

SAVE_CAREERS_ABOUT = ("Each player's career clock read from the game's save (scripts/save_read.py --careers), written only "
                      "by a save.careers upload mutation and replaced whole by each: born (age in season Y = Y - born), "
                      "delay (retirement delays), signed (the season of the coach's last transaction with him: signed, "
                      "re-signed or traded either way), club (his last club), left (retired or cut) and, for a retiree, "
                      "last_games (his final season's games), number (his jersey number), ages (every age a save recorded, by season: the game "
                      "sometimes holds a veteran's age, so born is the earliest season any save implies). "
                      "scripts/infer_stints.py uses them as hard limits on each "
                      "career. Never hand-edit.")

SAVE_STATE_ABOUT = ("Live state of the current season read from the game's own save (scripts/save_read.py --state), written "
                    "only by a save.state upload mutation: ages, ratings and ceilings, contracts, injuries, the season so "
                    "far per player (Retro Vault keys), club records, the coach's game log, the club's settings, "
                    "coordinators (staff) and lifetime counters (achievements). Replaced whole by each "
                    "save.state. Facts only; never hand-edit.")
SAVE_FORBIDDEN = {"attitude", "morale", "height", "weight", "hof", "hof_candidate"}  # owner: no morale, bio is age only,
# never the game's Hall of Fame

SCHEDULES_ABOUT = ("Week-by-week league scores, final standings and the coach's opponents per season, transcribed from "
                   "the game's LEAGUE schedule, standings and season summary screens (schedule.set). Facts only; never hand-edit.")

AI_STEPS = {"transcribe", "portrait→look", "tag notes", "speech", "art", "story", "takes", "tribute"}
LANE_OPS = {
    "stats": {"player.set", "player.rename", "fact.set", "fact.add", "fact.remove", "superbowl.set", "coach.season", "coach.set",
              "record.set", "baseline", "extras.set", "schedule.set", "save.state", "save.careers"},
    "looks": {"sprite.set", "sprite.image", "card.design"},
    "notes": {"journal.add"},
    "speech": {"speech.set", "speech.remove"},
    "story": {"story.set", "story.remove"},
    "takes": {"takes.set"},
    "tribute": {"tribute.set", "tribute.remove"},
}
# AI step that must be logged when a lane's mutations come from images / owner prose
NEEDS_STEP = {("stats", "image"): "transcribe", ("looks", "image"): "portrait→look", ("notes", "owner"): "tag notes",
              ("speech", "owner"): "speech", ("speech", "image"): "speech",
              ("story", "data"): "story", ("story", "owner"): "story", ("story", "image"): "story",
              ("takes", "data"): "takes", ("takes", "owner"): "takes", ("takes", "image"): "takes",
              ("tribute", "data"): "tribute", ("tribute", "owner"): "tribute", ("tribute", "image"): "tribute"}
CAREER_KEYS = {"g", "att", "cmp", "yds", "td", "int", "sck", "ratt", "ryds", "rtd", "fum", "rec", "recyds", "rectd",
               "blk", "tkl", "ff", "rings", "mvp", "opoy", "dpoy", "roty", "sbmvp"}
FACT_ORDER = ["team", "team_history", "retired_with", "status", "tag", "card", "card_design", "career", "real_nfl"]


def dump(obj) -> str:
    return json.dumps(obj, indent=1, ensure_ascii=False) + "\n"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class Bad(Exception):
    pass


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------
def image_names(manifest) -> set[str]:
    names = set()
    for im in manifest.get("images", []):
        if im.get("file"):
            names.add(im["file"])
        if im.get("group"):
            names.add(im["group"])
            names.update(im.get("files", []))
    return names


def validate(bundle: Path, manifest: dict) -> list[str]:
    errs = []
    if not manifest.get("id"):
        errs.append("manifest has no id")
    images = image_names(manifest)
    steps = manifest.get("ai_steps", [])
    for s in steps:
        if s.get("step") not in AI_STEPS:
            errs.append(f"ai_steps: {s.get('step')!r} is not an allowed AI step ({', '.join(sorted(AI_STEPS))})")
        if not s.get("reason") or not s.get("trigger"):
            errs.append(f"ai_steps: {s.get('step')} needs a reason and a trigger")
    done = {s.get("step") for s in steps}
    notes_md = (bundle / "notes.md").read_text() if (bundle / "notes.md").exists() else ""
    for i, m in enumerate(manifest.get("mutations", [])):
        where = f"mutation {i} ({m.get('op')} {m.get('target')})"
        for k in ("lane", "op", "target", "source", "reason", "trigger"):
            if not m.get(k):
                errs.append(f"{where}: missing {k}")
        if "value" not in m:
            errs.append(f"{where}: missing value")
        lane, op, src = m.get("lane"), m.get("op"), str(m.get("source", ""))
        if op not in LANE_OPS.get(lane, set()):
            errs.append(f"{where}: op {op!r} is not in lane {lane!r}")
        kind = "image" if src.startswith("image:") else "owner" if src == "owner" else \
            "data" if src.startswith("data:") and lane in ("story", "takes", "tribute") else \
            "save" if src.startswith("save:") and lane == "stats" else None
        if kind is None:
            errs.append(f"{where}: source must be 'owner' or 'image:<file>'" + (" or 'data:<files>'" if lane in ("story", "takes", "tribute") else "")
                        + (" or 'save:<file>'" if lane == "stats" else ""))
        elif kind == "image" and src[6:] not in images:
            errs.append(f"{where}: {src} is not listed in images")
        elif kind == "save" and src[5:] != (manifest.get("save") or {}).get("file"):
            errs.append(f"{where}: {src} is not the manifest's save file ({(manifest.get('save') or {}).get('file')})")
        if op == "save.careers":
            if kind != "save":
                errs.append(f"{where}: save.careers needs source 'save:<file>' (it is read from the game's save)")
            errs += [f"{where}: {e}" for e in save_careers_errors(str(m.get("target", "")), m.get("value"), manifest)]
        if op == "save.state":
            if kind != "save":
                errs.append(f"{where}: save.state needs source 'save:<file>' (it is read from the game's save)")
            errs += [f"{where}: {e}" for e in save_state_errors(str(m.get("target", "")), m.get("value"), manifest)]
        need = None if op in ("speech.remove", "story.remove", "tribute.remove") else NEEDS_STEP.get((lane, kind))  # a deletion writes no AI text
        if need and need not in done and not (lane == "notes" and not (m.get("value") or {}).get("players") and not (m.get("value") or {}).get("teams")):
            errs.append(f"{where}: needs the {need!r} AI step logged in ai_steps")
        if op == "journal.add":
            text = (m.get("value") or {}).get("text", "")
            if not text or text.strip() not in notes_md:
                errs.append(f"{where}: note text must appear verbatim in notes.md")
        if op == "speech.set":
            errs += [f"{where}: {e}" for e in speech_errors(m.get("value"))]
        if op == "extras.set":
            errs += [f"{where}: {e}" for e in extras_errors(str(m.get("target", "")))]
        if op == "schedule.set":
            errs += [f"{where}: {e}" for e in schedule_errors(m.get("value"))]
        if op == "story.set":
            # at apply time a stats value that no longer matches its source is an error, not a stale warning
            story_errs, story_stale = story_check.check_season(story_check.Data(), str(m.get("target", "")), m.get("value"))
            errs += [f"{where}: {e}" for e in story_errs + story_stale]
        if op == "takes.set":
            # the same: every figure must match its source when the takes are published
            take_errs, take_stale = story_check.check_takes(story_check.Data(), str(m.get("target", "")), m.get("value"))
            errs += [f"{where}: {e}" for e in take_errs + take_stale]
        if op == "tribute.set":
            # the same: every figure must match its source when the tribute is published
            tr_errs, tr_stale = story_check.check_tribute(story_check.Data(), str(m.get("target", "")), m.get("value"))
            errs += [f"{where}: {e}" for e in tr_errs + tr_stale]
        if op == "tribute.remove" and m.get("value") is not None:
            errs.append(f"{where}: tribute.remove takes value null")
    return errs


def save_state_errors(target: str, value, manifest: dict) -> list[str]:
    """The live state: target "Y<season>w<week>" matching the value, players keyed by existing Retro Vault keys (or
    players this bundle adds), clubs from the 32, nothing the owner ruled out (morale, height/weight, the game's HOF)."""
    import re
    if not isinstance(value, dict):
        return ["value must be an object"]
    errs = []
    if not re.fullmatch(r"Y\d+w\d+", target) or target != f"Y{value.get('season')}w{value.get('week')}":
        errs.append(f'target must be "Y<season>w<week>" matching the value (Y{value.get("season")}w{value.get("week")})')

    def walk(v, path):
        if isinstance(v, dict):
            for k, x in v.items():
                if k in SAVE_FORBIDDEN:
                    errs.append(f"{path}/{k}: not allowed in the live state (owner: no morale, bio is age only, never "
                                "the game's Hall of Fame)")
                walk(x, f"{path}/{k}")
        elif isinstance(v, list):
            for i, x in enumerate(v):
                walk(x, f"{path}/{i}")
    walk(value, "value")
    rows = json.loads(FILES["players"].read_text())
    keys = {f'{r["pos"]}:{r["n"]}' for r in rows} | {m.get("target") for m in manifest.get("mutations", []) if m.get("op") == "player.set"}
    unknown = [k for k in (value.get("players") or {}) if k not in keys]
    if unknown:
        errs.append(f"players not in players.json: {', '.join(unknown[:8])}" + (" ..." if len(unknown) > 8 else ""))
    clubs = set(json.loads((SRC / "teams.json").read_text()))
    bad = [c for c in (value.get("clubs") or {}) if c not in clubs]
    bad += [p.get("team") for p in [*(value.get("players") or {}).values(), *(value.get("newPlayers") or {}).values()]
            if p.get("team") not in clubs]
    if bad:
        errs.append(f"clubs outside the 32: {', '.join(map(str, sorted(set(map(str, bad)))))}")
    if len(value.get("clubs") or {}) != 32:
        errs.append(f"clubs lists {len(value.get('clubs') or {})} clubs, not 32")
    return errs


def save_careers_errors(target: str, value, manifest: dict) -> list[str]:
    """Career clocks: target "Y<season>" matching the manifest's save, players keyed by existing Retro Vault keys, only
    the known fields, plausible values, clubs from the 32."""
    import re
    if not isinstance(value, dict) or not value:
        return ["value must be a non-empty object keyed POS:Name"]
    errs = []
    season = (manifest.get("save") or {}).get("season")
    if not re.fullmatch(r"Y\d+", target) or (season is not None and target != f"Y{season}"):
        errs.append(f'target must be "Y<season>" of the manifest\'s save (Y{season})')
    rows = json.loads(FILES["players"].read_text())
    keys = {f'{r["pos"]}:{r["n"]}' for r in rows} | {m.get("target") for m in manifest.get("mutations", []) if m.get("op") == "player.set"}
    clubs = set(json.loads((SRC / "teams.json").read_text()))
    allowed = {"born", "delay", "signed", "club", "left", "last_games", "ages", "number"}
    for k, v in value.items():
        if k not in keys:
            errs.append(f"{k}: not in players.json")
            continue
        if not isinstance(v, dict) or "born" not in v or set(v) - allowed:
            errs.append(f"{k}: needs born and only {sorted(allowed)}")
            continue
        if not all(isinstance(v.get(f), int) for f in ("born", "delay", "signed", "last_games", "number") if f in v):
            errs.append(f"{k}: born, delay, signed, last_games and number are whole numbers")
        if "number" in v and not 0 <= v["number"] <= 99:
            errs.append(f"{k}: number is a jersey number, 0-99")
        ages = v.get("ages", {})
        if not isinstance(ages, dict) or not all(str(y).isdigit() and isinstance(a, int) for y, a in ages.items()):
            errs.append(f"{k}: ages maps a season number to a whole age")
        if v.get("club") is not None and v["club"] not in clubs:
            errs.append(f"{k}: club {v['club']} is not one of the 32")
        if v.get("left") not in (None, "retired", "cut"):
            errs.append(f"{k}: left must be retired or cut")
    return errs


def extras_errors(target: str) -> list[str]:
    """extras.set edits one entry of an existing screenshot_extras.json section; it never adds a section."""
    section, _, key = target.partition("/")
    path = FILES["extras"]
    sections = json.loads(path.read_text()) if path.exists() else {}
    if not key.strip():
        return ['target must be "<section>/<key>"']
    if not isinstance(sections.get(section), dict):
        return [f"{section!r} is not a section of screenshot_extras.json ({', '.join(k for k, v in sections.items() if isinstance(v, dict))})"]
    return []


def speech_errors(value) -> list[str]:
    """The CLAUDE.md speech rules that can be checked mechanically."""
    if not isinstance(value, dict):
        return ["value must be {reason, trigger, text}"]
    errs = [f"speech needs a {k}" for k in ("reason", "trigger", "text") if not value.get(k)]
    text = value.get("text") or ""
    words = len(text.split())
    if text and not 120 <= words <= 190:
        errs.append(f"speech is {words} words (120-190)")
    if "\u2014" in text:
        errs.append("speech has an em dash")
    if text and not text.rstrip().endswith("welcome to the Hall of Fame."):
        errs.append('speech must close "..., welcome to the Hall of Fame."')
    return errs


# ---------------------------------------------------------------------------
# Apply
# ---------------------------------------------------------------------------
def get_path(obj, parts, create=False):
    for p in parts:
        if p not in obj:
            if not create:
                return None
            obj[p] = {}
        obj = obj[p]
    return obj


def sort_facts(facts):
    players = facts.get("players", {})
    facts["players"] = {n: {k: players[n][k] for k in [*FACT_ORDER, *sorted(set(players[n]) - set(FACT_ORDER))] if k in players[n]}
                        for n in sorted(players)}
    for key in ("active_rosters",):
        if key in facts:
            facts[key] = {t: sorted(v) for t, v in sorted(facts[key].items())}


def rename_in(obj, old: str, new: str):
    """A copy of obj with every dict key or string value equal to old replaced by new (exact matches only)."""
    if isinstance(obj, dict):
        return {(new if k == old else k): rename_in(v, old, new) for k, v in obj.items()}
    if isinstance(obj, list):
        return [rename_in(v, old, new) for v in obj]
    return new if obj == old else obj


def schedule_errors(value) -> list[str]:
    """A season's weekly scores: only the 32 clubs, one game per team per week, integer scores, and (when the
    standings are given) every team's W-L-T from the scores equals its standings row."""
    teams = json.loads((SRC / "teams.json").read_text())
    abbrs = {t["abbr"] for t in teams.values()}
    errs, tally = [], {}
    for wk in (value or {}).get("weeks", []):
        seen = set()
        for g in wk.get("games", []):
            a, h, sa, sh = g.get("away"), g.get("home"), g.get("away_score"), g.get("home_score")
            if a not in abbrs or h not in abbrs:
                errs.append(f"week {wk.get('week')}: unknown club in {a} at {h}")
                continue
            if not isinstance(sa, int) or not isinstance(sh, int):
                errs.append(f"week {wk.get('week')}: {a} at {h} needs integer scores")
                continue
            if {a, h} & seen:
                errs.append(f"week {wk.get('week')}: {a} or {h} plays twice")
            seen |= {a, h}
            for me, us, them in ((a, sa, sh), (h, sh, sa)):
                r = tally.setdefault(me, [0, 0, 0])
                r[0 if us > them else 1 if us < them else 2] += 1
    by_name = {name: t["abbr"] for name, t in teams.items()}
    for division, rows in (value or {}).get("standings", {}).items():
        for row in rows:
            abbr = by_name.get(row.get("team"))
            if abbr is None:
                errs.append(f"standings {division}: unknown club {row.get('team')!r}")
            elif tally and tally.get(abbr, [0, 0, 0]) != [row.get("w"), row.get("l"), row.get("t")]:
                errs.append(f"standings {division}: {row['team']} {row.get('w')}-{row.get('l')}-{row.get('t')} but the weekly "
                            f"scores give {'-'.join(map(str, tally.get(abbr, [0, 0, 0])))}")
    return errs


def apply(bundle: Path, manifest: dict) -> list[str]:
    data = {k: json.loads(p.read_text()) if p.exists() else None for k, p in FILES.items()}
    if data["journal"] is None:
        data["journal"] = {"notes": []}
    if data["stories"] is None:
        data["stories"] = {"_about": STORIES_ABOUT, "seasons": {}}
    if data["takes"] is None:
        data["takes"] = {"_about": TAKES_ABOUT, "seasons": {}}
    if data["tributes"] is None:
        data["tributes"] = {"_about": TRIBUTES_ABOUT, "players": {}}
    if data["schedules"] is None:
        data["schedules"] = {"_about": SCHEDULES_ABOUT, "seasons": {}}
    changes = []
    market_renames = []
    for m in manifest["mutations"]:
        op, target, value = m["op"], m["target"], m["value"]
        if op == "baseline":
            continue
        if op == "player.set":
            pos, _, name = target.partition(":")
            rows = data["players"]
            row = next((r for r in rows if r["n"] == name and r["pos"] == pos), None)
            if row is None:
                row = {"n": name, "pos": pos, "team": "UNK"}
                rows.append(row)
                changes.append(f"new player {target}")
            for k, v in value.items():
                if k.startswith("_"):
                    continue
                old = row.get(k)
                if k in CAREER_KEYS and isinstance(old, (int, float)) and isinstance(v, (int, float)) and v < old \
                        and not value.get("_allow_decrease"):
                    raise Bad(f"{target}: {k} would drop {old} -> {v} (a misread? set _allow_decrease to force)")
                if old != v:
                    row[k] = v
                    changes.append(f"{target}.{k}: {old!r} -> {v!r}")
        elif op == "player.rename":
            pos, _, old = target.partition(":")
            if not isinstance(value, str) or not value.strip() or value == old:
                raise Bad(f"{target}: player.rename needs the new name as a string")
            rows = data["players"]
            row = next((r for r in rows if r["n"] == old and r["pos"] == pos), None)
            if row is None:
                raise Bad(f"{target}: no such player to rename")
            if any(r["n"] == value for r in rows):
                raise Bad(f"{target}: {value!r} already exists")
            row["n"] = value
            for k in ("facts", "sprites", "speeches", "journal"):
                if data[k] is not None:
                    data[k] = rename_in(data[k], old, value)
            market_renames.append((json.dumps(f"{pos}:{old}"), json.dumps(f"{pos}:{value}")))
            sort_facts(data["facts"])
            changes.append(f"renamed {target} -> {value}")
        elif op in ("fact.set", "fact.add", "fact.remove", "card.design"):
            facts = data["facts"]
            parts = ["players", target, "card_design"] if op == "card.design" else target.split("/")
            parent = get_path(facts, parts[:-1], create=True)
            key = parts[-1]
            if op in ("fact.set", "card.design"):
                if parent.get(key) != value:
                    parent[key] = value
                    changes.append(f"owner_facts {'/'.join(parts)}")
            elif op == "fact.add":
                lst = parent.setdefault(key, [])
                for item in value if isinstance(value, list) else [value]:
                    if item not in lst:
                        lst.append(item)
                        changes.append(f"owner_facts {'/'.join(parts)} += {item!r}")
            else:
                if value is None and key in parent:
                    del parent[key]
                    changes.append(f"owner_facts {'/'.join(parts)} removed")
                elif isinstance(parent.get(key), list) and value in parent[key]:
                    parent[key].remove(value)
                    changes.append(f"owner_facts {'/'.join(parts)} -= {value!r}")
            sort_facts(facts)
        elif op == "superbowl.set":
            sbs = data["super_bowls"]
            row = next((s for s in sbs if s["year"] == target), None)
            if row is None:
                row = {"year": target}
                sbs.append(row)
                sbs.sort(key=lambda s: int(s["year"].lstrip("Y")))
            for k, v in value.items():
                if k == "note" and v is None:  # "note": null drops a stale note (e.g. "score not captured")
                    if row.pop("note", None) is not None:
                        changes.append(f"Super Bowl {target}.note removed")
                elif k not in row or row[k] != v:  # a new key set to null (your_team) still lands
                    row[k] = v
                    changes.append(f"Super Bowl {target}.{k} = {v!r}")
        elif op == "coach.season":
            seasons = data["coach"]["seasons"]
            row = next((s for s in seasons if s["year"] == int(target)), None)
            if row is None:
                row = {"year": int(target)}
                seasons.append(row)
                seasons.sort(key=lambda s: s["year"])
            for k, v in value.items():
                if k not in row or row[k] != v:
                    row[k] = v
                    changes.append(f"coach Y{target}.{k} = {v!r}")
        elif op == "coach.set":
            if data["coach"].get(target) != value:
                data["coach"][target] = value
                changes.append(f"coach.{target}")
        elif op == "schedule.set":
            seasons = data["schedules"]["seasons"]
            if seasons.get(target) != value:
                seasons[target] = value
                seasons_sorted = dict(sorted(seasons.items(), key=lambda kv: int(kv[0].lstrip("Y"))))
                data["schedules"]["seasons"] = seasons_sorted
                changes.append(f"schedule {target}: {len(value.get('weeks', []))} weeks")
        elif op == "save.careers":
            rec = {"_about": SAVE_CAREERS_ABOUT, "id": target, "upload": manifest["id"], "players": dict(sorted(value.items()))}
            if data["save_careers"] != rec:
                data["save_careers"] = rec
                changes.append(f"save careers {target}: {len(value)} players")
        elif op == "save.state":
            rec = {"_about": SAVE_STATE_ABOUT, "id": target, "upload": manifest["id"], **value}
            if data["save_state"] != rec:
                data["save_state"] = rec
                changes.append(f"save state {target}: {len(value.get('players', {}))} players, "
                               f"{len(value.get('newPlayers', {}))} not yet in Retro Vault")
        elif op == "record.set":
            recs = data["records"]["records"]
            row = next((r for r in recs if r["record"] == target), None)
            if row is None:
                row = {"record": target}
                recs.append(row)
            for k, v in value.items():
                if k not in row or row[k] != v:
                    row[k] = v
                    changes.append(f"record {target}.{k} = {v!r}")
        elif op == "sprite.set":
            looks = data["sprites"].setdefault("players", {})
            if looks.get(target) != value:
                looks[target] = value
                changes.append(f"sprite {target}")
        elif op == "sprite.image":
            src = bundle / value["file"]
            if not src.exists():
                raise Bad(f"sprite.image {target}: {src} not found")
            SPRITE_IMAGES.mkdir(parents=True, exist_ok=True)
            dest = SPRITE_IMAGES / value["as"]
            if not dest.exists() or sha256(dest) != sha256(src):
                shutil.copyfile(src, dest)
                changes.append(f"sprite image {dest.relative_to(ROOT)}")
            look = data["sprites"].setdefault("players", {}).setdefault(target, {})
            if look.get("image") != value["as"]:
                look["image"] = value["as"]
                changes.append(f"sprite {target}.image")
        elif op == "speech.set":
            speeches = data["speeches"].setdefault("speeches", {})
            rec = {"reason": value["reason"], "trigger": value["trigger"], "text": value["text"]}
            if speeches.get(target) != rec:
                speeches[target] = rec
                data["speeches"]["speeches"] = dict(sorted(speeches.items()))
                changes.append(f"speech {target}")
        elif op == "speech.remove":
            if data["speeches"].get("speeches", {}).pop(target, None) is not None:
                changes.append(f"speech {target} removed")
        elif op == "story.remove":
            if data["stories"].get("seasons", {}).pop(target, None) is not None:
                changes.append(f"story {target} removed")
        elif op == "story.set":
            seasons = data["stories"].setdefault("seasons", {})
            rec = {"reason": value["reason"], "trigger": value["trigger"], "upload": manifest["id"],
                   "tagline": value["tagline"], "articles": value["articles"]}
            if value.get("didYouKnow"):
                rec["didYouKnow"] = value["didYouKnow"]
            if seasons.get(target) != rec:
                seasons[target] = rec
                data["stories"]["seasons"] = dict(sorted(seasons.items(), key=lambda kv: int(kv[0].lstrip("Y"))))
                changes.append(f"story {target} ({len(value['articles'])} articles)")
        elif op == "takes.set":
            seasons = data["takes"].setdefault("seasons", {})
            rec = {"reason": value["reason"], "trigger": value["trigger"], "upload": manifest["id"]}
            if value.get("intro"):
                rec["intro"] = value["intro"]
            rec["takes"] = value["takes"]
            if seasons.get(target) != rec:
                seasons[target] = rec
                data["takes"]["seasons"] = dict(sorted(seasons.items(), key=lambda kv: int(kv[0].lstrip("Y"))))
                changes.append(f"hot takes {target} ({len(value['takes'])} takes)")
        elif op == "tribute.set":
            players = data["tributes"].setdefault("players", {})
            rec = {"reason": value["reason"], "trigger": value["trigger"], "upload": manifest["id"]}
            if value.get("nickname"):
                rec["nickname"] = value["nickname"]
            rec["deck"] = value["deck"]
            rec["chapters"] = value["chapters"]
            if players.get(target) != rec:
                players[target] = rec
                data["tributes"]["players"] = dict(sorted(players.items()))
                changes.append(f"tribute {target} ({len(value['chapters'])} chapters)")
        elif op == "tribute.remove":
            if data["tributes"].get("players", {}).pop(target, None) is not None:
                changes.append(f"tribute {target} removed")
        elif op == "extras.set":
            section, _, key = target.partition("/")
            entries = data["extras"][section]
            if value is None:
                if key in entries:
                    del entries[key]
                    changes.append(f"screenshot_extras {section}/{key} removed")
            elif entries.get(key) != value:
                entries[key] = value
                changes.append(f"screenshot_extras {section}/{key}")
        elif op == "journal.add":
            notes = data["journal"].setdefault("notes", [])
            if not any(n["id"] == target for n in notes):
                notes.append({"id": target, "upload": manifest["id"], **value})
                changes.append(f"journal note {target}")
    for k, p in FILES.items():
        if data[k] is None:
            continue
        # only files whose content changed are rewritten (unchanged files keep their exact bytes)
        if not p.exists() or json.loads(p.read_text()) != data[k]:
            p.write_text(dump(data[k]))
    if market_renames and MARKET.exists():
        text = MARKET.read_text()
        for old, new in market_renames:
            text = text.replace(old, new)
        MARKET.write_text(text)
    return changes


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    bundle = Path(args[0]).resolve()
    manifest = json.loads((bundle / "manifest.json").read_text())
    errs = validate(bundle, manifest)
    if errs:
        print("\n".join(f"ERROR {e}" for e in errs))
        sys.exit(1)
    log = json.loads(LOG.read_text()) if LOG.exists() else {"applied": []}
    if "--check" in sys.argv:
        print(f"{manifest['id']}: {len(manifest['mutations'])} mutations OK"
              + (" (already applied)" if any(e["id"] == manifest["id"] for e in log["applied"]) else ""))
        return
    if any(e["id"] == manifest["id"] for e in log["applied"]):
        print(f"{manifest['id']} is already applied (data/y80/mutations_log.json); nothing to do.")
        return
    try:
        changes = apply(bundle, manifest)
    except Bad as e:
        sys.exit(f"ERROR {e} (nothing written)")
    lanes = {}
    for m in manifest["mutations"]:
        lanes[m["lane"]] = lanes.get(m["lane"], 0) + 1
    log["applied"].append({
        "id": manifest["id"],
        "dir": str(bundle.relative_to(ROOT)),
        "applied_at": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "mutations": lanes,
        "changed": len(changes),
    })
    LOG.write_text(dump(log))
    print(f"applied {manifest['id']}: {len(changes)} changes")
    for c in changes[:200]:
        print("  " + c)
    if "--no-rebuild" not in sys.argv:
        subprocess.run(["npm", "run", "-s", "rebuild"], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
