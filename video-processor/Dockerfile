FROM python:3.11-slim

# Optional CPU-only Docker container for video-processor/.
# Primary local Windows execution uses Python .venv + native FFmpeg and does not require Docker.
# Note: Piper neural TTS binaries/.onnx voices remain optional and can be mounted into
# /app/models/piper (via PIPER_EXECUTABLE_PATH / PIPER_MODELS_DIR); eSpeak NG works out of the box.

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080 \
    TEMP_DIR=/tmp/ai-studio-video-processor \
    HF_HOME=/app/.cache/huggingface \
    WHISPER_MODEL_SIZE=small \
    WHISPER_DEVICE=cpu \
    WHISPER_COMPUTE_TYPE=int8 \
    WHISPER_LOCAL_FILES_ONLY=true \
    PIPER_MODELS_DIR=/app/models/piper

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      ffmpeg \
      espeak-ng \
      fontconfig \
      fonts-noto-core \
      fonts-dejavu-core \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 10001 --shell /bin/sh appuser

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

RUN mkdir -p /tmp/ai-studio-video-processor /app/.cache/huggingface /app/models/piper \
    && chown -R appuser:appuser /app /tmp/ai-studio-video-processor \
    && chmod 1777 /tmp/ai-studio-video-processor

USER appuser

# Optional offline Whisper weight baking (keeps default image small when empty).
# Build with `--build-arg PRECACHE_WHISPER_MODEL=small` or mount a persistent HF_HOME volume.
ARG PRECACHE_WHISPER_MODEL=""
RUN if [ -n "$PRECACHE_WHISPER_MODEL" ]; then \
      python -c "from faster_whisper import WhisperModel; WhisperModel('$PRECACHE_WHISPER_MODEL', device='cpu', compute_type='int8')"; \
    fi

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["python", "-c", "import os, sys, urllib.request; port = os.environ.get('PORT', '8080'); sys.exit(0 if urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=4).status == 200 else 1)"]

STOPSIGNAL SIGTERM

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --timeout-graceful-shutdown 15"]
