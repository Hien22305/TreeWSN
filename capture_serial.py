"""Record TreeWSN USB serial streams until Enter. No commands sent to boards."""
import csv
import json
from datetime import datetime
from pathlib import Path
from threading import Event, Thread
from zipfile import ZipFile, ZIP_DEFLATED

import serial
from serial.tools import list_ports

PORTS = {"gateway": "COM10", "node1": "COM12", "node2": "COM11", "node3": "COM8"}


def capture(name, port, log, stop):
    def record(kind, text):
        stamp = datetime.now().astimezone().isoformat(timespec="milliseconds")
        print(stamp, kind, text, file=log, flush=True)
        if kind == "PORT":
            print(f"{name} {port}: {text}")

    count = 0
    previous_error = None
    while not stop.is_set():
        try:
            with serial.Serial(port=None, baudrate=115200, timeout=0.25) as device:
                device.dtr = device.rts = False
                device.port = port
                device.open()
                previous_error = None
                record("PORT", f"OPEN {port}")
                pending = b""
                try:
                    while not stop.is_set():
                        chunk = device.read(device.in_waiting or 1)
                        if not chunk:
                            continue
                        lines = (pending + chunk).split(b"\n")
                        pending = lines.pop()
                        for line in lines:
                            record("RX", line.rstrip(b"\r").decode("utf-8", "replace"))
                            count += 1
                            if count == 1 or count % 100 == 0:
                                print(f"{name} {port}: {count} dong")
                finally:
                    if pending:
                        record("PARTIAL", pending.decode("utf-8", "replace"))
        except serial.SerialException as exc:
            if str(exc) != previous_error:
                previous_error = str(exc)
                print(f"CANH BAO: {name} khong ghi duoc {port}. Dang thu lai moi giay.")
                record("PORT", f"RETRY {port} {exc}")
            stop.wait(1)
    record("PORT", f"STOP {port} lines={count}")


def summarize(folder):
    received = {}
    snapshots = {}
    gateway_snapshots = {}
    missing = []
    for name in PORTS:
        rows = 0
        path = folder / f"{name}.log"
        if not path.exists():
            missing.append(name)
            continue
        with path.open(encoding="utf-8") as stream:
            for line in stream:
                _, sep, payload = line.partition(" RX ")
                if not sep:
                    continue
                rows += 1
                if name == "gateway" and payload.startswith("{"):
                    try:
                        msg = json.loads(payload)
                        if msg.get("type") == "sample":
                            key = (msg["id"], msg["session"])
                            received.setdefault(key, set()).add(msg["seq"])
                        elif msg.get("type") == "statistics":
                            key = (int(msg["id"]), int(msg["session"]))
                            counters = tuple(int(msg[k]) for k in
                                             ("queued", "sample_total", "ack_ok", "ack_timeout", "send_error",
                                              "skipped_samples", "ack_abort"))
                            gateway_snapshots.setdefault(key, [counters, counters])[1] = counters
                    except (ValueError, KeyError, TypeError, AttributeError):
                        continue
                elif payload.startswith("STATS "):
                    try:
                        stats = dict(pair.split("=", 1) for pair in payload.split()[1:])
                        key = (int(stats["id"]), int(stats["session"]))
                        counters = tuple(int(stats[k]) for k in
                                         ("queued", "sample_total", "ack_ok", "ack_timeout", "send_error",
                                          "skipped_samples", "ack_abort"))
                        if name != f"node{key[0]}":
                            continue
                    except (ValueError, KeyError):
                        continue
                    snapshots.setdefault(key, [counters, counters])[1] = counters
        if not rows:
            missing.append(name)
    for key, pair in gateway_snapshots.items():
        if key not in snapshots or snapshots[key][0] == snapshots[key][1]:
            snapshots[key] = pair
    if missing:
        print("KHONG CO DU LIEU:", ", ".join(missing))

    def percent(n, total):
        return round(100 * n / total, 2) if total else ""

    with (folder / "summary.csv").open("w", newline="", encoding="utf-8") as out:
        writer = csv.writer(out)
        writer.writerow(["id", "session", "received_full_log", "first_snapshot_seq_exclusive",
                         "last_snapshot_seq", "queued", "received_in_range", "pdr_pct",
                         "samples", "completeness_pct", "ack_ok", "ack_timeout", "ack_pct",
                         "send_error", "skipped_samples", "ack_abort"])
        for key in sorted(received.keys() | snapshots.keys()):
            seqs = received.get(key, set())
            row = [*key, len(seqs) if "gateway" not in missing else ""]
            if key not in snapshots:
                writer.writerow(row + [""] * 13)
                continue
            first, last = snapshots[key]
            queued, samples, ok, timeout, errors, skipped, aborted = [b - a for a, b in zip(first, last)]
            count = sum(first[0] < seq <= last[0] for seq in seqs)
            gw = "gateway" not in missing and samples > 0
            writer.writerow(row + [first[0], last[0], queued, count if gw else "",
                            percent(count, queued) if gw else "", samples,
                            percent(count, samples) if gw else "", ok, timeout,
                            percent(ok, ok + timeout + aborted), errors, skipped, aborted])


def main():
    folder = Path(__file__).resolve().parent / "logs" / datetime.now().strftime("TreeWSN_%Y%m%d_%H%M%S")
    folder.mkdir(parents=True)
    print(f"Thu muc: {folder}")
    print("Cong hien co:", ", ".join(p.device for p in list_ports.comports()) or "khong co")
    stop = Event()

    def worker(name, port):
        with (folder / f"{name}.log").open("w", encoding="utf-8") as log:
            capture(name, port, log, stop)

    threads = [Thread(target=worker, args=item) for item in PORTS.items()]
    for thread in threads:
        thread.start()
    print("Nhan ENTER de dung va tao ZIP. Khong dong cua so khi dang ghi.")
    try:
        input()
    except (EOFError, KeyboardInterrupt):
        pass
    stop.set()
    for thread in threads:
        thread.join()
    summarize(folder)
    archive = folder.with_suffix(".zip")
    with ZipFile(archive, "x", ZIP_DEFLATED) as bundle:
        for path in folder.glob("*.log"):
            bundle.write(path, path.name)
        bundle.write(folder / "summary.csv", "summary.csv")
    print(f"File gui di: {archive}")


if __name__ == "__main__":
    main()
