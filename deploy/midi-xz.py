#!/usr/bin/python3 -I
"""Receive the XDJ-XZ mixer controls through ALSA RawMIDI."""

import argparse
import json
from pathlib import Path
import re
import shutil
import signal
import subprocess


CONTROLS = {
    11: "Crossfader",
    17: "Fader CH 1", 18: "Fader CH 2", 19: "Fader CH 3", 20: "Fader CH 4",
    65: "Assegnazione CH 1", 66: "Assegnazione CH 2",
    67: "Assegnazione CH 3", 68: "Assegnazione CH 4",
}
ASSIGNMENTS = {0: "A", 64: "THRU", 127: "B"}


def mixer_messages(chunks):
    mixer_status = False
    controller = None
    for chunk in chunks:
        for byte in chunk:
            if byte >= 0xf8:
                continue
            if byte >= 0x80:
                # MIDI Control Change on the XDJ-XZ mixer channel (5).
                mixer_status = byte == 0xb4
                controller = None
            elif mixer_status:
                if controller is None:
                    controller = byte
                else:
                    if controller in CONTROLS:
                        yield controller, byte
                    controller = None


def interrupt(_signum, _frame):
    raise KeyboardInterrupt


def stop(stream):
    """Close amidi so the ALSA input port is released for the next reader."""
    if stream.poll() is None:
        stream.terminate()
        try:
            stream.wait(timeout=2)
        except subprocess.TimeoutExpired:
            stream.kill()


def main():
    parser = argparse.ArgumentParser(description="Legge fader e crossfader della XDJ-XZ via USB MIDI.")
    options = parser.add_mutually_exclusive_group(required=True)
    options.add_argument("--list", action="store_true", help="Elenca le porte ALSA MIDI")
    options.add_argument("--port", help="Porta ALSA hardware, per esempio hw:2,0,0")
    parser.add_argument("--json", action="store_true", help="Emette un evento JSON per controllo")
    args = parser.parse_args()
    amidi = shutil.which("amidi")
    if not amidi:
        parser.exit(1, "Installa alsa-utils sul Raspberry Pi per usare amidi.\n")
    if args.list:
        if not any(Path("/dev/snd").glob("midiC*D*")):
            parser.exit(1, "Nessuna porta RawMIDI rilevata. Controlla il cavo USB-B e l’elenco lsusb.\n")
        return subprocess.run([amidi, "-l"], check=False).returncode
    if not re.fullmatch(r"hw:[a-zA-Z0-9_]+,[0-9]+(?:,[0-9]+)?", args.port):
        parser.error("Seleziona una porta hardware mostrata da --list.")

    # The server stops the reader with SIGTERM: treat it like Ctrl+C so amidi is closed too.
    signal.signal(signal.SIGTERM, interrupt)
    signal.signal(signal.SIGHUP, interrupt)
    # -r opens only the MIDI input. /dev/stdout carries received bytes to the pipe.
    with subprocess.Popen([amidi, "-p", args.port, "-r", "/dev/stdout"],
                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE) as stream:
        try:
            if not args.json:
                print(f"Ascolto su {args.port}. Muovi i fader della XDJ-XZ. Ctrl+C per uscire.", flush=True)
            for controller, value in mixer_messages(iter(lambda: stream.stdout.read1(256), b"")):
                if args.json:
                    print(json.dumps({"controller": controller, "value": value}), flush=True)
                    continue
                label = CONTROLS[controller]
                result = ASSIGNMENTS.get(value, f"valore {value}") if controller >= 65 else f"{value}/127"
                print(f"{label} · {result}", flush=True)
        except KeyboardInterrupt:
            return 0
        except BrokenPipeError:
            return 0
        finally:
            stop(stream)
        code = stream.wait()
        if not code and not args.json:
            print("Ingresso MIDI chiuso.", flush=True)
        return code


if __name__ == "__main__":
    raise SystemExit(main())
