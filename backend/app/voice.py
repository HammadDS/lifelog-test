"""Voice notes to text with a self-hosted Whisper (faster-whisper on the CPU). The audio is never stored."""

import io
from functools import cache

import av
from faster_whisper import WhisperModel

from app import config

MAX_SECONDS = 150  # the browser stops recording at two minutes


class Unusable(Exception):
    """Not audio Whisper can read, or longer than a voice note."""


@cache
def _model() -> WhisperModel:
    # ponytail: one in-process model on the API box; move to its own speech service when voice load slows chat down
    return WhisperModel(config.WHISPER_MODEL, device="cpu", compute_type="int8")


def transcribe(audio: bytes) -> str:
    try:
        segments, info = _model().transcribe(io.BytesIO(audio), vad_filter=True)  # decodes now, transcribes lazily
    except av.error.FFmpegError as e:
        raise Unusable from e
    if info.duration > MAX_SECONDS:
        raise Unusable
    return " ".join(s.text.strip() for s in segments).strip()
