#!/usr/bin/env python3
"""Generate MP3 speech and real word-level boundary timestamps via edge-tts."""

import asyncio
import json
import os
import sys

MIN_VALID_MP3_BYTES = 100
ATTEMPT_TIMEOUT_SEC = 25.0
MAX_ATTEMPTS = 3


async def synthesize_once(text: str, voice: str, rate: str, out_mp3: str) -> dict:
    import edge_tts  # noqa: PLC0415

    # edge-tts v7 accepts boundary="WordBoundary"; fall back cleanly for v6
    try:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, boundary="WordBoundary")
    except TypeError:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)

    word_timings = []
    audio_bytes = bytearray()

    async def _stream() -> None:
        async for chunk in communicate.stream():
            ctype = chunk.get("type")
            if ctype == "audio":
                audio_bytes.extend(chunk.get("data", b""))
            elif ctype == "WordBoundary":
                # offset & duration are in 100-nanosecond ticks
                offset_sec = float(chunk.get("offset", 0)) / 10_000_000.0
                dur_sec = float(chunk.get("duration", 0)) / 10_000_000.0
                word = str(chunk.get("text", "")).strip()
                if word:
                    word_timings.append(
                        {
                            "word": word,
                            "startSec": round(offset_sec, 3),
                            "endSec": round(offset_sec + max(0.05, dur_sec), 3),
                        }
                    )

    await asyncio.wait_for(_stream(), timeout=ATTEMPT_TIMEOUT_SEC)

    if len(audio_bytes) < MIN_VALID_MP3_BYTES:
        raise RuntimeError(f"edge-tts returned empty audio output ({len(audio_bytes)} bytes).")

    tmp_path = f"{out_mp3}.tmp"
    try:
        with open(tmp_path, "wb") as f:
            f.write(audio_bytes)
        if os.path.getsize(tmp_path) < MIN_VALID_MP3_BYTES:
            raise RuntimeError("Written MP3 file is empty.")
        os.replace(tmp_path, out_mp3)
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
        raise

    duration_sec = 0.0
    if word_timings:
        duration_sec = round(max(w["endSec"] for w in word_timings) + 0.35, 3)

    return {"ok": True, "wordTimings": word_timings, "durationSec": duration_sec, "sizeBytes": len(audio_bytes)}


async def synthesize(text: str, voice: str, rate: str, out_mp3: str) -> dict:
    last_exc: Exception | None = None
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            return await synthesize_once(text, voice, rate, out_mp3)
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if os.path.exists(out_mp3) and os.path.getsize(out_mp3) < MIN_VALID_MP3_BYTES:
                try:
                    os.unlink(out_mp3)
                except OSError:
                    pass
            if attempt >= MAX_ATTEMPTS:
                break
            msg = str(exc)
            is_rate_limit = "429" in msg or "rate" in msg.lower()
            delay_sec = min(12.0, 2.0 * (2 ** (attempt - 1))) if is_rate_limit else 1.0 * attempt
            await asyncio.sleep(delay_sec)
    raise RuntimeError(f"edge-tts failed for voice '{voice}' after {MAX_ATTEMPTS} attempts: {last_exc}")


def main() -> int:
    try:
        payload = json.loads(sys.stdin.read())
        text = str(payload.get("text", "")).strip()
        voice = str(payload.get("voice", "en-US-AndrewNeural")).strip()
        rate = str(payload.get("rate", "+0%")).strip()
        out_mp3 = str(payload.get("outMp3", "")).strip()

        if not text or not out_mp3:
            print(json.dumps({"ok": False, "error": "Missing narration text or output path."}))
            return 1

        result = asyncio.run(synthesize(text, voice, rate, out_mp3))
        print(json.dumps(result))
        return 0
    except Exception as exc:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
