FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 OMP_THREAD_LIMIT=1 OPENBLAS_NUM_THREADS=1
WORKDIR /app
COPY requirements.txt .
RUN apt-get update && apt-get install -y --no-install-recommends nginx libgomp1 \
 && rm -rf /var/lib/apt/lists/* && pip install --no-cache-dir -r requirements.txt \
 && mkdir -p /state && chown 1000:1000 /state
COPY dist/ /app/quick/
COPY nginx.conf start.sh server.py rules.py recognize.py ./
RUN sed -i 's/\r$//' start.sh
USER 1000:1000
EXPOSE 8080
ENTRYPOINT ["/bin/bash","/app/start.sh"]
