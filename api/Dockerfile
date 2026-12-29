FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
COPY requirements.lock .
RUN pip install --no-cache-dir -r requirements.lock && useradd -m market && mkdir /uploads && chown market /uploads
COPY . .
USER market
CMD ["sh","-ec","alembic upgrade head; if [ \"$APP_ENV\" = demo ]; then python seed.py; fi; exec uvicorn main:app --host 0.0.0.0 --port 8000 --ws-max-size 4096 --no-access-log"]
