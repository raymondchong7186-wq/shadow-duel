"""Automated verification for Street Fighter 2.0 static routes, multi-room lobby, WebRTC signaling & WS relay."""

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

from server import GameServer  # noqa: E402


class TestMultiRoomLobbyServer(unittest.IsolatedAsyncioTestCase):
    async def _ws_connect(self, port: int):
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

    async def _ws_send(self, writer, obj: dict):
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

    async def _ws_recv_until(self, reader, want_type: str, pred=None, timeout: float = 3.0) -> dict:
        async def _loop():
            while True:
                b1, b2 = await reader.readexactly(2)
                length = b2 & 0x7F
                if length == 126:
                    length = struct.unpack("!H", await reader.readexactly(2))[0]
                elif length == 127:
                    length = struct.unpack("!Q", await reader.readexactly(8))[0]
                data = await reader.readexactly(length)
                msg = json.loads(data.decode("utf-8"))
                if msg.get("type") == want_type and (pred is None or pred(msg)):
                    return msg
        return await asyncio.wait_for(_loop(), timeout=timeout)

    async def test_http_assets_and_four_player_two_rooms(self):
        gs = GameServer(port=0)
        srv = await asyncio.start_server(gs.handle_connection, "127.0.0.1", 0)
        port = srv.sockets[0].getsockname()[1]

        try:
            # 1. Verify all key HTTP static paths return 200 OK
            for path in (
                "/", "/manifest.json", "/sw.js", "/css/style.css",
                "/shared/characters.json", "/js/sfEngine.js", "/js/main.js",
                "/js/net.js", "/js/controls.js", "/js/lobbyScene.js", "/js/battleScene.js",
                "/js/motion.js", "/assets/sky_touch.png", "/assets/harbour.png", "/assets/spark.png", "/assets/bg_arena.png", "/assets/vfx_sheet.png",
                "/assets/char_ryu_style.png", "/assets/char_ken_style.png",
                "/assets/char_chun_style.png", "/assets/char_titan_style.png", "/assets/char_crow_style.png",
            ):
                r, w = await asyncio.open_connection("127.0.0.1", port)
                w.write(f"HEAD {path} HTTP/1.1\r\nHost: localhost\r\n\r\n".encode("utf-8"))
                await w.drain()
                resp = await asyncio.wait_for(r.readuntil(b"\r\n\r\n"), timeout=2.0)
                w.close()
                await w.wait_closed()
                self.assertIn(b"200 OK", resp, f"Failed HEAD {path}")

            # 2. Connect 4 players simultaneously and open 2 independent rooms (1111 & 2222)
            r1, w1 = await self._ws_connect(port)
            r2, w2 = await self._ws_connect(port)
            r3, w3 = await self._ws_connect(port)
            r4, w4 = await self._ws_connect(port)

            await self._ws_send(w1, {"type": "join_room", "roomCode": "1111", "roomName": "阿强武馆", "nick": "阿强"})
            j1 = await self._ws_recv_until(r1, "joined")
            self.assertEqual(j1["slot"], 1)
            self.assertFalse(j1["ready"])

            # P2 sees Room 1111 waiting in lobby room_list
            rl2 = await self._ws_recv_until(r2, "room_list", pred=lambda m: any(rm["code"] == "1111" for rm in m["rooms"]))
            self.assertTrue(any(rm["code"] == "1111" and rm["status"] == "waiting" and rm["count"] == 1 for rm in rl2["rooms"]))

            await self._ws_send(w3, {"type": "join_room", "roomCode": "2222", "roomName": "宿舍PK", "nick": "老王"})
            j3 = await self._ws_recv_until(r3, "joined")
            self.assertEqual(j3["slot"], 1)

            # P4 sees BOTH waiting rooms simultaneously
            rl4 = await self._ws_recv_until(r4, "room_list", pred=lambda m: len(m["rooms"]) == 2)
            codes = {rm["code"] for rm in rl4["rooms"]}
            self.assertEqual(codes, {"1111", "2222"})
            self.assertGreaterEqual(rl4["onlineCount"], 4)

            # P2 joins Room 1111 -> P1 & P2 become ready
            await self._ws_send(w2, {"type": "join_room", "roomCode": "1111", "nick": "小明"})
            ready1 = await self._ws_recv_until(r1, "room_ready")
            ready2 = await self._ws_recv_until(r2, "room_ready")
            self.assertEqual(ready1["p1Name"], "阿强")
            self.assertEqual(ready2["p2Name"], "小明")

            # P4 joins Room 2222 -> P3 & P4 become ready simultaneously
            await self._ws_send(w4, {"type": "join_room", "roomCode": "2222", "nick": "小红"})
            ready3 = await self._ws_recv_until(r3, "room_ready")
            self.assertEqual(ready3["p2Name"], "小红")

            # WebRTC signaling & WS relay inside Room 1111 only goes between P1 and P2
            await self._ws_send(w1, {"type": "rtc_signal", "payload": {"kind": "offer", "sdp": "dummy"}})
            sig2 = await self._ws_recv_until(r2, "rtc_signal")
            self.assertEqual(sig2["payload"]["kind"], "offer")

            await self._ws_send(w2, {"type": "relay", "payload": {"t": "inp", "jx": 1, "jy": 0, "pr": ["lp"]}})
            rel1 = await self._ws_recv_until(r1, "relay")
            self.assertEqual(rel1["payload"]["pr"], ["lp"])

            # P1 leaves Room 1111 -> P2 is promoted to P1 (waiting) so new challengers can join
            await self._ws_send(w1, {"type": "leave_room"})
            left2 = await self._ws_recv_until(r2, "peer_left")
            self.assertEqual(left2["slot"], 1)

            for w in (w1, w2, w3, w4):
                w.close()
                await w.wait_closed()
            await asyncio.sleep(0.05)
        finally:
            for c in list(gs.clients):
                c.close()
            srv.close()
            await srv.wait_closed()


if __name__ == "__main__":
    unittest.main(verbosity=2)
