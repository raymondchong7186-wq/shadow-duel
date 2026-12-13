"""Zero-dependency HTTP static server + Multi-Room Lobby, WebRTC Signaling & WebSocket Relay Server."""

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
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Optional, Set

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
        self.nick = "街头格斗家"
        self.room_code: Optional[str] = None
        self.slot: int = 0

    async def send_json(self, obj: dict):
        await self.send_text(json.dumps(obj, separators=(",", ":")))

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
                length = struct.unpack("!H", await self.reader.readexactly(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", await self.reader.readexactly(8))[0]

            if length > 1024 * 1024:
                self.closed = True
                return None

            mask_key = await self.reader.readexactly(4) if masked else b""
            payload = await self.reader.readexactly(length)
            if masked:
                payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))

            if opcode == 0x8:
                self.closed = True
                return None
            if opcode == 0x9:
                await self.send_pong(payload)
                continue
            if opcode == 0xA:
                continue
            if opcode == 0x1:
                return payload.decode("utf-8", errors="replace")
        return None

    def close(self):
        self.closed = True
        if not self.writer.is_closing():
            try:
                self.writer.close()
            except OSError:
                pass


@dataclass
class LobbyRoom:
    code: str
    name: str
    p1: Optional[WebSocketClient] = None
    p2: Optional[WebSocketClient] = None

    @property
    def player_count(self) -> int:
        return (1 if self.p1 else 0) + (1 if self.p2 else 0)

    def to_summary(self) -> dict:
        return {
            "code": self.code,
            "name": self.name,
            "count": self.player_count,
            "status": "fighting" if self.player_count >= 2 else "waiting",
            "p1Name": self.p1.nick if self.p1 else "",
            "p2Name": self.p2.nick if self.p2 else "",
        }


class GameServer:
    def __init__(self, port: int = 8080):
        self.port = port
        self.clients: Set[WebSocketClient] = set()
        self.rooms: Dict[str, LobbyRoom] = {}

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
        self.clients.add(client)
        await self._send_room_list(client)
        await self._broadcast_room_list()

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
            self.clients.discard(client)
            await self._detach_client(client)
            client.close()
            await self._broadcast_room_list()

    async def _dispatch_ws(self, client: WebSocketClient, msg: dict):
        mtype = msg.get("type")

        if mtype == "ping":
            await client.send_json({"type": "pong"})
            return

        if mtype == "set_nick":
            nick = str(msg.get("nick", "")).strip()[:12]
            if nick:
                client.nick = nick
                await self._broadcast_room_list()
            return

        if mtype == "list_rooms":
            await self._send_room_list(client)
            return

        if mtype == "join_room":
            await self._detach_client(client)
            nick = str(msg.get("nick", "")).strip()[:12]
            if nick:
                client.nick = nick

            code = str(msg.get("roomCode", "")).strip().upper()[:8]
            if not code:
                await client.send_json({"type": "error", "message": "请输入有效的房间号"})
                return

            room_name = str(msg.get("roomName", "")).strip()[:20] or f"{client.nick}的武馆"
            room = self.rooms.get(code)
            if room is None:
                room = LobbyRoom(code=code, name=room_name, p1=client)
                self.rooms[code] = room
                client.room_code = code
                client.slot = 1
                await client.send_json({
                    "type": "joined",
                    "roomCode": code,
                    "roomName": room.name,
                    "slot": 1,
                    "p1Name": room.p1.nick,
                    "p2Name": "",
                    "ready": False,
                })
                await self._broadcast_room_list()
                return

            if room.p1 is None:
                room.p1 = client
                client.room_code = code
                client.slot = 1
            elif room.p2 is None:
                room.p2 = client
                client.room_code = code
                client.slot = 2
            else:
                await client.send_json({"type": "error", "message": f"房间 #{code} 已满 2 人，请选择大厅其他房间"})
                return

            ready = room.player_count == 2
            p1_name = room.p1.nick if room.p1 else ""
            p2_name = room.p2.nick if room.p2 else ""

            await client.send_json({
                "type": "joined",
                "roomCode": code,
                "roomName": room.name,
                "slot": client.slot,
                "p1Name": p1_name,
                "p2Name": p2_name,
                "ready": ready,
            })

            if ready:
                ready_msg = {"type": "room_ready", "roomCode": code, "p1Name": p1_name, "p2Name": p2_name}
                await room.p1.send_json(ready_msg)
                await room.p2.send_json(ready_msg)

            await self._broadcast_room_list()
            return

        if mtype == "leave_room":
            await self._detach_client(client)
            await self._broadcast_room_list()
            return

        # Forward WebRTC signaling or fallback WebSocket relay messages inside the room
        if mtype in ("rtc_signal", "relay") and client.room_code in self.rooms:
            room = self.rooms[client.room_code]
            peer = room.p2 if client is room.p1 else room.p1
            if peer and not peer.closed:
                await peer.send_json({
                    "type": mtype,
                    "fromSlot": client.slot,
                    "payload": msg.get("payload"),
                })

    async def _detach_client(self, client: WebSocketClient):
        code = client.room_code
        client.room_code = None
        client.slot = 0
        if not code or code not in self.rooms:
            return
        room = self.rooms[code]
        if room.p1 is client:
            room.p1 = None
        if room.p2 is client:
            room.p2 = None

        # Promote remaining player to P1 (host) so another player in the lobby can click in cleanly
        survivor = room.p1 or room.p2
        if survivor is None:
            self.rooms.pop(code, None)
            return

        room.p1 = survivor
        room.p2 = None
        survivor.slot = 1
        await survivor.send_json({
            "type": "peer_left",
            "roomCode": code,
            "slot": 1,
            "p1Name": survivor.nick,
        })

    def _room_list_payload(self) -> dict:
        room_list = sorted(
            [r.to_summary() for r in self.rooms.values()],
            key=lambda x: (0 if x["status"] == "waiting" else 1, x["code"]),
        )
        return {
            "type": "room_list",
            "onlineCount": len(self.clients),
            "rooms": room_list,
        }

    async def _send_room_list(self, client: WebSocketClient):
        await client.send_json(self._room_list_payload())

    async def _broadcast_room_list(self):
        if not self.clients:
            return
        text = json.dumps(self._room_list_payload(), separators=(",", ":"))
        for c in list(self.clients):
            if not c.closed:
                await c.send_text(text)


async def main():
    # Redirected CMD output can use CP950 even when the console is UTF-8.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")
    port = int(os.environ.get("PORT", "8080"))
    if "--port" in sys.argv:
        idx = sys.argv.index("--port")
        if idx + 1 < len(sys.argv):
            port = int(sys.argv[idx + 1])

    gs = GameServer(port=port)
    srv = await asyncio.start_server(gs.handle_connection, "0.0.0.0", port)
    ips = get_lan_ips()
    print("=" * 60)
    print("  街头霸王 · 像素格斗 2.0 联机大厅服务器已启动!")
    print(f"  本机访问: http://localhost:{port}")
    for ip in ips:
        print(f"  手机/局域网访问: http://{ip}:{port}")
    print("=" * 60)
    if "--open" in sys.argv:
        import webbrowser
        webbrowser.open(f"http://localhost:{port}/")
    async with srv:
        await srv.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n服务器已停止。")
