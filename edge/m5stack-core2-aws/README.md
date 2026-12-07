# M5Stack Core2 for AWS IoT Kit (hardware certificate)

Same application as [`../m5stack-core2`](../m5stack-core2) (UIFlow), but TLS uses the certificate and private key pre-provisioned in the kit's ATECC608 secure element instead of uploaded key files.

On every boot the device:

1. Reads temperature, humidity and pressure from the [ENV III unit](https://docs.m5stack.com/en/unit/envIII) on Port A, plus the battery level
2. Shows the values on screen and turns the LED bars green (19–21 °C and 40–60 %RH) or red
3. Publishes `{"temperature", "humidity", "pressure", "battery"}` to `iot/core2`
4. Deep sleeps for one hour

The project uses ESP-IDF via PlatformIO, the same toolchain as the [official kit examples](https://github.com/m5stack/Core2-for-AWS-IoT-Kit). It reuses the kit's board support package (`core2forAWS`), AWS IoT SDK (`esp-aws-iot`) and secure element library (`esp-cryptoauthlib`). `setup.sh` copies them from a pinned upstream commit.

| File                 | Purpose                                         |
| -------------------- | ----------------------------------------------- |
| `main/main.c`        | Application flow, display, LED bars, MQTT       |
| `main/env3.c`        | ENV III driver (SHT30 + QMP6988)                |
| `main/wifi.c`        | Wi-Fi connection                                |
| `main/secrets.h`     | Wi-Fi credentials and AWS IoT endpoint (gitignored) |

## Setup

Prerequisites: [VS Code with the PlatformIO extension](https://aws-iot-kit-docs.m5stack.com/en/getting-started/installation/) (or the `pio` CLI) and the AWS CLI.

1. Fetch the upstream components and create `main/secrets.h`:

   ```sh
   ./setup.sh
   ```

2. Register the hardware certificate in AWS IoT, as described in [Registering the certificate](#registering-the-certificate).
3. Fill in `main/secrets.h`. The endpoint is printed by `aws iot describe-endpoint --endpoint-type iot:Data-ATS`.
4. Connect the ENV III unit to Port A (red), then build, flash and watch the logs:

   ```sh
   pio run -t upload -t monitor
   ```

## Registering the certificate

The private key never leaves the secure element. AWS IoT only needs the matching device certificate, which can be read from the chip. It's a one-time step per device.

With the device connected over USB and the AWS CLI configured for the right account and region:

```sh
./register.sh <serial-port>    # find the port with `pio device list`
```

The script:

1. Reads the certificate with Espressif's `esp_cryptoauth_utility` (fetched by `setup.sh`). It runs a temporary program from RAM, so the flashed firmware stays untouched. The certificate is saved to `components/esp-cryptoauthlib/esp_cryptoauth_utility/output_files/device_cert.pem`.
2. Registers the certificate in AWS IoT, unless it's already registered (e.g. from the [kit tutorial](https://aws-iot-kit-docs.m5stack.com/en/blinky-hello-world/device-provisioning/)).
3. Attaches `iot-platform-thing-policy`. The CDK `IotStack` (`backend/lib/iot-stack.ts`) creates this policy and only attaches it to the software certificate (`IOT_CERTIFICATE_ID`). It allows connecting with any client ID and publishing to `iot/*`.

It's safe to re-run. Unlike the tutorial, it doesn't create a thing or `Kit_Policy` (that policy only allows `<serial>/*` topics, which the platform doesn't listen on). The device publishes to `iot/core2`, so its data appears as device `core2`.

## Troubleshooting

- **`Publish to AWS IoT failed`**: check `./register.sh` succeeded and the certificate is listed by `aws iot list-targets-for-policy --policy-name iot-platform-thing-policy`, and that it is `ACTIVE`.
- **`ENV III sensor not found on Port A`**: check the cable is in Port A (red), not B or C.
- **Build fails with `No module named 'pkg_resources'`**: the pinned ESP-IDF build scripts need an older setuptools. Run `pip install "setuptools<70"` in PlatformIO's Python environment.
