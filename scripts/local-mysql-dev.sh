#!/usr/bin/env bash
# Dựng MySQL tạm + TLS + .env.local trong tmp/ để test local (xoá tmp/ sau khi xong).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$PWD
TMP=$REPO/tmp
SOCK=$TMP/mysql.sock

rm -rf "$TMP"
mkdir -p "$TMP/mysql-data" "$TMP/tls"

# AppArmor chỉ cho mysqld ở /var/lib/mysql -> copy binary ra tmp là chạy unconfined.
cp /usr/sbin/mysqld "$TMP/mysqld-bin"
chmod +x "$TMP/mysqld-bin"
"$TMP/mysqld-bin" --no-defaults --initialize-insecure --datadir="$TMP/mysql-data" --log-error="$TMP/mysql-init.err"

cd "$TMP/tls"
openssl req -x509 -newkey rsa:2048 -days 2 -nodes -keyout ca-key.pem -out ca.pem \
  -subj "/CN=vstep-local-ca" -addext "basicConstraints=critical,CA:TRUE" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout server-key.pem -out server.csr -subj "/CN=127.0.0.1" 2>/dev/null
printf 'subjectAltName=IP:127.0.0.1,DNS:localhost\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' > ext.cnf
openssl x509 -req -in server.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial \
  -out server-cert.pem -days 2 -extfile ext.cnf 2>/dev/null
chmod 600 ./*-key.pem

cd "$REPO"
"$TMP/mysqld-bin" --no-defaults --datadir="$TMP/mysql-data" --socket="$SOCK" --port=3307 \
  --pid-file="$TMP/mysql.pid" --log-error="$TMP/mysql.err" --mysqlx=OFF --bind-address=127.0.0.1 \
  --ssl-ca="$TMP/tls/ca.pem" --ssl-cert="$TMP/tls/server-cert.pem" --ssl-key="$TMP/tls/server-key.pem" &

for i in $(seq 1 30); do [ -S "$SOCK" ] && break; sleep 1; done
mysql --socket="$SOCK" -uroot -e "CREATE DATABASE IF NOT EXISTS vstep CHARACTER SET utf8mb4;"
mysql --socket="$SOCK" -uroot -e "CREATE USER IF NOT EXISTS 'app'@'%' IDENTIFIED BY 'testpass'; GRANT ALL ON vstep.* TO 'app'@'%';"

python3 - <<'PY'
import os
ca = open(os.path.join('tmp/tls/ca.pem')).read().strip().replace('\\', '\\\\').replace('\n', '\\n')
env = f'''MYSQL_URL=mysql://app:testpass@127.0.0.1:3307/vstep
MYSQL_CA_CERT="{ca}"
AUTH_SECRET=local-test-secret-abcdefghijklmnopqrstuvwxyz-123
ADMIN_EMAIL=admin@local.test
ADMIN_PASSWORD=ChangeMe123!
COOKIE_SECURE=false
'''
open('.env.local', 'w').write(env)
PY

npm run db:migrate
echo "READY: mysql on 127.0.0.1:3307, socket $SOCK"
