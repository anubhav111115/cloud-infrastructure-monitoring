# CloudOps Control Center — Deployment Approval Checkpoint

## Package contents

The ZIP contains exactly these six files, intended for the project root:

`C:\Academic Projects\Devops Project\Cloud-Infrastructure-Monitoring`

1. `deploy_windows.ps1` — transfers four staged files to Management EC2.
2. `install_management.sh` — Management EC2 installer and runtime verification.
3. `cloudops-telemetry.service` — hardened systemd unit.
4. `rollback_commands.sh` — explicit deployment-ID rollback.
5. `telemetry_agent.py` — Nagios-only HTTPS telemetry agent.
6. `approval_checkpoint.md` — this document.

## Architecture

- Management EC2: `172.31.12.154`, Ubuntu 24.04, Nagios Core and Puppet Server already present.
- Application EC2: `172.31.39.58`; Puppet summary remains local to this host.
- Management telemetry listener: `172.31.12.154:9090` only.
- Intended Management security-group ingress for TCP 9090: `172.31.39.58/32` only. Never expose TCP 9090 publicly.
- The deployment scripts do not modify AWS security groups.

## Deployment prerequisites

- Run the Windows transfer script from the project root on the workstation that has OpenSSH `scp` and the private key at `%USERPROFILE%\Downloads\int333-key.pem` (or edit `$keyPath` locally).
- `deploy_windows.ps1` currently uses Management public IP `YOUR_MANAGEMENT_PUBLIC_IP` for SSH/SCP because a private VPC route from the workstation has not been established. Restrict inbound SSH TCP 22 to the operator's current public IP. If using VPN/VPC routing instead, change `$remote` to `ubuntu@172.31.12.154:/tmp/`.
- Verify the EC2 SSH host-key fingerprint out-of-band before accepting it. The script does not disable host-key checking.
- Management EC2 must be Ubuntu 24.04 with Python 3, OpenSSL, curl, systemd, `ss`, `runuser`, `flock`, Nagios group and readable `/usr/local/nagios/var/status.dat`.
- No deployment has been performed by this package review. The operator must review the scripts and run the commands.

## Transfer and installation

From Windows PowerShell:

```powershell
Set-Location 'C:\Academic Projects\Devops Project\Cloud-Infrastructure-Monitoring'
.\deploy_windows.ps1
```

Then SSH to Management EC2 and validate the staged files before installation:

```bash
sha256sum /tmp/telemetry_agent.py /tmp/cloudops-telemetry.service /tmp/install_management.sh /tmp/rollback_commands.sh
bash -n /tmp/install_management.sh
bash -n /tmp/rollback_commands.sh
python3 -m py_compile /tmp/telemetry_agent.py
```

Install only after reviewing the transferred file hashes and content:

```bash
sudo bash /tmp/install_management.sh
```

The installer prints a `DEPLOYMENT_ID` and creates its backup manifest at:

`/var/tmp/cloudops_deployments/<DEPLOYMENT_ID>/manifest.json`

The manifest is created atomically and includes the pre-install state and file backups. Backups are retained after rollback.

## TLS trust and Application EC2

The Management installer creates or validates the CA and server certificate pairs. It refuses incomplete existing pairs and does not overwrite an existing private key. It checks certificate validity, key/certificate matching, chain validation, and the server IP SAN for `172.31.12.154`.

Only transfer the public CA certificate:

`/etc/cloudops/ca/cloudops_ca.crt`

Never transfer `/etc/cloudops/ca/cloudops_ca.key` or the server private key. On both hosts, compare the SHA-256 fingerprint:

```bash
sudo openssl x509 -in /etc/cloudops/ca/cloudops_ca.crt -noout -fingerprint -sha256
```

The Application EC2 client should trust this public CA certificate when connecting to `https://172.31.12.154:9090`. Do not use insecure TLS options such as `-k`.

## Runtime verification performed by installer

The installer checks:

- systemd service active and process running as `cloudops-telemetry`;
- exact listener `172.31.12.154:9090`;
- service read access to environment file, server certificate/key and Nagios status file;
- service cannot read the CA private key;
- HTTPS `/health` returns 200;
- authenticated `/nagios/status` returns 200;
- unauthenticated `/nagios/status` returns 401;
- POST `/nagios/status` returns 405;
- curl uses `--cacert` for each HTTPS check.

The API token is generated randomly if the environment file does not exist and is not printed by the installer.

## Rollback

Use the exact deployment ID printed by the installer:

```bash
sudo bash /tmp/rollback_commands.sh --deployment-id <DEPLOYMENT_ID>
```

Rollback validates the manifest, allowed paths, backup hashes, backup ownership/modes, and current installed-file hashes before changing the host. It refuses to overwrite files changed after deployment. It retains the backup directory and manifest. Directories created by deployment are removed only with non-recursive `rmdir` and only when empty.

If an installation command fails after the manifest is created, the installer attempts deployment-specific failure recovery using the staged rollback script. If recovery reports a critical failure, do not retry installation; preserve the deployment backup directory and inspect the error.

Known limitation: rollback restores files and selected identity/service state, but a host with external concurrent changes or unusual pre-existing systemd unit states is intentionally treated as ambiguous and rollback aborts rather than guessing. Review the recovery output before proceeding.

## Local validation performed for this package

The following checks were run in the build environment after editing:

- `bash -n install_management.sh` — passed.
- `bash -n rollback_commands.sh` — passed.
- `python3 -m py_compile telemetry_agent.py` — passed.
- `systemd-analyze verify cloudops-telemetry.service` — passed.
- ZIP listing — checked for exactly six expected files.

PowerShell parsing was not run because PowerShell is not installed in the build environment. No live EC2 installation, HTTPS request, rollback execution, AWS API call, security-group change, database operation, or SSH/SCP transfer was performed as part of package repair.

## Approval status

This is a locally repaired package, not proof of a successful deployment. Review the six files and the actual EC2 preflight state before installation. Keep TCP 9090 restricted to `172.31.39.58/32` and keep SSH restricted to the operator's IP.
