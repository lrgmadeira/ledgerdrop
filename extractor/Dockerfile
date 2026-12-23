FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN install -d -o app -g app -m 700 /var/lib/ledgerdrop/budget
WORKDIR /app
RUN useradd -u 1000 -M app && install -d -o app -g app -m 700 /var/lib/ledgerdrop/jobs
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY scripts ./scripts
USER app
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000","--workers","2","--no-access-log"]
