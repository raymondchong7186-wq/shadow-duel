FROM python:3.13-slim

WORKDIR /app
COPY . /app

ENV PORT=7860
EXPOSE 7860

CMD ["sh", "-c", "python server.py --port ${PORT:-7860}"]
