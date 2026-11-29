# Asks for the secret values one by one (input is hidden) and writes them into the .env on the VPS
# over SSH. Nothing is printed or saved locally. Empty answer = keep the current value on the server.
#   powershell -ExecutionPolicy Bypass -File set-secrets.ps1
param(
    [string]$Server = "root@179.236.92.249",
    [string]$Key = "$HOME\.ssh\hesabpro_vps",
    [string]$EnvPath = "/opt/hesabpro/deploy/vps/.env"
)

$names = @(
    "DATABASE_PASSWORD", "JWT_SECRET",
    "MAIL_USERNAME", "MAIL_PASSWORD",
    "SMS_PROVIDER", "SMS_HTTP_URL", "SMS_HTTP_METHOD", "SMS_HTTP_CONTENT_TYPE", "SMS_HTTP_BODY",
    "SMS_HTTP_AUTH_HEADER", "SMS_HTTP_AUTH", "SMS_SENDER", "SMS_MONTHLY_LIMIT",
    "TELEGRAM_BOT_USERNAME", "ANTHROPIC_API_KEY"
)

Write-Host "Render -> borcdefderi -> Environment: copy each value and paste it here (right click), then Enter."
Write-Host "Not on Render? Just press Enter. Typing is hidden on purpose."
Write-Host ""

$lines = @()
foreach ($n in $names) {
    $secure = Read-Host -AsSecureString $n
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
    if ($plain -ne "") {
        $lines += "$n " + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($plain))
    }
}
if ($lines.Count -eq 0) { Write-Host "Nothing entered."; exit 0 }

# Runs on the server: reads "NAME BASE64" lines from stdin and replaces NAME= lines in the .env.
$py = @"
import sys, base64
p = "$EnvPath"
new = {}
for l in sys.stdin.buffer.read().decode("utf-8-sig").replace("﻿", "").splitlines():
    parts = l.split()
    if len(parts) == 2:
        v = base64.b64decode(parts[1]).decode()
        # single quotes: docker compose then takes the value literally (no $VAR expansion)
        new[parts[0]] = "'" + v + "'" if "'" not in v else v
out, seen = [], set()
for r in open(p).read().splitlines():
    k = r.split("=", 1)[0]
    if k in new:
        out.append(k + "=" + new[k]); seen.add(k)
    else:
        out.append(r)
out += [k + "=" + v for k, v in new.items() if k not in seen]
open(p, "w").write("\n".join(out) + "\n")
print("Saved on server:", ", ".join(sorted(new)))
"@
$pyB64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($py))

($lines -join "`n") | ssh -i $Key $Server "echo $pyB64 | base64 -d > /root/.setenv.py; python3 /root/.setenv.py; rm -f /root/.setenv.py"
