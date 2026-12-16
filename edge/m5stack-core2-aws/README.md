# M5Stack Core2 for AWS IoT Kit (hardware certificate)

Same application as [`../m5stack-core2`](../m5stack-core2) (UIFlow), but TLS uses the certificate and private key pre-provisioned in the kit's ATECC608 secure element instead of uploaded key files.

On every boot the device:

1. Reads temperature, humidity and pressure from the [ENV III unit](https://docs.m5stack.com/en/unit/envIII) on Port A, plus the battery level. The LED bars are cyan while it measures.
2. Shows the values on screen and turns the LED bars to the result color at the same time. Temperature and humidity are rated separately and the worse one counts (red also if the sensor is missing). The thresholds are in `comfort_color()` in `main/main.c`.

   | | Green | Yellow | Red |
   | --- | --- | --- | --- |
   | Temperature | 20–22 °C | 18–20 °C, 22–24 °C | below 18 °C, above 24 °C |
   | Humidity | 45–55 %RH | 40–45 %RH, 55–60 %RH | below 40 %RH, above 60 %RH |
3. Connects to Wi-Fi and publishes `{"temperature", "humidity", "pressure", "battery"}` to `iot/core2`
4. Keeps the result visible for a few seconds, then switches the display and LED bars off and sleeps for one hour

`esp_deep_sleep()` alone leaves the AXP192 power chip running (3.3 V rail, RTC domain and its own housekeeping), which costs about 5–6 mA all hour. Like the previous UIFlow firmware, the firmware instead arms the BM8563 RTC's countdown timer and switches the AXP192 off, leaving only the RTC powered (about 0.3 mA). The RTC's interrupt output is wired to the AXP192's power key input, so after an hour it switches the chip back on and the ESP32 cold boots. While USB is connected the AXP192 can't be switched off, so the ESP32's own timer is used instead.

The project uses ESP-IDF via PlatformIO, the same toolchain as the [official kit examples](https://github.com/m5stack/Core2-for-AWS-IoT-Kit). It reuses the kit's board support package (`core2forAWS`), AWS IoT SDK (`esp-aws-iot`) and secure element library (`esp-cryptoauthlib`). `setup.sh` copies them from a pinned upstream commit and applies one patch: the stock `Core2ForAWS_Init()` switches the display backlight on before the panel is initialized, which shows white for about half a second on every boot. The patch keeps it off, and `main.c` switches it on after drawing the black background.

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

With the device connected and switched on (click the power button if the screen is dark) and the AWS CLI configured for the right account and region:

```sh
./register.sh <serial-port>    # find the port with `pio device list`
```

The script:

1. Flashes the firmware, resets the device and reads the device certificate that the firmware prints on boot. It saves it to `device_cert.pem`.
2. Registers the certificate in AWS IoT, unless it's already registered.
3. Attaches `iot-platform-thing-policy`. The CDK `IotStack` (`backend/lib/iot-stack.ts`) creates this policy and only attaches it to the software certificate (`IOT_CERTIFICATE_ID`). It allows connecting with any client ID and publishing to `iot/*`.

The certificate has to come from the firmware itself. AWS IoT identifies a certificate by the fingerprint of its exact bytes, and the Trust&GO certificate is stored compressed on the chip. Espressif's `esp_cryptoauth_utility` and this firmware's `cryptoauthlib` rebuild it with a different Authority Key Identifier, so a certificate registered from the utility isn't recognized when the device connects (the TLS handshake succeeds, then AWS IoT closes the connection with `mbedtls_ssl_read returned -0x7880`).

It's safe to re-run. Unlike the tutorial, it doesn't create a thing or `Kit_Policy` (that policy only allows `<serial>/*` topics, which the platform doesn't listen on). The device publishes to `iot/core2`, so its data appears as device `core2`.

## Troubleshooting

- **`Publish to AWS IoT failed`**: check `./register.sh` succeeded and the certificate is listed by `aws iot list-targets-for-policy --policy-name iot-platform-thing-policy`, and that it is `ACTIVE`. `-0x7880` in the log means AWS IoT doesn't know the certificate the device presents: re-run `./register.sh`.
- **`Failed to connect to Espressif device` / no serial output**: the Core2 is switched off. Click the power button (left side) until the screen lights up. On Linux your user also needs access to the serial port (the `uucp` group on Arch, `dialout` on Debian/Ubuntu).
- **`ENV III sensor not found on Port A`**: check the cable is in Port A (red), not B or C.
- **Build fails with `No module named 'pkg_resources'`**: the pinned ESP-IDF build scripts need an older setuptools. Run `pip install "setuptools<70"` in PlatformIO's Python environment.
