"""Zero-dependency HTTP static server + RFC 6455 WebSocket authoritative room server."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import mimetypes
import os
import socket
import struct
import sys
import uuid
from pathlib import Path
from typing import Dict, Optional, Set, Tuple

from engine import CombatRoom

ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
SHARED_DIR = ROOT / "shared"
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

mimetypes.add_type("application/manifest+json", ".json")
mimetypes.add_type("application/javascript", ".js")


def get_lan_ips() -> list[str]:
    ips: Set[str] = set()
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            ips.add(ip)
        sock.close()
    except OSError:
        pass
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and not ip.startswith("169.254."):
                ips.add(ip)
    except OSError:
        pass
    return sorted(ips)


class WebSocketClient:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.reader = reader
        self.writer = writer
        self.closed = False
        self.room_code: Optional[str] = None
        self.slot: Optional[int] = None

    async def send_text(self, text: str):
        if self.closed:
            return
        payload = text.encode("utf-8")
        header = bytearray([0x81])
        n = len(payload)
        if n <= 125:
            header.append(n)
        elif n <= 65535:
            header.append(126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(127)
            header.extend(struct.pack("!Q", n))
        try:
            self.writer.write(bytes(header) + payload)
            await self.writer.drain()
        except OSError:
            self.closed = True

    async def send_pong(self, data: bytes):
        if self.closed:
            return
        n = len(data)
        frame = bytes([0x8A, n]) + data[:125]
        try:
            self.writer.write(frame)
            await self.writer.drain()
        except OSError:
            self.closed = True

    async def read_message(self) -> Optional[str]:
        while not self.closed:
            try:
                b1, b2 = await self.reader.readexactly(2)
            except (asyncio.IncompleteReadError, ConnectionResetError, OSError):
                self.closed = True
                return None

            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            length = b2 & 0x7F

            if length == 126:
                ext = await self.reader.readexactly(2)
                length = struct.unpack("!H", ext)[0]
            elif length == 127:
                ext = await self.reader.readexactly(8)
                length = struct.unpack("!Q", ext)[0]

            if length > 1024 * 1024:
                self.closed = True
                return None

            mask_key = await self.reader.readexactly(4) if masked else b""
            payload = await self.reader.readexactly(length)
            if masked:
                payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))

            if opcode == 0x8:  # Close
                self.closed = True
                return None
            if opcode == 0x9:  # Ping
                await self.send_pong(payload)
                continue
            if opcode == 0xA:  # Pong
                continue
            if opcode == 0x1:  # Text
                return payload.decode("utf-8", errors="replace")
        return None

    def close(self):
        if not self.closed:
            self.closed = True
            try:
                self.writer.close()
            except OSError:
                pass


class GameServer:
    def __init__(self, port: int = 8080):
        self.port = port
        self.rooms: Dict[str, CombatRoom] = {}
        self.room_clients: Dict[str, Set[WebSocketClient]] = {}

    async def handle_connection(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        try:
            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
        except (asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError, OSError):
            writer.close()
            return

        lines = raw_head.decode("utf-8", errors="replace").split("\r\n")
        if not lines or " " not in lines[0]:
            writer.close()
            return

        method, raw_path, *_ = lines[0].split(" ")
        path = raw_path.split("?", 1)[0]

        headers: Dict[str, str] = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        if headers.get("upgrade", "").lower() == "websocket" and path == "/ws":
            await self._handle_websocket(reader, writer, headers)
            return

        await self._handle_http(writer, method, path)

    async def _handle_http(self, writer: asyncio.StreamWriter, method: str, path: str):
        if method not in ("GET", "HEAD"):
            await self._send_http(writer, 405, "text/plain", b"Method Not Allowed")
            return

        if path == "/api/server-info":
            ips = get_lan_ips()
            urls = [f"http://{ip}:{self.port}" for ip in ips] or [f"http://localhost:{self.port}"]
            body = json.dumps({"port": self.port, "lanUrls": urls}).encode("utf-8")
            await self._send_http(writer, 200, "application/json; charset=utf-8", body)
            return

        if path == "/shared/characters.json":
            data = (SHARED_DIR / "characters.json").read_bytes()
            await self._send_http(writer, 200, "application/json; charset=utf-8", data)
            return

        rel = "index.html" if path == "/" else path.lstrip("/")
        target = (PUBLIC_DIR / rel).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            await self._send_http(writer, 404, "text/plain; charset=utf-8", b"Not Found")
            return

        ctype, _ = mimetypes.guess_type(str(target))
        if ctype and (ctype.startswith("text/") or "json" in ctype or "javascript" in ctype):
            ctype = f"{ctype}; charset=utf-8"
        body = b"" if method == "HEAD" else target.read_bytes()
        await self._send_http(writer, 200, ctype or "application/octet-stream", body)

    @staticmethod
    async def _send_http(writer: asyncio.StreamWriter, status: int, content_type: str, body: bytes):
        reason = {200: "OK", 404: "Not Found", 405: "Method Not Allowed"}.get(status, "OK")
        head = (
            f"HTTP/1.1 {status} {reason}\r\n"
            f"Content-Type: {content_type}\r\n"
            f"Content-Length: {len(body)}\r\n"
            "Cache-Control: no-cache\r\n"
            "Connection: close\r\n\r\n"
        ).encode("utf-8")
        try:
            writer.write(head + body)
            await writer.drain()
        except OSError:
            pass
        finally:
            writer.close()

    async def _handle_websocket(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, headers: Dict[str, str]):
        ws_key = headers.get("sec-websocket-key", "")
        if not ws_key:
            writer.close()
            return
        accept = base64.b64encode(hashlib.sha1((ws_key + WS_GUID).encode("utf-8")).digest()).decode("utf-8")
        handshake = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        ).encode("utf-8")
        writer.write(handshake)
        await writer.drain()

        client = WebSocketClient(reader, writer)
        try:
            while not client.closed:
                raw = await client.read_message()
                if raw is None:
                    break
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                await self._dispatch_ws(client, msg)
        finally:
            self._detach_client(client)
            client.close()

    async def _dispatch_ws(self, client: WebSocketClient, msg: dict):
        mtype = msg.get("type")

        if mtype == "join_room":
            self._detach_client(client)
            bot_mode = bool(msg.get("botMode", False))
            if bot_mode:
                code = f"BOT-{uuid.uuid4().hex[:6]}"
            else:
                code = str(msg.get("roomCode", "")).strip().upper()[:8]
                if not code:
                    await client.send_text(json.dumps({"type": "error", "message": "请输入有效房间号"}))
                    return

            room = self.rooms.get(code)
            if room is None:
                room = CombatRoom(code, bot_mode=bot_mode)
                self.rooms[code] = room
                self.room_clients[code] = set()

            slot = room.add_player()
            if slot is None:
                await client.send_text(json.dumps({"type": "error", "message": f"房间 {code} 已满2人"}))
                return

            client.room_code = code
            client.slot = slot
            self.room_clients[code].add(client)

            await client.send_text(json.dumps({"type": "joined", "roomCode": code, "slot": slot, "botMode": bot_mode}))
            await self._broadcast_room(code, room.snapshot())

        elif mtype == "select_char" and client.room_code in self.rooms and client.slot:
            room = self.rooms[client.room_code]
            room.select_char(client.slot, str(msg.get("charId", "")), bool(msg.get("lock", False)))
            await self._broadcast_room(client.room_code, room.snapshot())

        elif mtype == "input" and client.room_code in self.rooms and client.slot:
            room = self.rooms[client.room_code]
            room.set_input(
                client.slot,
                float(msg.get("jx", 0.0)),
                float(msg.get("jz", 0.0)),
                list(msg.get("presses", [])),
            )

        elif mtype == "rematch" and client.room_code in self.rooms and client.slot:
            room = self.rooms[client.room_code]
            room.request_rematch(client.slot)
            await self._broadcast_room(client.room_code, room.snapshot())

        elif mtype == "leave_room":
            self._detach_client(client)

        elif mtype == "ping":
            await client.send_text('{"type":"pong"}')

    def _detach_client(self, client: WebSocketClient):
        code = client.room_code
        slot = client.slot
        client.room_code = None
        client.slot = None
        if not code or code not in self.rooms:
            return
        if code in self.room_clients:
            self.room_clients[code].discard(client)
        room = self.rooms[code]
        if slot:
            room.remove_player(slot)
        remaining = list(self.room_clients.get(code, ()))
        if not remaining:
            self.rooms.pop(code, None)
            self.room_clients.pop(code, None)
        else:
            asyncio.create_task(self._broadcast_room(code, room.snapshot()))

    async def _broadcast_room(self, code: str, data: dict):
        clients = list(self.room_clients.get(code, ()))
        if not clients:
            return
        payload = json.dumps(data, separators=(",", ":"))
        for c in clients:
            await c.send_text(payload)

    async def game_loop(self):
        tick_dt = 1.0 / 60.0
        loop = asyncio.get_running_loop()
        next_time = loop.time()
        while True:
            now = loop.time()
            sleep_for = next_time - now
            if sleep_for > 0:
                await asyncio.sleep(sleep_for)
            next_time += tick_dt
            if loop.time() - next_time > 0.25:
                next_time = loop.time()

            for code in list(self.rooms.keys()):
                room = self.rooms.get(code)
                clients = self.room_clients.get(code)
                if not room or not clients:
                    continue
                if room.phase in ("char_select", "round_intro", "fighting", "round_over"):
                    room.step(tick_dt)
                    await self._broadcast_room(code, room.snapshot())


async def main():
    port = int(os.environ.get("PORT", "8080"))
    if "--port" in sys.argv:
        idx = sys.argv.index("--port")
        if idx + 1 < len(sys.argv):
            port = int(sys.argv[idx + 1])

    gs = GameServer(port=port)
    srv = await asyncio.start_server(gs.handle_connection, "0.0.0.0", port)
    ips = get_lan_ips()
    print("=" * 60)
    print("  影界决斗 (Shadow Duel) 联机服务器已启动!")
    print(f"  本机电脑访问: http://localhost:{port}")
    for ip in ips:
        print(f"  手机/同局域网访问: http://{ip}:{port}")
    print("=" * 60)

    loop_task = asyncio.create_task(gs.game_loop())
    try:
        async with srv:
            await srv.serve_forever()
    finally:
        loop_task.cancel()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n服务器已停止。")
