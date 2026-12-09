#!/usr/bin/env bash
# CloudOps Management EC2 installer. Run as root: sudo bash install_management.sh
set -Eeuo pipefail
umask 077

readonly MANAGEMENT_IP="172.31.12.154"
readonly DEPLOY_ROOT="/var/tmp/cloudops_deployments"
readonly SERVICE="cloudops-telemetry.service"
readonly UNIT="/etc/systemd/system/${SERVICE}"
readonly AGENT="/opt/cloudops/bin/telemetry_agent.py"
readonly ENV_FILE="/etc/cloudops/telemetry.env"
readonly CA_KEY="/etc/cloudops/ca/cloudops_ca.key"
readonly CA_CERT="/etc/cloudops/ca/cloudops_ca.crt"
readonly SERVER_KEY="/etc/cloudops/certs/telemetry_agent.key"
readonly SERVER_CERT="/etc/cloudops/certs/telemetry_agent.crt"
readonly SERVER_CSR="/etc/cloudops/certs/telemetry_agent.csr"
readonly CA_SERIAL="/etc/cloudops/ca/cloudops_ca.srl"

fail() { echo "ERROR: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || fail "Run with sudo."
[[ -f /etc/os-release ]] || fail "Cannot identify operating system."
. /etc/os-release
[[ ${ID:-} == ubuntu && ${VERSION_ID:-} == 24.04 ]] || fail "This installer supports Ubuntu 24.04 only."
for cmd in python3 openssl curl systemctl ss runuser getent install sha256sum flock; do command -v "$cmd" >/dev/null || fail "Missing dependency: $cmd"; done
for f in /tmp/telemetry_agent.py /tmp/cloudops-telemetry.service /tmp/rollback_commands.sh; do [[ -f "$f" && ! -L "$f" ]] || fail "Missing or unsafe staged file: $f"; done
python3 -m py_compile /tmp/telemetry_agent.py
bash -n /tmp/rollback_commands.sh
[[ -r /usr/local/nagios/var/status.dat ]] || fail "Nagios status file is missing or unreadable."
getent group nagios >/dev/null || fail "Required nagios group does not exist."
runuser -u nagios -- test -r /usr/local/nagios/var/status.dat || fail "Nagios user cannot read status.dat."

# Refuse partial TLS pairs before creating a deployment record or changing the host.
for pair in "$CA_KEY:$CA_CERT" "$SERVER_KEY:$SERVER_CERT"; do
  key=${pair%%:*}; cert=${pair#*:}
  [[ ! -L "$key" && ! -L "$cert" ]] || fail "TLS paths must not be symlinks: $key / $cert"
  if [[ -e "$key" && ! -e "$cert" ]] || [[ ! -e "$key" && -e "$cert" ]]; then
    fail "Incomplete existing TLS pair; refusing to overwrite either file: $key / $cert"
  fi
done

mkdir -p "$DEPLOY_ROOT"
exec 9>"$DEPLOY_ROOT/.install.lock"
flock -n 9 || fail "Another CloudOps deployment is running."
DEPLOY_ID="$(date -u +%Y%m%dT%H%M%SZ)-$(python3 -c 'import secrets; print(secrets.token_hex(8))')"
DEPLOY_DIR="$DEPLOY_ROOT/$DEPLOY_ID"
mkdir -m 0700 "$DEPLOY_DIR" || fail "Could not create unique deployment directory."
MANIFEST="$DEPLOY_DIR/manifest.json"

# Snapshot every file and directory the installer may create or replace. The helper
# writes the manifest atomically and refuses to overwrite an existing manifest.
python3 - "$DEPLOY_ID" "$DEPLOY_DIR" "$MANIFEST" <<'PY'
import os, sys, json, shutil, hashlib, pwd, grp, subprocess, tempfile, datetime
id_, d, manifest = sys.argv[1:]
if os.path.exists(manifest): raise SystemExit('Manifest already exists; refusing overwrite')
files = [
 '/opt/cloudops/bin/telemetry_agent.py', '/etc/cloudops/telemetry.env',
 '/etc/systemd/system/cloudops-telemetry.service',
 '/etc/cloudops/ca/cloudops_ca.key', '/etc/cloudops/ca/cloudops_ca.crt',
 '/etc/cloudops/ca/cloudops_ca.srl', '/etc/cloudops/certs/telemetry_agent.key',
 '/etc/cloudops/certs/telemetry_agent.crt', '/etc/cloudops/certs/telemetry_agent.csr']
dirs = ['/opt/cloudops','/opt/cloudops/bin','/etc/cloudops','/etc/cloudops/ca','/etc/cloudops/certs']
resources=[]
def digest(p):
 h=hashlib.sha256()
 with open(p,'rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''): h.update(b)
 return h.hexdigest()
for p in files:
 if os.path.islink(p): raise SystemExit(f'Refusing symlink managed file: {p}')
 exists=os.path.isfile(p)
 entry={'kind':'file','path':p,'existed':exists,'backup':None,'mode':None,'uid':None,'gid':None,'sha256':None}
 if exists:
  st=os.stat(p, follow_symlinks=False); backup=os.path.join(d,'backup-'+str(len(resources)))
  shutil.copy2(p,backup,follow_symlinks=False)
  os.chmod(backup,0o600); entry.update(backup=backup,mode=st.st_mode & 0o7777,uid=st.st_uid,gid=st.st_gid,sha256=digest(backup))
 resources.append(entry)
for p in dirs:
 if os.path.islink(p): raise SystemExit(f'Refusing symlink managed directory: {p}')
 exists=os.path.isdir(p); entry={'kind':'directory','path':p,'existed':exists,'mode':None,'uid':None,'gid':None}
 if exists:
  st=os.stat(p,follow_symlinks=False); entry.update(mode=st.st_mode & 0o7777,uid=st.st_uid,gid=st.st_gid)
 resources.append(entry)
def cmd(*a): return subprocess.run(a,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True).stdout.strip()
try: pwd.getpwnam('cloudops-telemetry'); user_exists=True
except KeyError: user_exists=False
try: grp.getgrnam('cloudops-telemetry'); group_exists=True
except KeyError: group_exists=False
try: nagios_members=grp.getgrnam('nagios').gr_mem
except KeyError: nagios_members=[]
service='cloudops-telemetry.service'
enabled=cmd('systemctl','is-enabled',service) or 'not-found'
active=cmd('systemctl','is-active',service) or 'inactive'
obj={'schema_version':1,'deployment_id':id_,'created_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'state':'installing','resources':resources,'identity':{'user_existed':user_exists,'group_existed':group_exists,'nagios_membership_existed': 'cloudops-telemetry' in nagios_members,'user_created':False,'group_created':False,'nagios_membership_changed':False},'service_state':{'enabled':enabled,'active':active}}
fd,tmp=tempfile.mkstemp(prefix='.manifest-',dir=d)
try:
 with os.fdopen(fd,'w') as f: json.dump(obj,f,indent=2); f.flush(); os.fsync(f.fileno())
 os.chmod(tmp,0o600); os.replace(tmp,manifest)
 dirfd=os.open(d,os.O_DIRECTORY); os.fsync(dirfd); os.close(dirfd)
except Exception:
 try: os.unlink(tmp)
 except OSError: pass
 raise
PY
python3 - "$MANIFEST" <<'PY'
import json,sys
x=json.load(open(sys.argv[1])); s=x['service_state']
if s['enabled'] not in ('enabled','disabled','not-found') or s['active'] not in ('active','inactive','failed','unknown'):
 raise SystemExit('Unsupported pre-existing telemetry systemd state; no host changes made')
PY

# Any failure after snapshot invokes the exact deployment's rollback in recovery mode.
recovery() {
  rc=$?
  trap - EXIT ERR INT TERM
  if [[ $rc -ne 0 ]]; then
    echo "Installation failed (exit $rc); attempting deployment-specific recovery: $DEPLOY_ID" >&2
    if [[ -f /tmp/rollback_commands.sh ]]; then
      bash /tmp/rollback_commands.sh --deployment-id "$DEPLOY_ID" --failure-recovery || echo "CRITICAL: automatic recovery failed; preserve $DEPLOY_DIR and inspect it before retrying." >&2
    else
      echo "CRITICAL: rollback script unavailable; preserve $DEPLOY_DIR and inspect it before retrying." >&2
    fi
  fi
  exit "$rc"
}
trap recovery EXIT

# Create only missing directories with traversable root-owned permissions;
# existing directory ownership and mode are never changed.
ensure_dir() {
  local path=$1
  if [[ ! -e "$path" ]]; then mkdir -m 0755 "$path"; fi
  [[ -d "$path" && ! -L "$path" ]] || fail "Expected a real directory at $path"
}
for d in /opt/cloudops /opt/cloudops/bin /etc/cloudops /etc/cloudops/ca /etc/cloudops/certs; do ensure_dir "$d"; done
if ! getent group cloudops-telemetry >/dev/null; then groupadd --system cloudops-telemetry; fi
if ! id cloudops-telemetry >/dev/null 2>&1; then useradd --system --no-create-home --gid cloudops-telemetry --shell /usr/sbin/nologin cloudops-telemetry; fi
if ! id -nG cloudops-telemetry | tr ' ' '\n' | grep -qx nagios; then usermod -aG nagios cloudops-telemetry; fi
python3 - "$MANIFEST" <<'PY'
import json,sys,os,tempfile
p=sys.argv[1]; x=json.load(open(p)); i=x['identity']
i['user_created']=not i['user_existed']; i['group_created']=not i['group_existed']; i['nagios_membership_changed']=not i['nagios_membership_existed']
fd,t=tempfile.mkstemp(prefix='.manifest-',dir=os.path.dirname(p))
with os.fdopen(fd,'w') as f: json.dump(x,f,indent=2); f.flush(); os.fsync(f.fileno())
os.chmod(t,0o600); os.replace(t,p)
PY

# Preserve an existing API token; create a random token only when no env file exists.
if [[ ! -e "$ENV_FILE" ]]; then
  token=$(openssl rand -hex 32)
  tmp="$ENV_FILE.tmp.$$"
  cat > "$tmp" <<EOF_ENV
TELEMETRY_BIND_HOST=$MANAGEMENT_IP
TELEMETRY_BIND_PORT=9090
NAGIOS_STATUS_PATH=/usr/local/nagios/var/status.dat
TELEMETRY_API_KEY=$token
TELEMETRY_TLS_CERT=$SERVER_CERT
TELEMETRY_TLS_KEY=$SERVER_KEY
EOF_ENV
  install -o root -g cloudops-telemetry -m 0640 "$tmp" "$ENV_FILE"
  rm -f "$tmp"
fi
# Validate env file without printing secrets.
python3 - "$ENV_FILE" <<'PY'
import sys
vals={}
for line in open(sys.argv[1]):
 line=line.strip()
 if line and not line.startswith('#') and '=' in line:
  k,v=line.split('=',1)
  if k in vals: raise SystemExit('Duplicate environment key: '+k)
  vals[k]=v
if len(vals.get('TELEMETRY_API_KEY','')) < 32: raise SystemExit('TELEMETRY_API_KEY must be at least 32 characters')
if vals.get('TELEMETRY_BIND_HOST') != '172.31.12.154' or vals.get('TELEMETRY_BIND_PORT') != '9090': raise SystemExit('Unexpected telemetry bind configuration')
if vals.get('NAGIOS_STATUS_PATH') != '/usr/local/nagios/var/status.dat': raise SystemExit('Unexpected Nagios status path')
if vals.get('TELEMETRY_TLS_CERT') != '/etc/cloudops/certs/telemetry_agent.crt' or vals.get('TELEMETRY_TLS_KEY') != '/etc/cloudops/certs/telemetry_agent.key': raise SystemExit('Unexpected TLS paths')
PY
chown root:cloudops-telemetry "$ENV_FILE"; chmod 0640 "$ENV_FILE"

# CA pair: generate only when both are absent; otherwise preserve and validate.
if [[ ! -e "$CA_KEY" && ! -e "$CA_CERT" ]]; then
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -out "$CA_KEY"
  openssl req -x509 -new -key "$CA_KEY" -sha256 -days 1825 -subj '/O=CloudOps/OU=Telemetry CA/CN=CloudOps Telemetry Root CA' -out "$CA_CERT"
fi
openssl x509 -in "$CA_CERT" -noout >/dev/null
openssl x509 -in "$CA_CERT" -checkend 0 -noout >/dev/null
openssl verify -CAfile "$CA_CERT" "$CA_CERT" >/dev/null
ca_pub=$(mktemp); ca_cert_pub=$(mktemp)
openssl pkey -in "$CA_KEY" -pubout -out "$ca_pub"
openssl x509 -in "$CA_CERT" -pubkey -noout -out "$ca_cert_pub"
cmp -s "$ca_pub" "$ca_cert_pub" || fail 'CA key and certificate do not match'
rm -f "$ca_pub" "$ca_cert_pub"
chown root:root "$CA_KEY"; chmod 0400 "$CA_KEY"

# Server pair: generate only when both are absent; otherwise preserve and validate.
if [[ ! -e "$SERVER_KEY" && ! -e "$SERVER_CERT" ]]; then
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$SERVER_KEY"
  openssl req -new -key "$SERVER_KEY" -subj "/O=CloudOps/OU=Telemetry/CN=$MANAGEMENT_IP" -out "$SERVER_CSR"
  ext=$(mktemp)
  printf '[v3_req]\nsubjectAltName=IP:%s\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature,keyEncipherment\n' "$MANAGEMENT_IP" > "$ext"
  openssl x509 -req -in "$SERVER_CSR" -CA "$CA_CERT" -CAkey "$CA_KEY" -CAcreateserial -out "$SERVER_CERT" -days 730 -sha256 -extensions v3_req -extfile "$ext"
  rm -f "$ext"
fi
openssl x509 -in "$SERVER_CERT" -noout >/dev/null
openssl x509 -in "$SERVER_CERT" -checkend 0 -noout >/dev/null
openssl verify -CAfile "$CA_CERT" -purpose sslserver -verify_ip "$MANAGEMENT_IP" "$SERVER_CERT" >/dev/null
openssl x509 -in "$SERVER_CERT" -noout -ext subjectAltName | grep -Fq "IP Address:$MANAGEMENT_IP" || fail 'Server certificate SAN is incorrect'
server_pub=$(mktemp); server_cert_pub=$(mktemp)
openssl pkey -in "$SERVER_KEY" -pubout -out "$server_pub"
openssl x509 -in "$SERVER_CERT" -pubkey -noout -out "$server_cert_pub"
cmp -s "$server_pub" "$server_cert_pub" || fail 'Server key and certificate do not match'
rm -f "$server_pub" "$server_cert_pub"
chown root:cloudops-telemetry "$SERVER_KEY"; chmod 0640 "$SERVER_KEY"
chown root:root "$CA_CERT"; chmod 0644 "$CA_CERT"
chown root:cloudops-telemetry "$SERVER_CERT"; chmod 0644 "$SERVER_CERT"

# Install application and unit atomically.
install -o root -g cloudops-telemetry -m 0750 /tmp/telemetry_agent.py "$AGENT.tmp.$$"
mv -f "$AGENT.tmp.$$" "$AGENT"
install -o root -g root -m 0644 /tmp/cloudops-telemetry.service "$UNIT.tmp.$$"
mv -f "$UNIT.tmp.$$" "$UNIT"
systemctl daemon-reload
systemctl enable "$SERVICE"
systemctl restart "$SERVICE"

# Runtime checks: exact listener, identity, permissions, TLS chain and HTTP status codes.
systemctl is-active --quiet "$SERVICE"
pid=$(systemctl show -p MainPID --value "$SERVICE")
[[ "$pid" =~ ^[1-9][0-9]*$ ]]
[[ $(ps -o user= -p "$pid" | xargs) == cloudops-telemetry ]]
listeners=$(ss -ltnH 'sport = :9090' | awk '{print $4}')
[[ "$listeners" == "$MANAGEMENT_IP:9090" ]] || fail "Unexpected port 9090 listener: ${listeners:-none}"
runuser -u cloudops-telemetry -- test -r "$ENV_FILE"
runuser -u cloudops-telemetry -- test -r "$SERVER_CERT"
runuser -u cloudops-telemetry -- test -r "$SERVER_KEY"
runuser -u cloudops-telemetry -- test -r /usr/local/nagios/var/status.dat
if runuser -u cloudops-telemetry -- test -r "$CA_KEY"; then fail 'Telemetry user can read CA private key'; fi
curl --fail --silent --show-error --cacert "$CA_CERT" "https://$MANAGEMENT_IP:9090/health" >/dev/null
health_code=$(curl --silent --output /dev/null --write-out '%{http_code}' --cacert "$CA_CERT" "https://$MANAGEMENT_IP:9090/health")
[[ "$health_code" == 200 ]] || fail "/health returned $health_code"
api_key=$(awk -F= '$1=="TELEMETRY_API_KEY" {print substr($0,index($0,"=")+1)}' "$ENV_FILE")
auth_code=$(curl --silent --output /dev/null --write-out '%{http_code}' --cacert "$CA_CERT" -H "Authorization: Bearer $api_key" "https://$MANAGEMENT_IP:9090/nagios/status")
unauth_code=$(curl --silent --output /dev/null --write-out '%{http_code}' --cacert "$CA_CERT" "https://$MANAGEMENT_IP:9090/nagios/status")
post_code=$(curl --silent --output /dev/null --write-out '%{http_code}' --cacert "$CA_CERT" -X POST -H "Authorization: Bearer $api_key" "https://$MANAGEMENT_IP:9090/nagios/status")
unset api_key
[[ "$auth_code" == 200 && "$unauth_code" == 401 && "$post_code" == 405 ]] || fail "Unexpected HTTP codes: authenticated=$auth_code unauthenticated=$unauth_code POST=$post_code"

# Record installed hashes and mark transaction committed.
python3 - "$MANIFEST" <<'PY'
import json,sys,os,hashlib,tempfile
p=sys.argv[1]; obj=json.load(open(p))
for r in obj['resources']:
 if r['kind']=='file' and os.path.isfile(r['path']):
  h=hashlib.sha256(open(r['path'],'rb').read()).hexdigest(); r['installed_sha256']=h
obj['state']='installed'
fd,tmp=tempfile.mkstemp(prefix='.manifest-',dir=os.path.dirname(p))
with os.fdopen(fd,'w') as f: json.dump(obj,f,indent=2); f.flush(); os.fsync(f.fileno())
os.chmod(tmp,0o600); os.replace(tmp,p)
PY
trap - EXIT ERR INT TERM
echo "CloudOps telemetry installation verified."
echo "DEPLOYMENT_ID=$DEPLOY_ID"
echo "Backup manifest: $MANIFEST"
echo "Transfer ONLY $CA_CERT (public certificate) to Application EC2; never transfer $CA_KEY."
