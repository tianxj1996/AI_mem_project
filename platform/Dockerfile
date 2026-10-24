FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HARNESS_DATA_DIR=/data
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
RUN pip install --no-cache-dir '.[postgres,temporal]' && useradd -u 10001 -m harness && mkdir /data && chown harness:harness /data
USER harness
EXPOSE 8765
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/health', timeout=3)"
CMD ["engineering-harness", "serve", "--host", "0.0.0.0", "--port", "8765"]
