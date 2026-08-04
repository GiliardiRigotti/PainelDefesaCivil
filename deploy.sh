#!/bin/bash
set -e

echo "=== Deploy Defesa Civil ==="

docker compose up --build -d

echo ""
echo "Painel rodando em http://<ip-do-servidor>:8888/admin"
echo ""
echo "Logs:    docker compose logs -f app"
echo "Status:  docker compose ps"
echo ""
echo "HTTPS: o TLS deve terminar no proxy do host (a stack publica HTTP na 8888)."
echo "Ao ativar HTTPS na frente, ajuste X-Forwarded-Proto em apache/conf/defesacivil.conf"
echo "e rode: docker compose restart apache"
