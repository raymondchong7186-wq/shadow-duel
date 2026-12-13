"""Authoritative 2.5D ninja fighting combat engine (BO3, 60s/round, 4-bean energy, 0.9s substitution)."""

from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

CONFIG_PATH = Path(__file__).resolve().parent / "shared" / "characters.json"
GAME_DATA = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
MATCH_CFG = GAME_DATA["matchConfig"]
CHAR_MAP: Dict[str, dict] = {c["id"]: c for c in GAME_DATA["characters"]}

GRAVITY = 1550.0


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


@dataclass
class Projectile:
    uid: int
    owner_slot: int
    cast_id: int
    kind: str
    x: float
    z: float
    h: float
    vx: float
    vz: float
    radius_x: float
    z_tol: float
    damage: float
    kb_x: float
    launch_y: float
    hitstop: float
    ttl: float
    can_hit_ground: bool = False
    root_sec: float = 0.0
    multi_interval: float = 0.0
    pierce: bool = True
    is_skill: bool = True
    hit_cooldowns: Dict[int, float] = field(default_factory=dict)
    explode_on_end: bool = False
    facing: int = 1


@dataclass
class Fighter:
    slot: int
    char_id: str = "naruto_style"
    is_bot: bool = False
    locked: bool = False

    x: float = 360.0
    z: float = 530.0
    h: float = 0.0
    vx: float = 0.0
    vh: float = 0.0
    facing: int = 1

    hp: float = 1000.0
    max_hp: float = 1000.0
    energy: float = 0.0

    state: str = "idle"
    state_timer: float = 0.0
    state_duration: float = 0.0
    combo_step: int = 0
    atk_has_hit: bool = False
    queued_atk: bool = False

    skill1_cd: float = 0.0
    skill2_cd: float = 0.0
    sub_cd: float = 0.0

    invincible_timer: float = 0.0
    super_armor_timer: float = 0.0
    speed_boost_timer: float = 0.0
    shield_timer: float = 0.0
    root_timer: float = 0.0
    hitstun_timer: float = 0.0

    combo_received_dmg: float = 0.0
    combo_received_time: float = 0.0
    gravity_boosted: bool = False

    skill_cast_id: int = 0
    skill_hit_cast_ids: Set[int] = field(default_factory=set)
    awarded_cast_ids: Set[int] = field(default_factory=set)
    skill_phase_flags: Set[str] = field(default_factory=set)
    kunai_mark: Optional[dict] = None

    jx: float = 0.0
    jz: float = 0.0
    pending_presses: Set[str] = field(default_factory=set)

    total_damage: float = 0.0
    max_combo_dealt: int = 0
    current_combo_dealt: int = 0
    bot_ai_timer: float = 0.0

    @property
    def cfg(self) -> dict:
        return CHAR_MAP.get(self.char_id, GAME_DATA["characters"][0])

    def reset_for_match(self):
        self.char_id = self.cfg["id"]
        self.max_hp = float(self.cfg["maxHp"])
        self.energy = 0.0
        self.total_damage = 0.0
        self.max_combo_dealt = 0
        self.current_combo_dealt = 0
        self.reset_for_round(carry_energy=False)

    def reset_for_round(self, carry_energy: bool = True):
        self.max_hp = float(self.cfg["maxHp"])
        self.hp = self.max_hp
        if not carry_energy:
            self.energy = 0.0
        self.x = 360.0 if self.slot == 1 else 1080.0
        self.z = 530.0
        self.h = 0.0
        self.vx = 0.0
        self.vh = 0.0
        self.facing = 1 if self.slot == 1 else -1
        self.state = "idle"
        self.state_timer = 0.0
        self.state_duration = 0.0
        self.combo_step = 0
        self.atk_has_hit = False
        self.queued_atk = False
        self.skill1_cd = 0.0
        self.skill2_cd = 0.0
        self.sub_cd = 0.0
        self.invincible_timer = 0.0
        self.super_armor_timer = 0.0
        self.speed_boost_timer = 0.0
        self.shield_timer = 0.0
        self.root_timer = 0.0
        self.hitstun_timer = 0.0
        self.combo_received_dmg = 0.0
        self.combo_received_time = 0.0
        self.gravity_boosted = False
        self.skill_hit_cast_ids.clear()
        self.awarded_cast_ids.clear()
        self.skill_phase_flags.clear()
        self.kunai_mark = None
        self.jx = 0.0
        self.jz = 0.0
        self.pending_presses.clear()
        self.current_combo_dealt = 0


class CombatRoom:
    """Single room holding 2 fighters, BO3 match state, and 60Hz authoritative tick."""

    def __init__(self, room_code: str, bot_mode: bool = False):
        self.room_code = room_code
        self.bot_mode = bot_mode
        self.phase: str = "waiting"  # waiting -> char_select -> round_intro -> fighting -> round_over -> match_over
        self.round_num: int = 1
        self.p1_wins: int = 0
        self.p2_wins: int = 0
        self.phase_timer: float = 0.0
        self.round_timer: float = float(MATCH_CFG["roundSeconds"])
        self.hitstop_timer: float = 0.0
        self.winner_slot: int = 0
        self.last_round_reason: str = ""
        self.last_round_winner: int = 0

        self.fighters: Dict[int, Fighter] = {
            1: Fighter(slot=1, char_id="naruto_style"),
            2: Fighter(slot=2, char_id="sasuke_style", is_bot=bot_mode),
        }
        self.occupied_slots: Set[int] = set()
        if bot_mode:
            self.occupied_slots.add(2)
            self.fighters[2].locked = True

        self.projectiles: List[Projectile] = []
        self._proj_uid = 1
        self.events: List[dict] = []

    def add_player(self) -> Optional[int]:
        if 1 not in self.occupied_slots:
            self.occupied_slots.add(1)
            self._check_ready_for_select()
            return 1
        if 2 not in self.occupied_slots and not self.bot_mode:
            self.occupied_slots.add(2)
            self._check_ready_for_select()
            return 2
        return None

    def remove_player(self, slot: int):
        if slot in self.occupied_slots:
            self.occupied_slots.remove(slot)
        if not self.bot_mode:
            self.phase = "waiting"
            self.fighters[1].locked = False
            self.fighters[2].locked = False

    def _check_ready_for_select(self):
        if 1 in self.occupied_slots and 2 in self.occupied_slots:
            self.phase = "char_select"
            self.phase_timer = 30.0
            self.p1_wins = 0
            self.p2_wins = 0
            self.round_num = 1
            self.winner_slot = 0
            self.fighters[1].locked = False
            self.fighters[2].locked = self.bot_mode
            if self.bot_mode:
                self.fighters[2].char_id = random.choice([c["id"] for c in GAME_DATA["characters"]])

    def select_char(self, slot: int, char_id: str, lock: bool = False):
        if self.phase != "char_select" or slot not in self.fighters:
            return
        if char_id in CHAR_MAP:
            self.fighters[slot].char_id = char_id
        if lock:
            self.fighters[slot].locked = True
        if self.fighters[1].locked and self.fighters[2].locked:
            self._start_match()

    def request_rematch(self, slot: int):
        if self.phase != "match_over":
            return
        self._check_ready_for_select()

    def _start_match(self):
        self.p1_wins = 0
        self.p2_wins = 0
        self.round_num = 1
        self.winner_slot = 0
        self.fighters[1].reset_for_match()
        self.fighters[2].reset_for_match()
        self._begin_round()

    def _begin_round(self):
        carry = bool(MATCH_CFG.get("carryEnergyBetweenRounds", True))
        self.fighters[1].reset_for_round(carry_energy=(self.round_num > 1 and carry))
        self.fighters[2].reset_for_round(carry_energy=(self.round_num > 1 and carry))
        self.projectiles.clear()
        self.hitstop_timer = 0.0
        self.round_timer = float(MATCH_CFG["roundSeconds"])
        self.phase = "round_intro"
        self.phase_timer = 1.6
        self.events.append({"type": "round_start", "round": self.round_num})

    def set_input(self, slot: int, jx: float, jz: float, presses: List[str]):
        if slot not in self.fighters:
            return
        f = self.fighters[slot]
        mag = math.hypot(jx, jz)
        if mag > 1.0:
            jx /= mag
            jz /= mag
        f.jx = jx
        f.jz = jz
        for btn in presses:
            if btn in ("atk", "s1", "s2", "s3", "sub"):
                f.pending_presses.add(btn)

    def step(self, dt: float) -> List[dict]:
        self.events = []

        if self.phase == "char_select":
            self.phase_timer -= dt
            if self.phase_timer <= 0:
                self.fighters[1].locked = True
                self.fighters[2].locked = True
                self._start_match()
            return self.events

        if self.phase == "round_intro":
            self.phase_timer -= dt
            if self.phase_timer <= 0:
                self.phase = "fighting"
            return self.events

        if self.phase == "round_over":
            self.phase_timer -= dt
            if self.phase_timer <= 0:
                needed = int(MATCH_CFG["roundsToWin"])
                if self.p1_wins >= needed or self.p2_wins >= needed:
                    self.phase = "match_over"
                    self.winner_slot = 1 if self.p1_wins >= needed else 2
                    self.events.append({"type": "match_end", "winner": self.winner_slot})
                else:
                    self.round_num += 1
                    self._begin_round()
            return self.events

        if self.phase != "fighting":
            return self.events

        # Bot AI decision
        if self.bot_mode:
            self._step_bot_ai(dt)

        # Hitstop pauses character animation/physics briefly for crunchy Naruto feel
        if self.hitstop_timer > 0:
            self.hitstop_timer = max(0.0, self.hitstop_timer - dt)
            return self.events

        # Round countdown
        self.round_timer = max(0.0, self.round_timer - dt)
        if self.round_timer <= 0:
            self._finish_round_by_timeout()
            return self.events

        # Update fighters
        for slot in (1, 2):
            self._update_fighter(self.fighters[slot], self.fighters[3 - slot], dt)

        # Update projectiles & check hits
        self._update_projectiles(dt)

        # Check KO
        p1_dead = self.fighters[1].hp <= 0
        p2_dead = self.fighters[2].hp <= 0
        if p1_dead or p2_dead:
            if p1_dead and p2_dead:
                self._award_round(0, "draw")
            elif p2_dead:
                self._award_round(1, "ko")
            else:
                self._award_round(2, "ko")

        return self.events

    def _finish_round_by_timeout(self):
        p1 = self.fighters[1]
        p2 = self.fighters[2]
        r1 = p1.hp / p1.max_hp
        r2 = p2.hp / p2.max_hp
        if abs(r1 - r2) < 1e-6:
            self._award_round(0, "draw")
        elif r1 > r2:
            self._award_round(1, "timeover")
        else:
            self._award_round(2, "timeover")

    def _award_round(self, winner: int, reason: str):
        if winner == 1:
            self.p1_wins += 1
        elif winner == 2:
            self.p2_wins += 1
        elif reason == "draw":
            # In a rare exact draw, keep playing unless neither can tie-break; award nothing & replay round if needed
            pass
        self.last_round_winner = winner
        self.last_round_reason = reason
        self.phase = "round_over"
        self.phase_timer = 2.4
        self.events.append({"type": "ko", "winner": winner, "reason": reason})

    def _update_fighter(self, f: Fighter, opp: Fighter, dt: float):
        # Cooldowns & buffs
        f.skill1_cd = max(0.0, f.skill1_cd - dt)
        f.skill2_cd = max(0.0, f.skill2_cd - dt)
        f.sub_cd = max(0.0, f.sub_cd - dt)
        f.invincible_timer = max(0.0, f.invincible_timer - dt)
        f.super_armor_timer = max(0.0, f.super_armor_timer - dt)
        f.speed_boost_timer = max(0.0, f.speed_boost_timer - dt)
        f.shield_timer = max(0.0, f.shield_timer - dt)
        f.root_timer = max(0.0, f.root_timer - dt)

        # Flying Raijin kunai mark expiry
        if f.kunai_mark is not None:
            f.kunai_mark["timer"] -= dt
            if f.kunai_mark.get("attached"):
                f.kunai_mark["x"] = opp.x
                f.kunai_mark["z"] = opp.z
            if f.kunai_mark["timer"] <= 0:
                f.kunai_mark = None
                f.skill1_cd = float(f.cfg["skill1"]["cooldown"])

        presses = set(f.pending_presses)
        f.pending_presses.clear()

        # STRICT HITSTUN / KNOCKDOWN LOCKOUT RULE:
        # Cannot move, attack, or use skills while in hitstun/knockdown/getup.
        # ONLY Substitution ("sub") can trigger during hitstun when sub_cd == 0!
        if f.state == "hitstun":
            f.combo_received_time += dt
            if f.combo_received_time >= float(MATCH_CFG["comboProtectMaxSeconds"]):
                f.gravity_boosted = True

            if "sub" in presses and f.sub_cd <= 0:
                self._perform_substitute(f)
                return

            f.hitstun_timer = max(0.0, f.hitstun_timer - dt)
            self._apply_physics(f, dt)

            if f.h <= 0 and f.hitstun_timer <= 0:
                if f.gravity_boosted or f.combo_received_dmg >= f.max_hp * float(MATCH_CFG["comboProtectDamageRatio"]):
                    self._enter_knockdown(f)
                else:
                    f.state = "idle"
                    f.combo_received_dmg = 0.0
                    f.combo_received_time = 0.0
                    opp.current_combo_dealt = 0
            elif f.h <= 0 and f.gravity_boosted:
                self._enter_knockdown(f)
            return

        if f.state == "knockdown":
            f.state_timer += dt
            self._apply_physics(f, dt)
            if f.state_timer >= f.state_duration:
                f.state = "getup"
                f.state_timer = 0.0
                f.state_duration = 0.35
                f.invincible_timer = max(f.invincible_timer, 0.55)
            return

        if f.state == "getup":
            f.state_timer += dt
            if f.state_timer >= f.state_duration:
                f.state = "idle"
                f.combo_received_dmg = 0.0
                f.combo_received_time = 0.0
                f.gravity_boosted = False
                opp.current_combo_dealt = 0
            return

        # Rooted by Gaara sand grab: still blocks movement/attacks until freed or subbed
        if f.root_timer > 0:
            if "sub" in presses and f.sub_cd <= 0:
                self._perform_substitute(f)
            return

        # Active normal attack
        if f.state == "attack":
            speed_mul = 1.25 if f.speed_boost_timer > 0 else 1.0
            f.state_timer += dt * speed_mul
            atk_list = f.cfg["attacks"]
            atk_cfg = atk_list[f.combo_step]

            # Active hitbox window
            if not f.atk_has_hit and atk_cfg["hitStart"] <= f.state_timer <= atk_cfg["hitEnd"]:
                if atk_cfg.get("teleportBehind") and "tele" not in f.skill_phase_flags:
                    f.skill_phase_flags.add("tele")
                    f.x = clamp(opp.x + opp.facing * -58, 50.0, float(MATCH_CFG["worldWidth"]) - 50.0)
                    f.z = opp.z
                    f.facing = 1 if opp.x >= f.x else -1
                if self._check_melee_hit(
                    attacker=f,
                    defender=opp,
                    range_x=float(atk_cfg["rangeX"]),
                    z_tol=float(atk_cfg["zTol"]),
                    damage=float(atk_cfg["damage"]),
                    kb_x=float(atk_cfg["kbX"]),
                    launch_y=float(atk_cfg["launchY"]),
                    hitstop=float(atk_cfg["hitstop"]),
                    is_skill=False,
                    cast_id=0,
                    can_hit_ground=bool(atk_cfg.get("canHitGround", False)),
                ):
                    f.atk_has_hit = True

            # Queue next attack or allow cancel into skills
            if "atk" in presses:
                f.queued_atk = True

            if f.state_timer >= float(atk_cfg["cancelFrom"]):
                if self._try_start_skills(f, opp, presses):
                    self._step_skill_behavior(f, opp, 0.0)
                    return
                if f.queued_atk and f.combo_step + 1 < len(atk_list):
                    self._start_attack(f, opp, f.combo_step + 1)
                    return

            self._apply_physics(f, dt)
            if f.state_timer >= float(atk_cfg["duration"]):
                f.state = "idle"
                f.vx = 0.0
            return

        # Active skills / ultimate
        if f.state in ("skill1", "skill2", "ultimate"):
            f.state_timer += dt
            self._step_skill_behavior(f, opp, dt)
            self._apply_physics(f, dt)
            if f.state_timer >= f.state_duration:
                f.state = "idle"
                f.vx = 0.0
            return

        # Idle / Move state: check attacks/skills first, then joystick 2.5D movement
        if self._try_start_skills(f, opp, presses):
            self._step_skill_behavior(f, opp, 0.0)
            return
        if "atk" in presses:
            self._start_attack(f, opp, 0)
            return

        # 2.5D Movement (Left/Right = X, Up/Down = Z depth lane)
        if abs(f.jx) > 0.01 or abs(f.jz) > 0.01:
            f.state = "move"
            boost = 1.25 if f.speed_boost_timer > 0 else 1.0
            sx = float(f.cfg["speedX"]) * boost
            sz = float(f.cfg["speedZ"]) * boost
            f.x = clamp(f.x + f.jx * sx * dt, 45.0, float(MATCH_CFG["worldWidth"]) - 45.0)
            f.z = clamp(f.z + f.jz * sz * dt, float(MATCH_CFG["zMin"]), float(MATCH_CFG["zMax"]))
            if abs(f.jx) > 0.12:
                f.facing = 1 if f.jx > 0 else -1
        else:
            f.state = "idle"
            f.vx = 0.0

        self._apply_physics(f, dt)

    def _perform_substitute(self, f: Fighter):
        self.events.append({"type": "substitute", "x": f.x, "z": f.z, "slot": f.slot})
        f.h = 0.0
        f.vh = 0.0
        f.vx = 0.0
        f.hitstun_timer = 0.0
        f.root_timer = 0.0
        f.state = "idle"
        f.state_timer = 0.0
        f.invincible_timer = float(MATCH_CFG["substitutionInvincibleSeconds"])
        f.sub_cd = float(MATCH_CFG["substitutionCooldown"])
        f.combo_received_dmg = 0.0
        f.combo_received_time = 0.0
        f.gravity_boosted = False

    def _enter_knockdown(self, f: Fighter):
        f.state = "knockdown"
        f.state_timer = 0.0
        f.state_duration = 0.65
        f.h = 0.0
        f.vh = 0.0
        f.vx = 0.0
        f.invincible_timer = max(f.invincible_timer, 0.70)

    def _apply_physics(self, f: Fighter, dt: float):
        f.x = clamp(f.x + f.vx * dt, 45.0, float(MATCH_CFG["worldWidth"]) - 45.0)
        # Friction on ground
        if f.h <= 0:
            f.vx *= max(0.0, 1.0 - 9.5 * dt)
        if f.h > 0 or f.vh != 0:
            g = GRAVITY * (1.85 if f.gravity_boosted else 1.0)
            f.vh -= g * dt
            f.h += f.vh * dt
            if f.h <= 0:
                f.h = 0.0
                f.vh = 0.0
                f.vx *= 0.45

    def _start_attack(self, f: Fighter, opp: Fighter, step_idx: int):
        atk_cfg = f.cfg["attacks"][step_idx]
        f.state = "attack"
        f.combo_step = step_idx
        f.state_timer = 0.0
        f.state_duration = float(atk_cfg["duration"])
        f.atk_has_hit = False
        f.queued_atk = False
        f.skill_phase_flags.clear()
        if abs(f.jx) > 0.15:
            f.facing = 1 if f.jx > 0 else -1
        else:
            f.facing = 1 if opp.x >= f.x else -1
        f.vx = f.facing * float(atk_cfg["dashX"]) * 4.5
        self.events.append({"type": "cast_sfx", "slot": f.slot, "kind": "atk"})

    def _try_start_skills(self, f: Fighter, opp: Fighter, presses: Set[str]) -> bool:
        # Skill 3: Ultimate (Requires 4 beans = 100 energy)
        if "s3" in presses and f.energy >= float(MATCH_CFG["maxEnergy"]):
            f.energy = 0.0
            f.skill_cast_id += 1
            f.state = "ultimate"
            f.state_timer = 0.0
            f.state_duration = float(f.cfg["skill3"]["duration"])
            f.skill_phase_flags.clear()
            f.facing = 1 if opp.x >= f.x else -1
            f.vx = 0.0
            f.invincible_timer = max(f.invincible_timer, 0.75)
            self.events.append({"type": "cast_sfx", "slot": f.slot, "kind": "ultimate", "char": f.char_id})
            return True

        # Skill 1
        if "s1" in presses:
            # Minato Stage 2 Flying Raijin Teleport!
            if f.char_id == "minato_style" and f.kunai_mark is not None:
                mark = f.kunai_mark
                f.kunai_mark = None
                f.skill1_cd = float(f.cfg["skill1"]["cooldown"])
                f.skill_cast_id += 1
                f.state = "skill1"
                f.state_timer = 0.0
                f.state_duration = 0.34
                f.skill_phase_flags = {"stage2"}
                self.events.append({"type": "vfx", "kind": "raijin_slash", "x": f.x, "z": f.z, "h": 10, "ttl": 0.3})
                f.x = clamp(mark["x"] - f.facing * 24, 50.0, float(MATCH_CFG["worldWidth"]) - 50.0)
                f.z = clamp(mark["z"], float(MATCH_CFG["zMin"]), float(MATCH_CFG["zMax"]))
                f.facing = 1 if opp.x >= f.x else -1
                f.vx = 0.0
                self.events.append({"type": "cast_sfx", "slot": f.slot, "kind": "teleport"})
                return True

            if f.skill1_cd <= 0:
                f.skill1_cd = float(f.cfg["skill1"]["cooldown"])
                # Minato Stage 1 waits to start CD after Stage 2 or expiry
                if f.char_id == "minato_style":
                    f.skill1_cd = 0.35
                f.skill_cast_id += 1
                f.state = "skill1"
                f.state_timer = 0.0
                f.state_duration = float(f.cfg["skill1"]["duration"])
                f.skill_phase_flags.clear()
                f.facing = 1 if (abs(f.jx) > 0.15 and f.jx > 0) or (abs(f.jx) <= 0.15 and opp.x >= f.x) else -1
                if abs(f.jx) > 0.15:
                    f.facing = 1 if f.jx > 0 else -1
                f.vx = 0.0
                self.events.append({"type": "cast_sfx", "slot": f.slot, "kind": "skill1", "char": f.char_id})
                return True

        # Skill 2
        if "s2" in presses and f.skill2_cd <= 0:
            f.skill2_cd = float(f.cfg["skill2"]["cooldown"])
            f.skill_cast_id += 1
            f.state = "skill2"
            f.state_timer = 0.0
            f.state_duration = float(f.cfg["skill2"]["duration"])
            f.skill_phase_flags.clear()
            if abs(f.jx) > 0.15:
                f.facing = 1 if f.jx > 0 else -1
            else:
                f.facing = 1 if opp.x >= f.x else -1
            f.vx = 0.0
            self.events.append({"type": "cast_sfx", "slot": f.slot, "kind": "skill2", "char": f.char_id})
            return True

        return False

    def _spawn_proj(self, **kwargs):
        p = Projectile(uid=self._proj_uid, **kwargs)
        self._proj_uid += 1
        self.projectiles.append(p)

    def _step_skill_behavior(self, f: Fighter, opp: Fighter, dt: float):
        cid = f.char_id
        t = f.state_timer
        flags = f.skill_phase_flags

        # ---------------- NARUTO STYLE ----------------
        if cid == "naruto_style":
            if f.state == "skill1":  # Rasengan dash
                if t >= 0.14:
                    f.vx = f.facing * 560.0
                    if "vfx" not in flags:
                        flags.add("vfx")
                        self.events.append({"type": "vfx", "kind": "rasengan", "x": f.x + f.facing * 32, "z": f.z, "h": 24, "ttl": 0.45, "follow": f.slot})
                    if "hit1" not in flags and self._check_melee_hit(f, opp, 110, 52, 70, 55, 160, 0.035, True, f.skill_cast_id):
                        flags.add("hit1")
                    if t >= 0.36 and "hit2" not in flags and self._check_melee_hit(f, opp, 115, 52, 75, 190, 320, 0.08, True, f.skill_cast_id):
                        flags.add("hit2")
            elif f.state == "skill2":  # Shadow clone rush + teleport slam
                if "clone" not in flags:
                    flags.add("clone")
                    self._spawn_proj(
                        owner_slot=f.slot, cast_id=f.skill_cast_id, kind="clone",
                        x=f.x + f.facing * 45, z=f.z, h=10, vx=f.facing * 620.0, vz=0.0,
                        radius_x=52, z_tol=68, damage=75, kb_x=40, launch_y=360, hitstop=0.05, ttl=0.45, facing=f.facing,
                    )
                if t >= 0.42 and "slam" not in flags:
                    flags.add("slam")
                    f.x = clamp(opp.x - f.facing * 35, 50.0, float(MATCH_CFG["worldWidth"]) - 50.0)
                    f.z = opp.z
                    self.events.append({"type": "vfx", "kind": "smoke", "x": f.x, "z": f.z, "h": 15, "ttl": 0.35})
                    self._check_melee_hit(f, opp, 115, 68, 90, 175, 290, 0.085, True, f.skill_cast_id, can_hit_ground=True)
            elif f.state == "ultimate":  # Giant Rasengan Blast
                if "dark" not in flags:
                    flags.add("dark")
                    self.events.append({"type": "ult_flash", "slot": f.slot, "name": f.cfg["skill3"]["name"]})
                if t >= 0.42 and "boom" not in flags:
                    flags.add("boom")
                    self._spawn_proj(
                        owner_slot=f.slot, cast_id=f.skill_cast_id, kind="big_rasengan",
                        x=f.x + f.facing * 75, z=f.z, h=20, vx=f.facing * 520.0, vz=0.0,
                        radius_x=135, z_tol=260, damage=120, kb_x=240, launch_y=400, hitstop=0.14,
                        ttl=0.80, multi_interval=0.22, can_hit_ground=True, is_skill=False, facing=f.facing,
                    )

        # ---------------- SASUKE STYLE ----------------
        elif cid == "sasuke_style":
            if f.state == "skill1":  # Chidori fast thrust
                if t >= 0.09:
                    f.vx = f.facing * 760.0
                    if "vfx" not in flags:
                        flags.add("vfx")
                        self.events.append({"type": "vfx", "kind": "chidori", "x": f.x + f.facing * 40, "z": f.z, "h": 24, "ttl": 0.40, "follow": f.slot})
                    if "hit" not in flags and self._check_melee_hit(f, opp, 120, 48, 155, 210, 260, 0.085, True, f.skill_cast_id):
                        flags.add("hit")
            elif f.state == "skill2":  # Fireball
                if t >= 0.14 and "fire" not in flags:
                    flags.add("fire")
                    self._spawn_proj(
                        owner_slot=f.slot, cast_id=f.skill_cast_id, kind="fireball",
                        x=f.x + f.facing * 50, z=f.z, h=18, vx=f.facing * 430.0, vz=0.0,
                        radius_x=64, z_tol=75, damage=140, kb_x=190, launch_y=290, hitstop=0.075, ttl=1.35, facing=f.facing,
                    )
            elif f.state == "ultimate":  # Kirin Lightning
                if "dark" not in flags:
                    flags.add("dark")
                    self.events.append({"type": "ult_flash", "slot": f.slot, "name": f.cfg["skill3"]["name"]})
                if t >= 0.45 and "bolt1" not in flags:
                    flags.add("bolt1")
                    tx = clamp(f.x + f.facing * 260, 100.0, float(MATCH_CFG["worldWidth"]) - 100.0)
                    self.events.append({"type": "vfx", "kind": "kirin", "x": tx, "z": opp.z, "h": 0, "ttl": 0.8})
                    self._check_area_hit(f, opp, tx, opp.z, 260, 260, 140, 60, 320, 0.08, False, f.skill_cast_id, True)
                if t >= 0.85 and "bolt2" not in flags:
                    flags.add("bolt2")
                    self._check_area_hit(f, opp, opp.x, opp.z, 280, 260, 240, 230, 420, 0.15, False, f.skill_cast_id, True)

        # ---------------- MINATO STYLE ----------------
        elif cid == "minato_style":
            if f.state == "skill1":
                if "stage2" in flags:
                    if "slash" not in flags:
                        flags.add("slash")
                        self.events.append({"type": "vfx", "kind": "raijin_slash", "x": f.x, "z": f.z, "h": 20, "ttl": 0.35})
                        self._check_melee_hit(f, opp, 130, 62, 145, 160, 310, 0.085, True, f.skill_cast_id, can_hit_ground=True)
                elif t >= 0.10 and "kunai" not in flags:
                    flags.add("kunai")
                    self._spawn_proj(
                        owner_slot=f.slot, cast_id=f.skill_cast_id, kind="raijin_kunai",
                        x=f.x + f.facing * 45, z=f.z, h=20, vx=f.facing * 720.0, vz=0.0,
                        radius_x=38, z_tol=46, damage=65, kb_x=70, launch_y=150, hitstop=0.045,
                        ttl=0.55, pierce=False, facing=f.facing,
                    )
            elif f.state == "skill2":  # Blink flash dash
                if t < 0.18:
                    f.invincible_timer = max(f.invincible_timer, 0.22)
                elif "blink" not in flags:
                    flags.add("blink")
                    f.x = clamp(f.x + f.facing * 230, 50.0, float(MATCH_CFG["worldWidth"]) - 50.0)
                    self.events.append({"type": "vfx", "kind": "raijin_slash", "x": f.x, "z": f.z, "h": 20, "ttl": 0.35})
                    self._check_melee_hit(f, opp, 125, 55, 155, 185, 320, 0.085, True, f.skill_cast_id)
            elif f.state == "ultimate":  # Golden Flash Barrage
                if "dark" not in flags:
                    flags.add("dark")
                    self.events.append({"type": "ult_flash", "slot": f.slot, "name": f.cfg["skill3"]["name"]})
                for idx, stamp in enumerate((0.40, 0.58, 0.76, 1.02)):
                    key = f"s{idx}"
                    if t >= stamp and key not in flags:
                        flags.add(key)
                        side = -1 if idx % 2 == 0 else 1
                        f.x = clamp(opp.x + side * 42, 50.0, float(MATCH_CFG["worldWidth"]) - 50.0)
                        f.z = opp.z
                        f.facing = -side
                        self.events.append({"type": "vfx", "kind": "raijin_slash", "x": opp.x, "z": opp.z, "h": opp.h + 20, "ttl": 0.3})
                        dmg = 140 if idx == 3 else 76
                        ly = 380 if idx == 3 else 180
                        hs = 0.14 if idx == 3 else 0.04
                        self._check_area_hit(f, opp, opp.x, opp.z, 175, 260, dmg, 120 if idx == 3 else 20, ly, hs, False, f.skill_cast_id, True)

        # ---------------- GUY STYLE ----------------
        elif cid == "guy_style":
            if f.state == "skill1":  # Spinning Hurricane Kick (can steer Z & hits grounded!)
                f.vx = f.facing * 390.0
                f.z = clamp(f.z + f.jz * float(f.cfg["speedZ"]) * 0.9 * dt, float(MATCH_CFG["zMin"]), float(MATCH_CFG["zMax"]))
                for idx, stamp in enumerate((0.08, 0.28, 0.48)):
                    key = f"spin{idx}"
                    if t >= stamp and key not in flags:
                        flags.add(key)
                        self.events.append({"type": "vfx", "kind": "wind_spin", "x": f.x, "z": f.z, "h": 15, "ttl": 0.25})
                        dmg = 60 if idx == 2 else 45
                        ly = 300 if idx == 2 else 110
                        self._check_melee_hit(f, opp, 112, 62, dmg, 120 if idx == 2 else 45, ly, 0.05, True, f.skill_cast_id, can_hit_ground=True)
            elif f.state == "skill2":  # Eight Gates Steam (Super Armor + Speed Boost)
                if "gate" not in flags:
                    flags.add("gate")
                    f.super_armor_timer = 2.5
                    f.speed_boost_timer = 2.5
                    self.events.append({"type": "vfx", "kind": "gate_burst", "x": f.x, "z": f.z, "h": 15, "ttl": 0.55})
                    self._check_area_hit(f, opp, f.x, f.z, 150, 95, 110, 210, 270, 0.075, True, f.skill_cast_id, can_hit_ground=True)
            elif f.state == "ultimate":  # Hirudora Tiger Cannon
                if "dark" not in flags:
                    flags.add("dark")
                    self.events.append({"type": "ult_flash", "slot": f.slot, "name": f.cfg["skill3"]["name"]})
                if t >= 0.42 and "tiger" not in flags:
                    flags.add("tiger")
                    self._spawn_proj(
                        owner_slot=f.slot, cast_id=f.skill_cast_id, kind="tiger_cannon",
                        x=f.x + f.facing * 60, z=f.z, h=22, vx=f.facing * 760.0, vz=0.0,
                        radius_x=110, z_tol=260, damage=400, kb_x=290, launch_y=420, hitstop=0.16,
                        ttl=1.20, can_hit_ground=True, is_skill=False, pierce=False, explode_on_end=True, facing=f.facing,
                    )

        # ---------------- GAARA STYLE ----------------
        elif cid == "gaara_style":
            if f.state == "skill1":  # Quicksand Root & Crush
                if t >= 0.14 and "trap" not in flags:
                    flags.add("trap")
                    tx = clamp(f.x + f.facing * 245, 70.0, float(MATCH_CFG["worldWidth"]) - 70.0)
                    self._spawn_proj(
                        owner_slot=f.slot, cast_id=f.skill_cast_id, kind="sand_trap",
                        x=tx, z=f.z, h=0, vx=0.0, vz=0.0,
                        radius_x=95, z_tol=75, damage=155, kb_x=130, launch_y=320, hitstop=0.085,
                        ttl=0.65, root_sec=0.80, can_hit_ground=True, facing=f.facing,
                    )
            elif f.state == "skill2":  # Sand Absolute Defense Shield + Wave
                if "shield" not in flags:
                    flags.add("shield")
                    f.shield_timer = 0.80
                    self.events.append({"type": "vfx", "kind": "sand_shield", "x": f.x, "z": f.z, "h": 15, "ttl": 0.75, "follow": f.slot})
                    self._check_area_hit(f, opp, f.x, f.z, 105, 70, 45, 160, 160, 0.04, True, f.skill_cast_id)
                if t >= 0.42 and "wave" not in flags:
                    flags.add("wave")
                    self._spawn_proj(
                        owner_slot=f.slot, cast_id=f.skill_cast_id, kind="sand_wave",
                        x=f.x + f.facing * 50, z=f.z, h=12, vx=f.facing * 500.0, vz=0.0,
                        radius_x=80, z_tol=85, damage=105, kb_x=220, launch_y=280, hitstop=0.075, ttl=0.85, facing=f.facing,
                    )
            elif f.state == "ultimate":  # Sand Burial Fullscreen
                if "dark" not in flags:
                    flags.add("dark")
                    self.events.append({"type": "ult_flash", "slot": f.slot, "name": f.cfg["skill3"]["name"]})
                if t >= 0.46 and "grab" not in flags:
                    flags.add("grab")
                    self.events.append({"type": "vfx", "kind": "sand_burial", "x": opp.x, "z": opp.z, "h": 40, "ttl": 0.85})
                    self._check_area_hit(f, opp, opp.x, opp.z, 260, 260, 120, 0, 320, 0.06, False, f.skill_cast_id, True)
                if t >= 0.96 and "crush" not in flags:
                    flags.add("crush")
                    self._check_area_hit(f, opp, opp.x, opp.z, 260, 260, 230, 180, 360, 0.15, False, f.skill_cast_id, True)

    def _update_projectiles(self, dt: float):
        opp_map = {1: self.fighters[2], 2: self.fighters[1]}
        kept: List[Projectile] = []
        for p in self.projectiles:
            p.ttl -= dt
            p.x += p.vx * dt
            p.z += p.vz * dt
            for k in list(p.hit_cooldowns.keys()):
                p.hit_cooldowns[k] -= dt
                if p.hit_cooldowns[k] <= 0:
                    del p.hit_cooldowns[k]

            attacker = self.fighters[p.owner_slot]
            defender = opp_map[p.owner_slot]
            removed = False

            if defender.slot not in p.hit_cooldowns:
                dx = abs(p.x - defender.x)
                dz = abs(p.z - defender.z)
                dh = abs(p.h - (defender.h + 25.0))
                if dx <= p.radius_x and dz <= p.z_tol and dh <= 85.0:
                    hit_ok = self._apply_damage(
                        attacker=attacker,
                        defender=defender,
                        damage=p.damage,
                        kb_x=p.facing * p.kb_x,
                        launch_y=p.launch_y,
                        hitstop=p.hitstop,
                        is_skill=p.is_skill,
                        cast_id=p.cast_id,
                        can_hit_ground=p.can_hit_ground,
                        root_sec=p.root_sec,
                    )
                    if hit_ok:
                        if p.kind == "raijin_kunai":
                            attacker.kunai_mark = {"x": defender.x, "z": defender.z, "timer": 3.5, "attached": True}
                        if p.multi_interval > 0:
                            p.hit_cooldowns[defender.slot] = p.multi_interval
                        else:
                            p.hit_cooldowns[defender.slot] = 999.0
                            if not p.pierce:
                                removed = True
                                if p.explode_on_end:
                                    self.events.append({"type": "vfx", "kind": "tiger_boom", "x": p.x, "z": p.z, "h": 25, "ttl": 0.45})

            # Wall boundary check
            out_of_bounds = p.x < 25.0 or p.x > float(MATCH_CFG["worldWidth"]) - 25.0
            if out_of_bounds and p.kind == "raijin_kunai":
                attacker.kunai_mark = {"x": clamp(p.x, 60.0, float(MATCH_CFG["worldWidth"]) - 60.0), "z": p.z, "timer": 3.5, "attached": False}
                removed = True
            elif out_of_bounds and p.explode_on_end:
                self.events.append({"type": "vfx", "kind": "tiger_boom", "x": p.x, "z": p.z, "h": 25, "ttl": 0.45})
                removed = True

            if p.ttl <= 0:
                if p.kind == "raijin_kunai" and not removed:
                    attacker.kunai_mark = {"x": clamp(p.x, 60.0, float(MATCH_CFG["worldWidth"]) - 60.0), "z": p.z, "timer": 3.5, "attached": False}
                removed = True

            if not removed:
                kept.append(p)
        self.projectiles = kept

    def _check_melee_hit(
        self, attacker: Fighter, defender: Fighter, range_x: float, z_tol: float,
        damage: float, kb_x: float, launch_y: float, hitstop: float,
        is_skill: bool, cast_id: int, can_hit_ground: bool = False,
    ) -> bool:
        front_x = attacker.x + attacker.facing * (range_x * 0.48)
        if abs(defender.x - front_x) <= range_x * 0.56 and abs(defender.z - attacker.z) <= z_tol:
            if defender.h <= 115.0:
                return self._apply_damage(
                    attacker=attacker,
                    defender=defender,
                    damage=damage,
                    kb_x=attacker.facing * kb_x,
                    launch_y=launch_y,
                    hitstop=hitstop,
                    is_skill=is_skill,
                    cast_id=cast_id,
                    can_hit_ground=can_hit_ground,
                )
        return False

    def _check_area_hit(
        self, attacker: Fighter, defender: Fighter, cx: float, cz: float, radius_x: float, z_tol: float,
        damage: float, kb_x: float, launch_y: float, hitstop: float,
        is_skill: bool, cast_id: int, can_hit_ground: bool = False,
    ) -> bool:
        if abs(defender.x - cx) <= radius_x and abs(defender.z - cz) <= z_tol:
            dir_x = 1 if defender.x >= attacker.x else -1
            return self._apply_damage(
                attacker=attacker,
                defender=defender,
                damage=damage,
                kb_x=dir_x * kb_x,
                launch_y=launch_y,
                hitstop=hitstop,
                is_skill=is_skill,
                cast_id=cast_id,
                can_hit_ground=can_hit_ground,
            )
        return False

    def _apply_damage(
        self, attacker: Fighter, defender: Fighter, damage: float, kb_x: float, launch_y: float,
        hitstop: float, is_skill: bool, cast_id: int, can_hit_ground: bool = False, root_sec: float = 0.0,
    ) -> bool:
        if defender.invincible_timer > 0 or defender.state == "getup":
            return False
        if defender.state == "knockdown" and not can_hit_ground:
            return False

        # Gaara Sand Shield reflection / mitigation
        actual_dmg = damage
        if defender.shield_timer > 0:
            actual_dmg = damage * 0.30
            if abs(attacker.x - defender.x) < 110 and abs(attacker.z - defender.z) < 60:
                attacker.vx = (1 if attacker.x >= defender.x else -1) * 180.0

        defender.hp = max(0.0, defender.hp - actual_dmg)
        attacker.total_damage += actual_dmg
        attacker.current_combo_dealt += 1
        if attacker.current_combo_dealt > attacker.max_combo_dealt:
            attacker.max_combo_dealt = attacker.current_combo_dealt

        # Energy Gain Rules:
        # Basic attack hit -> +4 energy; Skill 1/2 hit -> +25 (1/4 bar, once per cast_id!)
        if is_skill:
            if cast_id not in attacker.awarded_cast_ids:
                attacker.awarded_cast_ids.add(cast_id)
                attacker.energy = min(float(MATCH_CFG["maxEnergy"]), attacker.energy + float(MATCH_CFG["energyPerSkillHit"]))
        else:
            # Ultimate (cast_id > 0 & is_skill=False) does NOT generate energy
            if cast_id == 0:
                attacker.energy = min(float(MATCH_CFG["maxEnergy"]), attacker.energy + float(MATCH_CFG["energyPerBasicHit"]))

        # Super armor & Sand Shield resist hitstun unless grabbed/ult
        resist_stun = (defender.super_armor_timer > 0 or defender.shield_timer > 0) and root_sec <= 0 and cast_id == 0
        if not resist_stun:
            defender.state = "hitstun"
            defender.hitstun_timer = 0.44
            defender.vx = kb_x
            if launch_y > 0:
                defender.vh = max(defender.vh, launch_y)
                defender.h = max(defender.h, 2.0)
            if root_sec > 0:
                defender.root_timer = root_sec
            defender.combo_received_dmg += actual_dmg
            if defender.combo_received_dmg >= defender.max_hp * float(MATCH_CFG["comboProtectDamageRatio"]):
                defender.gravity_boosted = True

        self.hitstop_timer = max(self.hitstop_timer, hitstop)
        shake = 12 if hitstop >= 0.12 else (6 if hitstop >= 0.06 else 2)
        self.events.append({
            "type": "hit",
            "target": defender.slot,
            "x": defender.x,
            "z": defender.z,
            "h": defender.h + 26,
            "damage": round(actual_dmg),
            "shake": shake,
            "hitstop": hitstop,
            "combo": attacker.current_combo_dealt,
        })
        return True

    def _step_bot_ai(self, dt: float):
        bot = self.fighters[2]
        p1 = self.fighters[1]
        bot.bot_ai_timer -= dt

        # Bot uses substitution smartly when getting comboed
        if bot.state == "hitstun" and bot.sub_cd <= 0 and bot.combo_received_dmg >= 110 and random.random() < 0.08:
            self.set_input(2, 0.0, 0.0, ["sub"])
            return

        if bot.bot_ai_timer > 0:
            return
        bot.bot_ai_timer = random.uniform(0.10, 0.22)

        dx = p1.x - bot.x
        dz = p1.z - bot.z
        dist_x = abs(dx)
        presses: List[str] = []
        jx = 0.0
        jz = 0.0

        if bot.energy >= 100 and dist_x < 420 and random.random() < 0.65:
            presses.append("s3")
        elif dist_x > 110 or abs(dz) > 36:
            jx = 1.0 if dx > 20 else (-1.0 if dx < -20 else 0.0)
            jz = 1.0 if dz > 16 else (-1.0 if dz < -16 else 0.0)
            if bot.skill2_cd <= 0 and dist_x < 340 and abs(dz) < 55 and random.random() < 0.25:
                presses.append("s2")
        else:
            r = random.random()
            if bot.skill1_cd <= 0 and r < 0.24:
                presses.append("s1")
            elif bot.skill2_cd <= 0 and r < 0.36:
                presses.append("s2")
            elif r < 0.85:
                presses.append("atk")

        self.set_input(2, jx, jz, presses)

    def snapshot(self) -> dict:
        return {
            "type": "state",
            "roomCode": self.room_code,
            "botMode": self.bot_mode,
            "phase": self.phase,
            "roundNum": self.round_num,
            "p1Wins": self.p1_wins,
            "p2Wins": self.p2_wins,
            "phaseTimer": round(self.phase_timer, 2),
            "roundTimer": math.ceil(self.round_timer),
            "winner": self.winner_slot,
            "lastRoundWinner": self.last_round_winner,
            "lastRoundReason": self.last_round_reason,
            "fighters": {
                "1": self._fighter_snap(self.fighters[1]),
                "2": self._fighter_snap(self.fighters[2]),
            },
            "projectiles": [
                {
                    "uid": p.uid,
                    "owner": p.owner_slot,
                    "kind": p.kind,
                    "x": round(p.x, 1),
                    "z": round(p.z, 1),
                    "h": round(p.h, 1),
                    "facing": p.facing,
                }
                for p in self.projectiles
            ],
            "events": self.events,
        }

    @staticmethod
    def _fighter_snap(f: Fighter) -> dict:
        return {
            "slot": f.slot,
            "charId": f.char_id,
            "locked": f.locked,
            "isBot": f.is_bot,
            "x": round(f.x, 1),
            "z": round(f.z, 1),
            "h": round(f.h, 1),
            "facing": f.facing,
            "hp": round(f.hp, 1),
            "maxHp": round(f.max_hp, 1),
            "energy": round(f.energy, 1),
            "state": f.state,
            "comboStep": f.combo_step,
            "s1Cd": round(f.skill1_cd, 2),
            "s2Cd": round(f.skill2_cd, 2),
            "subCd": round(f.sub_cd, 2),
            "invincible": f.invincible_timer > 0,
            "superArmor": f.super_armor_timer > 0,
            "shield": f.shield_timer > 0,
            "rooted": f.root_timer > 0,
            "hasMark": f.kunai_mark is not None,
            "markX": round(f.kunai_mark["x"], 1) if f.kunai_mark else None,
            "markZ": round(f.kunai_mark["z"], 1) if f.kunai_mark else None,
            "totalDamage": round(f.total_damage),
            "maxCombo": f.max_combo_dealt,
        }
