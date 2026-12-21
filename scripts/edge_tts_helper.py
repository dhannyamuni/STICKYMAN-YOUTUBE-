#!/usr/bin/env python3
"""Generate MP3 speech and real word-level boundary timestamps via edge-tts."""

import asyncio
import json
import sys


async def synthesize(text: str, voice: str, rate: str, out_mp3: str) -> dict:
    import edge_tts  # noqa: PLC0415

    # edge-tts v7 accepts boundary="WordBoundary"; fall back cleanly for v6
    try:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, boundary="WordBoundary")
    except TypeError:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)

    word_timings = []
    audio_bytes = bytearray()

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

    with open(out_mp3, "wb") as f:
        f.write(audio_bytes)

    duration_sec = 0.0
    if word_timings:
        duration_sec = round(max(w["endSec"] for w in word_timings) + 0.35, 3)

    return {"ok": True, "wordTimings": word_timings, "durationSec": duration_sec}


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
