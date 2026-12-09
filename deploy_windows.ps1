# Transfer the four deployment files to Management EC2 /tmp.
# Uses the known Management public IP because this workstation has no confirmed VPC route.
# Restrict EC2 inbound SSH (TCP 22) to your current public IP. Port 9090 must remain private-only.
# SSH host-key verification is enabled by default; verify the host fingerprint out-of-band.
$ErrorActionPreference = 'Stop'
$projectRoot = 'C:\Academic Projects\Devops Project\Cloud-Infrastructure-Monitoring'
$remote = 'ubuntu@YOUR_MANAGEMENT_PUBLIC_IP:/tmp/'
$keyPath = Join-Path $env:USERPROFILE 'Downloads\int333-key.pem'
$requiredFiles = @('telemetry_agent.py','cloudops-telemetry.service','install_management.sh','rollback_commands.sh')

if (-not (Test-Path -LiteralPath $keyPath -PathType Leaf)) {
    throw "SSH private key not found at $keyPath. Do not paste or upload the key; correct keyPath locally."
}
foreach ($name in $requiredFiles) {
    $path = Join-Path $projectRoot $name
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "Required deployment file missing: $path"
    }
}
# Verify scp exists
Get-Command scp -ErrorAction Stop > $null
foreach ($name in $requiredFiles) {
    $path = Join-Path $projectRoot $name
    scp -i $keyPath -- $path $remote
    if ($LASTEXITCODE -ne 0) {
        throw "SCP failed for $name (exit code $LASTEXITCODE). No further files were transferred."
    }
    Write-Host "Transferred $name"
}
Write-Host 'All four staged files transferred. No installation was run.'
