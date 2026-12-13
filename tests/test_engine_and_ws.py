"""Automated verification suite for 2.5D combat engine & live HTTP/WebSocket room server."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import struct
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from engine import CombatRoom, MATCH_CFG  # noqa: E402
from server import GameServer  # noqa: E402


class TestCombatEngine(unittest.TestCase):
    def _ready_room(self, c1="naruto_style", c2="sasuke_style") -> CombatRoom:
        room = CombatRoom("TEST", bot_mode=False)
        self.assertEqual(room.add_player(), 1)
        self.assertEqual(room.add_player(), 2)
        room.select_char(1, c1, lock=True)
        room.select_char(2, c2, lock=True)
        self.assertEqual(room.phase, "round_intro")
        for _ in range(120):
            room.step(1.0 / 60.0)
        self.assertEqual(room.phase, "fighting")
        return room

    def test_25d_z_axis_movement_and_dodge(self):
        room = self._ready_room("naruto_style", "sasuke_style")
        p1 = room.fighters[1]
        p2 = room.fighters[2]
        p1.x, p1.z = 500.0, 530.0
        p2.x, p2.z = 740.0, 530.0

        # P1 moves UP in Z depth (negative jz -> smaller Z toward top fence)
        for _ in range(40):
            room.set_input(1, 0.0, -1.0, [])
            room.step(1.0 / 60.0)
        self.assertLess(p1.z, 440.0)
        self.assertGreaterEqual(p1.z, MATCH_CFG["zMin"])

        # P2 casts Fireball along z=530 -> P1 dodged upward beyond zTol=75!
        hp_before = p1.hp
        room.set_input(2, 0.0, 0.0, ["s2"])
        for _ in range(90):
            room.set_input(1, 0.0, 0.0, [])
            room.step(1.0 / 60.0)
        self.assertEqual(p1.hp, hp_before, "Dodging along Z-lane must evade linear fireball")

    def test_basic_energy_skill_quarter_bar_and_4bean_ultimate(self):
        room = self._ready_room("naruto_style", "guy_style")
        p1 = room.fighters[1]
        p2 = room.fighters[2]
        p1.x, p1.z = 500.0, 530.0
        p2.x, p2.z = 560.0, 530.0

        # Basic attack hit adds +4 energy
        room.set_input(1, 0.0, 0.0, ["atk"])
        for _ in range(20):
            room.step(1.0 / 60.0)
        self.assertEqual(p1.energy, 4.0)

        # Wait out hitstun & cooldown, then land multi-hit Rasengan (Skill 1) -> MUST add +25 ONLY once!
        for _ in range(40):
            room.step(1.0 / 60.0)
        p1.x, p1.z = 500.0, 530.0
        p2.x, p2.z = 565.0, 530.0
        room.set_input(1, 0.0, 0.0, ["s1"])
        for _ in range(45):
            room.step(1.0 / 60.0)
        self.assertEqual(p1.energy, 29.0, "Multi-hit skill must grant +25 (1/4 bar) once per cast")

        # Cannot cast ultimate below 100 energy
        p1.energy = 99.0
        room.set_input(1, 0.0, 0.0, ["s3"])
        room.step(1.0 / 60.0)
        self.assertNotEqual(p1.state, "ultimate")

        # At 4 beans (100 energy), ultimate fires and consumes all 4 beans
        p1.energy = 100.0
        p1.x, p2.x = 500.0, 620.0
        room.set_input(1, 0.0, 0.0, ["s3"])
        room.step(1.0 / 60.0)
        self.assertEqual(p1.state, "ultimate")
        self.assertEqual(p1.energy, 0.0)

    def test_hitstun_lockout_and_inplace_substitution_invincibility(self):
        room = self._ready_room("sasuke_style", "naruto_style")
        p1 = room.fighters[1]
        p2 = room.fighters[2]
        p1.x, p1.z = 500.0, 530.0
        p2.x, p2.z = 560.0, 530.0

        # P1 hits P2 into hitstun
        room.set_input(1, 0.0, 0.0, ["atk"])
        for _ in range(10):
            room.step(1.0 / 60.0)
        self.assertEqual(p2.state, "hitstun")

        # During hitstun, movement & skills MUST be locked out
        px_before = p2.x
        room.set_input(2, 1.0, 1.0, ["atk", "s1", "s2"])
        room.step(1.0 / 60.0)
        self.assertEqual(p2.state, "hitstun")
        self.assertNotEqual(p2.state, "attack")

        # Pressing Substitution frees P2 in-place with 0.9s invincibility and 15s cooldown
        hp_before_sub = p2.hp
        room.set_input(2, 0.0, 0.0, ["sub"])
        events = room.step(1.0 / 60.0)
        self.assertTrue(any(e["type"] == "substitute" and e["slot"] == 2 for e in events))
        self.assertEqual(p2.state, "idle")
        self.assertEqual(p2.h, 0.0)
        self.assertAlmostEqual(p2.invincible_timer, 0.9, places=1)
        self.assertGreater(p2.sub_cd, 14.0)

        # Invincibility protects P2 from immediate counter-poke
        p1.x, p2.x = 500.0, 540.0
        room.set_input(1, 0.0, 0.0, ["s1"])
        for _ in range(15):
            room.step(1.0 / 60.0)
        self.assertEqual(p2.hp, hp_before_sub)

    def test_bo3_60s_round_progression_and_minato_guy_gaara(self):
        room = self._ready_room("minato_style", "guy_style")
        p1 = room.fighters[1]
        p2 = room.fighters[2]

        # Test Minato Stage 1 + Stage 2 Flying Raijin teleport
        p1.x, p1.z = 400.0, 530.0
        p2.x, p2.z = 650.0, 530.0
        room.set_input(1, 0.0, 0.0, ["s1"])
        for _ in range(30):
            room.step(1.0 / 60.0)
        self.assertIsNotNone(p1.kunai_mark)
        room.set_input(1, 0.0, 0.0, ["s1"])
        room.step(1.0 / 60.0)
        self.assertIsNone(p1.kunai_mark)
        self.assertEqual(p1.state, "skill1")

        # Wait for P2 hitstun from kunai to recover, then test Guy Skill 2 Super Armor
        for _ in range(45):
            room.step(1.0 / 60.0)
        self.assertEqual(p2.state, "idle")
        room.set_input(2, 0.0, 0.0, ["s2"])
        room.step(1.0 / 60.0)
        self.assertGreater(p2.super_armor_timer, 2.0)

        # Test Gaara Quicksand Root & Sand Shield
        g_room = self._ready_room("gaara_style", "guy_style")
        gp1 = g_room.fighters[1]
        gp2 = g_room.fighters[2]
        gp1.x, gp1.z = 400.0, 530.0
        gp2.x, gp2.z = 645.0, 530.0
        g_room.set_input(1, 0.0, 0.0, ["s1"])
        for _ in range(25):
            g_room.step(1.0 / 60.0)
        self.assertGreater(gp2.root_timer, 0.4)
        for _ in range(40):
            g_room.step(1.0 / 60.0)
        self.assertEqual(gp1.state, "idle")
        g_room.set_input(1, 0.0, 0.0, ["s2"])
        g_room.step(1.0 / 60.0)
        self.assertGreater(gp1.shield_timer, 0.6)

        # Test BO3 timeout & energy carryover
        p1.energy = 50.0
        p1.hp = 900.0
        p2.hp = 400.0
        room.hitstop_timer = 0.0
        room.round_timer = 0.02
        for _ in range(5):
            room.step(1.0 / 60.0)
        self.assertEqual(room.phase, "round_over")
        self.assertEqual(room.p1_wins, 1)

        # Advance past round_over (2.4s) + round_intro (1.6s) to Round 2 fighting
        for _ in range(250):
            room.step(1.0 / 60.0)
        self.assertEqual(room.phase, "fighting")
        self.assertEqual(room.round_num, 2)
        self.assertEqual(p1.energy, 50.0)
        self.assertEqual(p2.hp, p2.max_hp)

        # P1 wins Round 2 by KO -> BO3 match_over -> rematch returns to char_select
        p2.hp = 0.0
        room.step(1.0 / 60.0)
        self.assertEqual(room.phase, "round_over")
        for _ in range(160):
            room.step(1.0 / 60.0)
        self.assertEqual(room.phase, "match_over")
        self.assertEqual(room.winner_slot, 1)
        room.request_rematch(1)
        self.assertEqual(room.phase, "char_select")

        # Verify Bot AI mode ticks cleanly
        bot_room = CombatRoom("BOT1", bot_mode=True)
        self.assertEqual(bot_room.add_player(), 1)
        bot_room.select_char(1, "naruto_style", lock=True)
        for _ in range(180):
            bot_room.step(1.0 / 60.0)
        self.assertEqual(bot_room.phase, "fighting")


class TestLiveServerAndWebSocket(unittest.IsolatedAsyncioTestCase):
    async def test_http_and_two_player_room_sync(self):
        gs = GameServer(port=0)
        srv = await asyncio.start_server(gs.handle_connection, "127.0.0.1", 0)
        port = srv.sockets[0].getsockname()[1]
        loop_task = asyncio.create_task(gs.game_loop())

        try:
            # 1. Verify HTTP GET & HEAD endpoints
            r, w = await asyncio.open_connection("127.0.0.1", port)
            w.write(b"GET /api/server-info HTTP/1.1\r\nHost: localhost\r\n\r\n")
            await w.drain()
            resp = await r.read()
            w.close()
            await w.wait_closed()
            self.assertIn(b"200 OK", resp)
            self.assertIn(b"lanUrls", resp)

            rh, wh = await asyncio.open_connection("127.0.0.1", port)
            wh.write(b"HEAD / HTTP/1.1\r\nHost: localhost\r\n\r\n")
            await wh.drain()
            head_resp = await rh.read()
            wh.close()
            await wh.wait_closed()
            self.assertIn(b"200 OK", head_resp)

            # 2. Connect 2 WebSocket clients into same room "8899"
            async def ws_connect():
                reader, writer = await asyncio.open_connection("127.0.0.1", port)
                key = base64.b64encode(os.urandom(16)).decode("ascii")
                req = (
                    f"GET /ws HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
                    "Upgrade: websocket\r\nConnection: Upgrade\r\n"
                    f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
                ).encode("utf-8")
                writer.write(req)
                await writer.drain()
                head = await reader.readuntil(b"\r\n\r\n")
                self.assertIn(b"101 Switching Protocols", head)
                return reader, writer

            async def ws_send(writer, obj):
                payload = json.dumps(obj).encode("utf-8")
                mask = os.urandom(4)
                header = bytearray([0x81])
                n = len(payload)
                if n <= 125:
                    header.append(0x80 | n)
                else:
                    header.append(0x80 | 126)
                    header.extend(struct.pack("!H", n))
                masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
                writer.write(bytes(header) + mask + masked)
                await writer.drain()

            async def ws_recv(reader):
                b1, b2 = await asyncio.wait_for(reader.readexactly(2), timeout=3.0)
                length = b2 & 0x7F
                if length == 126:
                    length = struct.unpack("!H", await reader.readexactly(2))[0]
                elif length == 127:
                    length = struct.unpack("!Q", await reader.readexactly(8))[0]
                data = await reader.readexactly(length)
                return json.loads(data.decode("utf-8"))

            r1, w1 = await ws_connect()
            r2, w2 = await ws_connect()

            await ws_send(w1, {"type": "ping"})
            pong = await ws_recv(r1)
            self.assertEqual(pong.get("type"), "pong")

            await ws_send(w1, {"type": "join_room", "roomCode": "8899", "botMode": False})
            j1 = await ws_recv(r1)
            self.assertEqual(j1["slot"], 1)
            s1 = await ws_recv(r1)
            self.assertEqual(s1["phase"], "waiting")

            await ws_send(w2, {"type": "join_room", "roomCode": "8899", "botMode": False})
            j2 = await ws_recv(r2)
            self.assertEqual(j2["slot"], 2)

            # Both receive char_select state
            state1 = await ws_recv(r1)
            state2 = await ws_recv(r2)
            self.assertEqual(state1["phase"], "char_select")
            self.assertEqual(state2["phase"], "char_select")

            # Lock characters & verify synchronized round_intro
            await ws_send(w1, {"type": "select_char", "charId": "gaara_style", "lock": True})
            await ws_send(w2, {"type": "select_char", "charId": "naruto_style", "lock": True})

            seen_intro = False
            for _ in range(15):
                msg = await ws_recv(r1)
                if msg.get("phase") == "round_intro":
                    seen_intro = True
                    self.assertEqual(msg["fighters"]["1"]["charId"], "gaara_style")
                    self.assertEqual(msg["fighters"]["2"]["charId"], "naruto_style")
                    break
            self.assertTrue(seen_intro)

            w1.close()
            w2.close()
            await w1.wait_closed()
            await w2.wait_closed()
            await asyncio.sleep(0.05)
        finally:
            loop_task.cancel()
            srv.close()
            await srv.wait_closed()


if __name__ == "__main__":
    unittest.main(verbosity=2)
