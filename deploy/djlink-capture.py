import errno
import fcntl
import json
import os
import re
import select
import socket
import struct
import sys


def emit(**event):
    print(json.dumps(event, separators=(",", ":")), flush=True)


def ethernet_udp(frame):
    if len(frame) < 14:
        return None
    kind, = struct.unpack_from("!H", frame, 12)
    start = 14
    while kind in (0x8100, 0x88A8) and len(frame) >= start + 4:
        kind, = struct.unpack_from("!H", frame, start + 2)
        start += 4
    if kind != 0x0800 or len(frame) < start + 20 or frame[start] >> 4 != 4:
        return None
    size = (frame[start] & 15) * 4
    ip_size, = struct.unpack_from("!H", frame, start + 2)
    fragment, = struct.unpack_from("!H", frame, start + 6)
    udp = start + size
    if size < 20 or ip_size < size + 8 or frame[start + 9] != 17 or fragment & 0x3FFF or len(frame) < udp + 8:
        return None
    port, length = struct.unpack_from("!HH", frame, udp + 2)
    if port not in (50000, 50001, 50002) or length < 8 or length > ip_size - size or len(frame) < udp + length:
        return None
    return port, socket.inet_ntoa(frame[start + 12:start + 16]), frame[udp + 8:udp + min(length, 392)]


def capture():
    interface = sys.stdin.buffer.readline(64).decode("ascii").strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,14}", interface):
        raise ValueError("Nome interfaccia non valido")
    device = "/sys/class/net/" + interface
    if not os.path.realpath(device + "/device").startswith("/sys/devices/") or not re.search(
        r"/usb\d+/", os.path.realpath(device + "/device")
    ):
        raise ValueError("Seleziona un adattatore Ethernet USB dedicato")
    if os.path.exists(device + "/master"):
        raise ValueError("L'interfaccia appartiene a un bridge o a un'altra interfaccia master")
    with open(device + "/type", encoding="ascii") as kind:
        if kind.read().strip() != "1":
            raise ValueError("L'interfaccia non è Ethernet")
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            fcntl.ioctl(probe, 0x8915, struct.pack("256s", interface.encode()))
        except OSError as error:
            if error.errno != errno.EADDRNOTAVAIL:
                raise
        else:
            raise ValueError("L'adattatore ha un indirizzo IPv4. Prepara la porta di sola ricezione.")
    if os.path.exists("/proc/net/if_inet6"):
        with open("/proc/net/if_inet6", encoding="ascii") as addresses:
            if any(line.split()[-1] == interface for line in addresses):
                raise ValueError("L'adattatore ha un indirizzo IPv6. Prepara la porta di sola ricezione.")

    with socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3)) as listener:
        listener.bind((interface, 3))
        emit(state="listening")
        previous = None
        while True:
            inputs, _, _ = select.select([listener, sys.stdin], [], [], 1.0)
            if sys.stdin in inputs:
                return
            try:
                with open(device + "/carrier", encoding="ascii") as carrier:
                    link = carrier.read().strip() == "1"
            except OSError:
                link = False
            if link != previous:
                emit(carrier=link)
                previous = link
            if listener in inputs:
                frame, address = listener.recvfrom(1024)
                if address[2] == socket.PACKET_OUTGOING:
                    continue
                packet = ethernet_udp(frame)
                if packet is not None:
                    port, sender, payload = packet
                    emit(port=port, ip=sender, size=len(payload), payload=payload.hex())


if __name__ == "__main__":
    try:
        capture()
    except BrokenPipeError:
        pass
    except (OSError, ValueError) as error:
        emit(error=str(error))
