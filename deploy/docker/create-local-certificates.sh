#!/bin/sh
set -eu
if [ -f /trust/ca.pem ] && [ -f /postgres/server.key ] && [ -f /redis/server.key ]; then
  exit 0
fi
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj '/CN=Ecards Docker Local CA' \
  -keyout /tmp/ca.key -out /trust/ca.pem >/dev/null 2>&1
for service in postgres redis; do
  openssl req -newkey rsa:2048 -nodes -subj "/CN=$service" \
    -keyout "/$service/server.key" -out "/tmp/$service.csr" >/dev/null 2>&1
  printf 'subjectAltName=DNS:%s,DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' "$service" > /tmp/extensions
  openssl x509 -req -in "/tmp/$service.csr" -CA /trust/ca.pem -CAkey /tmp/ca.key \
    -CAcreateserial -days 365 -extfile /tmp/extensions -out "/$service/server.crt" >/dev/null 2>&1
  chown 999:999 "/$service/server.key" "/$service/server.crt"
  chmod 600 "/$service/server.key"
  chmod 644 "/$service/server.crt"
done
chmod 644 /trust/ca.pem
rm -f /tmp/ca.key /tmp/*.csr /tmp/extensions /trust/ca.srl
