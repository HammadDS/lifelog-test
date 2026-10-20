"""Voice notes to text with a self-hosted Whisper (faster-whisper on the CPU). The audio is never stored."""

import io
from functools import cache

import av
import numpy as np
from faster_whisper import WhisperModel

from app import config

MAX_SECONDS = 75  # the browser stops recording at one minute


class Unusable(Exception):
    """Not audio Whisper can read, or longer than a voice note."""


@cache
def _model() -> WhisperModel:
    # ponytail: one in-process model on the API box; move to its own speech service when voice load slows chat down
    return WhisperModel(config.WHISPER_MODEL, device="cpu", compute_type="int8")


def _decode(audio: bytes) -> np.ndarray:
    """16 kHz mono samples, as Whisper takes them. Decoded here so a long file is refused after MAX_SECONDS of it rather
    than after all of it (5 MB at a low bitrate holds hours); the header can't say, browser recordings often lack a
    duration."""
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    chunks, seconds = [], 0.0
    with av.open(io.BytesIO(audio), metadata_errors="ignore") as container:
        try:
            for frame in container.decode(audio=0):
                seconds += frame.samples / frame.sample_rate
                if seconds > MAX_SECONDS:
                    raise Unusable
                chunks += [f.to_ndarray().ravel() for f in resampler.resample(frame)]
        except av.error.InvalidDataError:
            pass  # a damaged end (an interrupted recording): keep what came before, as faster-whisper does
    chunks += [f.to_ndarray().ravel() for f in resampler.resample(None)]
    if not chunks:
        raise Unusable
    return np.concatenate(chunks).astype(np.float32) / 32768


def transcribe(audio: bytes) -> str:
    try:
        segments, _ = _model().transcribe(_decode(audio), vad_filter=True)  # transcribes lazily
    except (av.error.FFmpegError, IndexError) as e:  # IndexError: no audio stream in the file
        raise Unusable from e
    return " ".join(s.text.strip() for s in segments).strip()
