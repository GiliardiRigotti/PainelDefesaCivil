FROM httpd:2.4-alpine

# A imagem oficial vem com os modulos de proxy comentados no httpd.conf.
# O grep depois do sed falha o build se algum modulo nao existir na imagem.
RUN set -eux; \
    conf=/usr/local/apache2/conf/httpd.conf; \
    for m in proxy proxy_http proxy_wstunnel rewrite headers deflate; do \
      sed -i "s|^#LoadModule ${m}_module |LoadModule ${m}_module |" "$conf"; \
      grep -q "^LoadModule ${m}_module " "$conf"; \
    done; \
    printf '\nIncludeOptional conf/extra/defesacivil.conf\n' >> "$conf"
