#!/bin/bash
set -e

echo "=== Deploy Defesa Civil ==="

docker compose up --build -d

echo ""
echo "App rodando em http://defesacivil.837code.com/admin"
echo ""
echo "--- Para habilitar HTTPS (apenas na primeira vez) ---"
echo ""
echo "1. Obter certificado SSL:"
echo "   docker compose run --rm certbot certonly \\"
echo "     --webroot -w /var/www/certbot \\"
echo "     -d defesacivil.837code.com \\"
echo "     --email giliardi.oliveira@gmail.com \\"
echo "     --agree-tos --no-eff-email"
echo ""
echo "2. Ativar config HTTPS:"
echo "   cp nginx/conf.d/ssl.conf nginx/conf.d/default.conf"
echo "   docker compose restart nginx"
echo ""
echo "3. Auto-renovacao (adicionar no crontab):"
echo "   0 3 * * * cd /opt/defesa && docker compose run --rm certbot renew && docker compose restart nginx"
