#!/usr/bin/env bash
# Reads the ATECC608 Trust&GO certificate off the Core2 and registers it in AWS IoT
# with the platform policy. Safe to re-run.
# Usage: ./register.sh <serial-port>     (find the port with `pio device list`)
set -euo pipefail

PORT="${1:?usage: ./register.sh <serial-port>}"
POLICY="iot-platform-thing-policy"
ROOT="$(cd "$(dirname "$0")" && pwd)"
UTILITY="$ROOT/components/esp-cryptoauthlib/esp_cryptoauth_utility"
CERT="$UTILITY/output_files/device_cert.pem"

[ -d "$UTILITY" ] || { echo "Run ./setup.sh first." >&2; exit 1; }

# 1. Read the device certificate (loads a RAM stub; the flashed firmware is untouched).
if [ ! -d "$ROOT/.venv" ]; then
  python3 -m venv "$ROOT/.venv"
  "$ROOT/.venv/bin/pip" install -q -r "$UTILITY/requirements.txt" esptool
fi
(cd "$UTILITY" && "$ROOT/.venv/bin/python" secure_cert_mfg.py --port "$PORT" --target_chip esp32)

# 2. Register it (AWS IoT certificate ID = SHA-256 of the DER certificate).
CERT_ID="$(openssl x509 -in "$CERT" -outform der | shasum -a 256 | cut -d' ' -f1)"
if ! aws iot describe-certificate --certificate-id "$CERT_ID" >/dev/null 2>&1; then
  aws iot register-certificate-without-ca --certificate-pem "file://$CERT" --status ACTIVE >/dev/null
fi
CERT_ARN="$(aws iot describe-certificate --certificate-id "$CERT_ID" \
  --query certificateDescription.certificateArn --output text)"

# 3. Allow it to publish to iot/* (policy created by the CDK IotStack).
aws iot attach-policy --policy-name "$POLICY" --target "$CERT_ARN"

echo "Registered $CERT_ARN with $POLICY"
