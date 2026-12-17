FROM mayswind/ezbookkeeping:2.2.0 AS official
FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 OMP_THREAD_LIMIT=1 OPENBLAS_NUM_THREADS=1
WORKDIR /app
COPY requirements.txt .
RUN apt-get update && apt-get install -y --no-install-recommends nginx libgomp1 \
 && rm -rf /var/lib/apt/lists/* && pip install --no-cache-dir -r requirements.txt \
 && mkdir -p /state && chown 1000:1000 /state
COPY --from=official --chown=1000:1000 /ezbookkeeping/ /ezbookkeeping/
COPY nginx.conf start.sh server.py rules.py recognize.py healthcheck.py ./
RUN sed -i 's/\r$//' start.sh \
 && sed 's|http://ezbookkeeping:8080|http://127.0.0.1:8090|' nginx.conf > combined.conf \
 && grep -q '127.0.0.1:8090' combined.conf
COPY dist/ /app/quick/
USER 1000:1000
RUN /ezbookkeeping/ezbookkeeping --version
EXPOSE 8080
ENTRYPOINT ["/bin/bash","/app/start.sh"]
