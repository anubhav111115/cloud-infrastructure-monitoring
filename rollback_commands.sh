#!/usr/bin/env bash
# Exact-deployment rollback. Run: sudo bash rollback_commands.sh --deployment-id ID
set -Eeuo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo 'ERROR: run with sudo' >&2; exit 1; }
ID=''; FAILURE=0
while (($#)); do
 case "$1" in
  --deployment-id) (($# >= 2)) || { echo 'Missing deployment ID' >&2; exit 2; }; ID=$2; shift 2 ;;
  --failure-recovery) FAILURE=1; shift ;;
  *) echo "Unknown argument: $1" >&2; exit 2 ;;
 esac
done
[[ "$ID" =~ ^[0-9]{8}T[0-9]{6}Z-[a-f0-9]{16}$ ]] || { echo 'Invalid deployment ID' >&2; exit 2; }
ROOT=/var/tmp/cloudops_deployments
SERVICE=cloudops-telemetry.service
DIR="$ROOT/$ID"
MANIFEST="$DIR/manifest.json"
[[ -d "$DIR" && ! -L "$DIR" && -f "$MANIFEST" && ! -L "$MANIFEST" ]] || { echo 'Exact deployment backup/manifest not found or unsafe' >&2; exit 1; }
exec 9>"$ROOT/.rollback-$ID.lock"
flock -n 9 || { echo 'Rollback already running for this deployment' >&2; exit 1; }
if python3 - "$MANIFEST" "$DIR" "$ID" "$FAILURE" <<'PY'
import json,sys,os,hashlib,stat
m,d,id_,failure=sys.argv[1:]; failure=int(failure)
obj=json.load(open(m))
if obj.get('schema_version')!=1 or obj.get('deployment_id')!=id_: raise SystemExit('Manifest schema or deployment ID mismatch')
state=obj.get('state')
if state=='rolled_back': print('Already rolled back; no changes needed.'); raise SystemExit(10)
if failure and state!='installing': raise SystemExit('Failure recovery allowed only for an installing deployment')
if not failure and state not in ('installed','rolling_back'): raise SystemExit('Normal rollback requires state=installed or rolling_back')
allowed_files={'/opt/cloudops/bin/telemetry_agent.py','/etc/cloudops/telemetry.env','/etc/systemd/system/cloudops-telemetry.service','/etc/cloudops/ca/cloudops_ca.key','/etc/cloudops/ca/cloudops_ca.crt','/etc/cloudops/ca/cloudops_ca.srl','/etc/cloudops/certs/telemetry_agent.key','/etc/cloudops/certs/telemetry_agent.crt','/etc/cloudops/certs/telemetry_agent.csr'}
allowed_dirs={'/opt/cloudops','/opt/cloudops/bin','/etc/cloudops','/etc/cloudops/ca','/etc/cloudops/certs'}
seen=set(); resources=obj.get('resources')
if not isinstance(resources,list) or not resources: raise SystemExit('Manifest resources missing')
for r in resources:
 if not isinstance(r,dict): raise SystemExit('Malformed resource entry')
 kind,path=r.get('kind'),r.get('path')
 if kind not in ('file','directory') or path not in (allowed_files if kind=='file' else allowed_dirs): raise SystemExit('Resource outside allowlist: '+str(path))
 if path in seen: raise SystemExit('Duplicate resource: '+path)
 seen.add(path)
 if os.path.islink(path): raise SystemExit('Refusing symlink at managed path: '+path)
 if kind=='file' and r.get('existed'):
  b=r.get('backup')
  if not isinstance(b,str) or not b.startswith(d+'/') or not os.path.isfile(b) or os.path.islink(b): raise SystemExit('Invalid or missing backup for '+path)
  bst=os.stat(b,follow_symlinks=False)
  if bst.st_uid!=0 or (bst.st_mode & 0o077): raise SystemExit('Backup ownership/permissions are unsafe: '+b)
  h=hashlib.sha256(open(b,'rb').read()).hexdigest()
  if h!=r.get('sha256'): raise SystemExit('Backup hash mismatch for '+path)
 if kind=='file' and not failure:
  expected=r.get('installed_sha256')
  if os.path.exists(path):
   if not expected: raise SystemExit('Missing installed hash for '+path)
   h=hashlib.sha256(open(path,'rb').read()).hexdigest()
   allowed_hashes={expected}
   if state=='rolling_back' and r.get('existed'): allowed_hashes.add(r.get('sha256'))
   if h not in allowed_hashes: raise SystemExit('Current file changed since deployment; refusing overwrite: '+path)
  elif r.get('existed') and state!='rolling_back': raise SystemExit('Previously existing file disappeared; refusing ambiguous rollback: '+path)
if not seen.issuperset(allowed_files|allowed_dirs): raise SystemExit('Manifest is incomplete')
ident=obj.get('identity'); svc=obj.get('service_state')
if not isinstance(ident,dict) or not all(k in ident for k in ('user_existed','group_existed','nagios_membership_existed')): raise SystemExit('Identity state incomplete')
if not isinstance(svc,dict) or svc.get('enabled') not in ('enabled','disabled','not-found') or svc.get('active') not in ('active','inactive','failed','unknown'): raise SystemExit('Unsupported original service state; refusing an unsafe restoration')
# Preflight identity cleanup dependencies before any system modification.
import pwd,grp,subprocess
if not ident['user_existed']:
 try: u=pwd.getpwnam('cloudops-telemetry')
 except KeyError: u=None
 if u:
  pids=subprocess.run(['pgrep','-u','cloudops-telemetry'],capture_output=True,text=True).stdout.split()
  main=subprocess.run(['systemctl','show','-p','MainPID','--value','cloudops-telemetry.service'],capture_output=True,text=True).stdout.strip()
  if any(pid!=main for pid in pids): raise SystemExit('Created user has processes outside the telemetry service; refusing rollback')
  groups=subprocess.run(['id','-nG','cloudops-telemetry'],capture_output=True,text=True).stdout.split()
  if any(g not in ('cloudops-telemetry','nagios') for g in groups): raise SystemExit('Created user has unrelated group memberships; refusing rollback')
if not ident['group_existed']:
 try: g=grp.getgrnam('cloudops-telemetry')
 except KeyError: g=None
 if g:
  if any(x!='cloudops-telemetry' for x in g.gr_mem): raise SystemExit('Created group has unrelated members; refusing rollback')
  if any(x.pw_name!='cloudops-telemetry' and x.pw_gid==g.gr_gid for x in pwd.getpwall()): raise SystemExit('Created group is a primary group for another account; refusing rollback')
print('Manifest validated; all backups, paths and identity dependencies passed preflight.')
PY
then
  :
else
  status=$?
  if [[ $status -eq 10 ]]; then exit 0; fi
  exit "$status"
fi

# All validation is complete before the first mutation. Persist rollback intent atomically
# so a second invocation can safely resume after an interrupted rollback.
python3 - "$MANIFEST" <<'PY'
import json,sys,os,tempfile
p=sys.argv[1]; x=json.load(open(p)); x['state']='rolling_back'
fd,t=tempfile.mkstemp(prefix='.manifest-',dir=os.path.dirname(p))
with os.fdopen(fd,'w') as f: json.dump(x,f,indent=2); f.flush(); os.fsync(f.fileno())
os.chmod(t,0o600); os.replace(t,p)
PY
if systemctl list-unit-files "$SERVICE" --no-legend 2>/dev/null | grep -q "$SERVICE"; then systemctl stop "$SERVICE" || true; fi
python3 - "$MANIFEST" <<'PY'
import json,sys,os,shutil,hashlib
p=sys.argv[1]; obj=json.load(open(p))
for r in obj['resources']:
 path=r['path']; kind=r['kind']
 if kind=='file':
  if r['existed']:
   os.makedirs(os.path.dirname(path),exist_ok=True)
   tmp=path+'.rollback-tmp'
   shutil.copy2(r['backup'],tmp)
   os.chown(tmp,r['uid'],r['gid']); os.chmod(tmp,r['mode'])
   os.replace(tmp,path)
  elif os.path.lexists(path):
   if os.path.islink(path) or not os.path.isfile(path): raise SystemExit('Refusing unexpected object at '+path)
   os.unlink(path)
# Remove only directories that did not exist before; rmdir is non-recursive and fails if non-empty.
for r in reversed(obj['resources']):
 if r['kind']=='directory' and not r['existed'] and os.path.isdir(r['path']) and not os.path.islink(r['path']):
  try: os.rmdir(r['path'])
  except OSError: print('Preserving non-empty deployment-created directory:',r['path'])
PY
systemctl daemon-reload
# Restore service enablement and activity conservatively.
python3 - "$MANIFEST" <<'PY'
import json,sys,subprocess
s=json.load(open(sys.argv[1]))['service_state']; unit='cloudops-telemetry.service'
en=s['enabled']; ac=s['active']
if en=='enabled': subprocess.run(['systemctl','enable',unit],check=True)
elif en in ('disabled','not-found'): subprocess.run(['systemctl','disable',unit],check=False)
if ac=='active': subprocess.run(['systemctl','start',unit],check=True)
else: subprocess.run(['systemctl','stop',unit],check=False)
PY
# Restore only deployment-added Nagios membership; delete only deployment-created identity if unused.
python3 - "$MANIFEST" <<'PY'
import json,sys,subprocess,pwd,grp,os
x=json.load(open(sys.argv[1]))['identity']
try: u=pwd.getpwnam('cloudops-telemetry')
except KeyError: u=None
if not x['nagios_membership_existed'] and u:
 subprocess.run(['gpasswd','-d','cloudops-telemetry','nagios'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
if not x['user_existed'] and u:
 # Do not remove an account with running processes or supplementary memberships beyond its deployment group.
 procs=subprocess.run(['pgrep','-u','cloudops-telemetry'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
 groups=subprocess.run(['id','-nG','cloudops-telemetry'],capture_output=True,text=True).stdout.split()
 if procs or any(g!='cloudops-telemetry' for g in groups): raise SystemExit('Created user has running processes or unrelated group memberships; refusing deletion')
 subprocess.run(['userdel','cloudops-telemetry'],check=True)
if not x['group_existed']:
 try: grp.getgrnam('cloudops-telemetry')
 except KeyError: pass
 else:
  members=grp.getgrnam('cloudops-telemetry').gr_mem
  if members: raise SystemExit('Created group has members; refusing deletion')
  subprocess.run(['groupdel','cloudops-telemetry'],check=True)
PY
python3 - "$MANIFEST" <<'PY'
import json,sys,os,tempfile
p=sys.argv[1]; x=json.load(open(p)); x['state']='rolled_back'
fd,t=tempfile.mkstemp(prefix='.manifest-',dir=os.path.dirname(p))
with os.fdopen(fd,'w') as f: json.dump(x,f,indent=2); f.flush(); os.fsync(f.fileno())
os.chmod(t,0o600); os.replace(t,p)
PY
echo "Rollback completed for deployment $ID. Backup and manifest retained at $DIR"
