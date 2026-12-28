#!/usr/bin/env bash
# Registers the Core2's ATECC608 Trust&GO certificate in AWS IoT with the platform policy.
# Flashes the firmware, which prints the device certificate on boot, and registers exactly
# that certificate: AWS IoT identifies certificates by the fingerprint of their bytes, so it
# must be the one the TLS stack presents. Safe to re-run.
# Usage: ./register.sh <serial-port>     (find the port with `pio device list`)
set -euo pipefail

PORT="${1:?usage: ./register.sh <serial-port>}"
POLICY="iot-platform-thing-policy"
ROOT="$(cd "$(dirname "$0")" && pwd)"
CERT="$ROOT/device_cert.pem"

[ -d "$ROOT/components/esp-cryptoauthlib" ] || { echo "Run ./setup.sh first." >&2; exit 1; }

# 1. Flash the firmware (the device must be on: click the power button if the screen is dark).
(cd "$ROOT" && pio run -t upload --upload-port "$PORT")

# 2. Reset the device and capture the certificate it prints on boot.
if [ ! -d "$ROOT/.venv" ]; then
  python3 -m venv "$ROOT/.venv"
fi
"$ROOT/.venv/bin/python" -c "import serial" 2>/dev/null || "$ROOT/.venv/bin/pip" install -q pyserial
"$ROOT/.venv/bin/python" - "$PORT" "$CERT" <<'EOF'
import sys, time, serial

port, out = sys.argv[1:3]
with serial.Serial(port, 115200, timeout=0.5) as s:
    s.dtr, s.rts = False, True   # reset via the USB-serial chip's RTS line
    time.sleep(0.1)
    s.rts = False
    lines, inside, deadline = [], False, time.time() + 30
    while time.time() < deadline:
        line = s.readline().decode(errors="replace").strip()
        if line == "-----BEGIN CERTIFICATE-----":
            lines, inside = [line], True
        elif inside:
            lines.append(line)
            if line == "-----END CERTIFICATE-----":
                open(out, "w").write("\n".join(lines) + "\n")
                sys.exit(0)
sys.exit("No device certificate received from the Core2 within 30 s.")
EOF

# 3. Register it (AWS IoT certificate ID = SHA-256 of the DER certificate).
CERT_ID="$(openssl x509 -in "$CERT" -outform der | shasum -a 256 | cut -d' ' -f1)"
if ! aws iot describe-certificate --certificate-id "$CERT_ID" >/dev/null 2>&1; then
  aws iot register-certificate-without-ca --certificate-pem "file://$CERT" --status ACTIVE >/dev/null
fi
CERT_ARN="$(aws iot describe-certificate --certificate-id "$CERT_ID" \
  --query certificateDescription.certificateArn --output text)"

# 4. Allow it to publish to iot/core2 (policy created by the CDK IotStack).
aws iot attach-policy --policy-name "$POLICY" --target "$CERT_ARN"

echo "Registered $CERT_ARN with $POLICY"
