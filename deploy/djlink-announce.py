#!/usr/bin/python3 -I
"""Foreground, presence-only companion to the Pro DJ Link receiver."""

import argparse
from contextlib import contextmanager
import fcntl
import ipaddress
import json
import os
from pathlib import Path
import re
import signal
import socket
import struct
import subprocess
import time


MAGIC = b"Qspt1WmJOL"
BROADCAST_MAC = b"\xff" * 6
ZERO_IP = b"\0" * 4
LINK_BROADCAST = "169.254.255.255"
PORT = 50000
FIRST_ID, LAST_ID = 7, 15
PASSIVE_PRIORITY, DROP_PRIORITY = 1, 100
ACTIVE_FILE = Path("/run/smart-dmx-djlink-active.json")


@contextmanager
def active_session(args):
    temporary = ACTIVE_FILE.with_suffix(".tmp")
    try:
        temporary.write_text(json.dumps({
            "interface": args.interface, "console": str(args.console), "player": args.player,
            "endsAt": int((time.time() + args.seconds) * 1000),
        }), encoding="utf-8")
        temporary.chmod(0o644)
        temporary.replace(ACTIVE_FILE)
        yield
    finally:
        temporary.unlink(missing_ok=True)
        ACTIVE_FILE.unlink(missing_ok=True)


def checksum(header):
    total = sum(struct.unpack("!10H", header))
    total = (total & 0xffff) + (total >> 16)
    return (~total) & 0xffff


def presence(mac, address, player, peers):
    if not FIRST_ID <= player <= LAST_ID:
        raise ValueError("ID Pro DJ Link fuori dall’intervallo 7–15.")
    body = bytearray(54)
    body[:11] = MAGIC + b"\x06"
    body[12:12 + len(b"DEA SMART DMX")] = b"DEA SMART DMX"
    body[0x20:0x26] = bytes([1, 2, 0, len(body), player, 1])
    body[0x26:0x2c] = mac
    body[0x2c:0x30] = address
    body[0x30], body[0x34], body[0x35] = min(peers, 255), 1, 0x64
    udp = struct.pack("!4H", PORT, PORT, 8 + len(body), 0)
    header = struct.pack("!BBHHHBBH4s4s", 0x45, 0, 20 + len(udp) + len(body), 0, 0,
                         1, 17, 0, address, socket.inet_aton(LINK_BROADCAST))
    header = header[:10] + struct.pack("!H", checksum(header)) + header[12:]
    return BROADCAST_MAC + mac + b"\x08\x00" + header + udp + body


def arp(operation, mac, address, target_mac, target_ip):
    destination = BROADCAST_MAC if operation == 1 else target_mac
    return (destination + mac + b"\x08\x06" + struct.pack("!HHBBH", 1, 0x0800, 6, 4, operation)
            + mac + address + target_mac + target_ip)


def read_link(frame):
    if len(frame) < 42 or frame[12:14] != b"\x08\x00" or frame[14] != 0x45 or frame[23] != 17:
        return None
    if struct.unpack_from("!H", frame, 20)[0] & 0x3fff:
        return None
    port, length = struct.unpack_from("!HH", frame, 36)
    data = frame[42:34 + length]
    if length != len(data) + 8 or not data.startswith(MAGIC):
        return None
    if port == 50000 and len(data) == 54 and data[10] == 6:
        return data[0x24], data[12:32].split(b"\0", 1)[0].strip()
    if port == 50001 and len(data) == 96 and data[10] == 0x28:
        return data[0x21], None
    if port == 50002 and len(data) >= 0xcc and data[10] == 0x0a:
        return data[0x21], None
    return None


def command(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=3).stdout


def filters(interface):
    return json.loads(command("/usr/sbin/tc", "-j", "filter", "show", "dev", interface, "egress"))


def passive_filter_only(interface):
    rules = filters(interface)
    return bool(rules and all(
        rule.get("pref") == PASSIVE_PRIORITY and rule.get("kind") == "matchall"
        and rule.get("protocol") == "all" for rule in rules
    ) and any(action.get("control_action", {}).get("type") == "drop"
              for rule in rules for action in rule.get("options", {}).get("actions", [])))


class PresenceEgress:
    """Keep a fallback drop installed while the allowlist is in use."""

    def __init__(self, interface, address, console, mac, peer_mac, player):
        self.interface = interface
        self.address, self.console, self.mac, self.peer_mac = address, console, mac.hex(":"), peer_mac.hex(":")
        self.player = player
        self.added = []
        self.removed_passive = False

    def rule(self, operation, priority, protocol, *args):
        command("/usr/sbin/tc", "filter", operation, "dev", self.interface, "egress",
                "pref", str(priority), "protocol", protocol, *args)

    def add(self, priority, protocol, *args):
        self.rule("add", priority, protocol, *args)
        self.added.append((priority, protocol))

    def __enter__(self):
        try:
            if not passive_filter_only(self.interface):
                raise ValueError("Serve il filtro di sola ricezione standard sull’adattatore USB.")
            self.add(DROP_PRIORITY, "all", "matchall", "action", "drop")
            self.add(10, "ip", "u32",
                     "match", "ip", "src", self.address + "/32",
                     "match", "ip", "dst", LINK_BROADCAST + "/32",
                     "match", "u8", "0x45", "0xff", "at", "0",
                     "match", "ip", "protocol", "17", "0xff",
                     "match", "u32", "0xc350c350", "0xffffffff", "at", "20",
                     "match", "u16", "62", "0xffff", "at", "24",
                     "match", "u32", "0x51737074", "0xffffffff", "at", "28",
                     "match", "u32", "0x31576d4a", "0xffffffff", "at", "32",
                     "match", "u16", "0x4f4c", "0xffff", "at", "36",
                     "match", "u8", "0x06", "0xff", "at", "38",
                     "match", "u8", str(self.player), "0xff", "at", "64", "action", "pass")
            self.add(11, "arp", "flower", "src_mac", self.mac, "dst_mac", "ff:ff:ff:ff:ff:ff",
                     "arp_op", "request", "arp_sip", "0.0.0.0/32", "arp_tip", self.address + "/32",
                     "action", "pass")
            self.add(12, "arp", "flower", "src_mac", self.mac, "dst_mac", self.peer_mac,
                     "arp_op", "reply", "arp_sip", self.address + "/32", "arp_tip", self.console + "/32",
                     "action", "pass")
            self.rule("del", PASSIVE_PRIORITY, "all")
            self.removed_passive = True
            return self
        except BaseException:
            self.__exit__(None, None, None)
            raise

    def __exit__(self, *_):
        for priority, protocol in reversed(self.added):
            if priority != DROP_PRIORITY:
                self.rule("del", priority, protocol)
        if self.removed_passive:
            self.rule("add", PASSIVE_PRIORITY, "all", "matchall", "action", "drop")
        if self.added:
            self.rule("del", DROP_PRIORITY, "all")


def interface_mac(interface):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}", interface):
        raise ValueError("Nome interfaccia non valido.")
    root = Path("/sys/class/net") / interface
    device = root / "device"
    if not device.exists() or not re.search(r"/usb\d+/", str(device.resolve())):
        raise ValueError("Serve un adattatore Ethernet USB dedicato.")
    if (root / "type").read_text().strip() != "1" or (root / "master").exists():
        raise ValueError("Usa Ethernet senza bridge o bond.")
    addresses = json.loads(command("/usr/sbin/ip", "-j", "address", "show", "dev", interface))
    if addresses[0]["addr_info"]:
        raise ValueError("Prepara prima l’adattatore in sola ricezione, senza indirizzi IP.")
    if command("/usr/bin/nmcli", "-g", "GENERAL.STATE", "device", "show", interface).split()[0] != "10":
        raise ValueError("L’adattatore deve essere fuori dalla gestione di NetworkManager.")
    return bytes.fromhex((root / "address").read_text().replace(":", ""))


class Console:
    def __init__(self, interface, wire, mac, address, peer, player):
        self.interface, self.wire, self.mac, self.address, self.peer = interface, wire, mac, address, peer
        self.player = player
        self.peers = set()
        self.peer_mac = None
        self.peer_seen = 0.0
        self.status = 0

    def poll(self, timeout, answer_arp=False):
        if (Path("/sys/class/net") / self.interface / "carrier").read_text().strip() != "1":
            raise ValueError("Link Ethernet interrotto.")
        self.wire.settimeout(max(.001, timeout))
        try:
            frame, sender = self.wire.recvfrom(1024)
        except TimeoutError:
            return
        if sender[2] == socket.PACKET_OUTGOING:
            return
        if frame[12:14] == b"\x08\x06" and len(frame) >= 42:
            arp_src, arp_dst = frame[28:32], frame[38:42]
            if arp_src == self.address or arp_src == ZERO_IP and arp_dst == self.address:
                raise ValueError("L’indirizzo link-local è in uso o viene sondato da un altro dispositivo.")
            if (answer_arp and frame[20:22] == b"\x00\x01" and arp_dst == self.address
                    and arp_src == self.peer and frame[6:12] == frame[22:28] == self.peer_mac):
                self.wire.send(arp(2, self.mac, self.address, self.peer_mac, self.peer))
            return
        if frame[12:14] == b"\x08\x00" and frame[26:30] == self.address:
            raise ValueError("L’indirizzo link-local è già in uso.")
        link = read_link(frame)
        if link is None:
            return
        player, name = link
        self.peers.add(player)
        if player == self.player:
            raise ValueError(f"ID Pro DJ Link {player} già in uso. Annuncio interrotto.")
        if name == b"XDJ-XZ" and frame[26:30] == self.peer:
            if self.peer_mac is not None and frame[6:12] != self.peer_mac:
                raise ValueError("Indirizzo della console duplicato.")
            self.peer_mac, self.peer_seen = frame[6:12], time.monotonic()
        if frame[:6] == self.mac and frame[30:34] == self.address and frame[26:30] == self.peer:
            if struct.unpack_from("!H", frame, 36)[0] == 50002:
                self.status += 1


def link_local(text):
    address = ipaddress.IPv4Address(text)
    if not address.is_link_local or address.packed[2] in (0, 255):
        raise argparse.ArgumentTypeError("Usa un IPv4 fra 169.254.1.0 e 169.254.254.255.")
    return address


def run(args):
    if args.address == args.console:
        raise ValueError("L’indirizzo del Pi deve essere diverso da quello della console.")
    mac = interface_mac(args.interface)
    address, peer = args.address.packed, args.console.packed
    with open("/run/smart-dmx-djlink-active.lock", "a", encoding="ascii") as lock:
        fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        with socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3)) as wire:
            wire.bind((args.interface, 3))
            console = Console(args.interface, wire, mac, address, peer, args.player)
            deadline = time.monotonic() + 6
            print("Controllo della rete DJ Link in ascolto per 6 secondi…", flush=True)
            while time.monotonic() < deadline:
                console.poll(min(.25, deadline - time.monotonic()))
            if not console.peer_mac:
                raise ValueError("Nessun annuncio XDJ-XZ ricevuto dall’IP indicato.")
            with PresenceEgress(args.interface, str(args.address), str(args.console), mac, console.peer_mac, args.player):
                for _ in range(3):
                    wire.send(arp(1, mac, ZERO_IP, b"\0" * 6, address))
                    deadline = time.monotonic() + 1
                    while time.monotonic() < deadline:
                        console.poll(min(.25, deadline - time.monotonic()))
                deadline = time.monotonic() + args.seconds
                next_announce = 0.0
                print(f"Annuncio attivo · ID {args.player} · {args.seconds} s. Ctrl+C per chiudere.", flush=True)
                try:
                    with active_session(args):
                        while time.monotonic() < deadline:
                            now = time.monotonic()
                            if now - console.peer_seen > 6:
                                raise ValueError("Annunci della XDJ-XZ cessati.")
                            if now >= next_announce:
                                wire.send(presence(mac, address, args.player, len(console.peers) + 1))
                                next_announce = now + 1.5
                            console.poll(min(.25, deadline - now, next_announce - now), answer_arp=True)
                finally:
                    print(f"Pacchetti di stato ricevuti dalla console: {console.status}", flush=True)


def interrupted(*_):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser(description="Annuncia il Pi su Pro DJ Link per leggere gli stati della XDJ-XZ.")
    parser.add_argument("interface", help="Adattatore USB preparato per la ricezione")
    parser.add_argument("--console", required=True, type=link_local, help="IPv4 XDJ-XZ visibile in diagnosi")
    parser.add_argument("--address", default="169.254.87.77", type=link_local, help="IPv4 link-local distinto per il Pi")
    parser.add_argument("--player", default=7, type=int, choices=range(FIRST_ID, LAST_ID + 1))
    parser.add_argument("--seconds", default=60, type=int, help="Durata della sessione, da 1 a 3600 secondi")
    args = parser.parse_args()
    if not 1 <= args.seconds <= 3600:
        parser.error("--seconds deve essere fra 1 e 3600")
    if os.geteuid() != 0:
        parser.error("Avvia con sudo.")
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGHUP, interrupted)
    try:
        run(args)
    except KeyboardInterrupt:
        print("Annuncio terminato.", flush=True)
    except subprocess.CalledProcessError as error:
        parser.exit(1, f"Configurazione Ethernet rifiutata: {error.stderr.strip()}\n")
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        parser.exit(1, f"Prova terminata: {error}\n")


if __name__ == "__main__":
    main()
