// Reads the ENV III unit, shows the values, publishes them to AWS IoT Core
// and deep sleeps for an hour. TLS uses the key in the ATECC608 secure element.

#include <stdio.h>
#include <string.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "esp_sleep.h"
#include "esp_timer.h"
#include "i2c_device.h"

#include "aws_iot_mqtt_client_interface.h"
#include "axp192_i2c.h"
#include "core2forAWS.h"
#include "mbedtls/atca_mbedtls_wrap.h"
#include "mbedtls/base64.h"
#include "mbedtls/x509_crt.h"
#include "tng_atca.h"

#include "env3.h"
#include "secrets.h"
#include "wifi.h"

#define CLIENT_ID "core2"
#define TOPIC "iot/core2"
#define SLEEP_SECONDS 3600
#define WIFI_TIMEOUT_MS 30000
#define MQTT_CONNECT_ATTEMPTS 5
// How long the readings stay on screen before the device powers down and sleeps
#define DISPLAY_MS 4000
#define DISPLAY_BRIGHTNESS 80  // 0-100

// LED bar colors (0xRRGGBB)
#define COLOR_BUSY 0x00ffff   // cyan: measuring
#define COLOR_GOOD 0x00ff00   // green
#define COLOR_WARN 0xffcc00   // yellow
#define COLOR_BAD 0xff0000    // red

static const char *TAG = "MAIN";

extern const char aws_root_ca_pem_start[] asm("_binary_aws_root_ca_pem_start");

static void style_screen(void) {
    xSemaphoreTake(xGuiSemaphore, portMAX_DELAY);
    lv_obj_set_style_local_bg_color(lv_scr_act(), LV_OBJ_PART_MAIN, LV_STATE_DEFAULT, LV_COLOR_BLACK);
    xSemaphoreGive(xGuiSemaphore);
}

// Call with xGuiSemaphore held
static lv_obj_t *add_label(int y) {
    lv_obj_t *label = lv_label_create(lv_scr_act(), NULL);
    lv_obj_set_style_local_text_color(label, LV_LABEL_PART_MAIN, LV_STATE_DEFAULT, LV_COLOR_WHITE);
    lv_obj_set_pos(label, 60, y);
    return label;
}

static void show_readings(const env3_reading_t *r, int battery) {
    xSemaphoreTake(xGuiSemaphore, portMAX_DELAY);
    lv_label_set_text_fmt(add_label(25), "Temperature (C): %d", (int)r->temperature);
    lv_label_set_text_fmt(add_label(65), "Humidity (%%): %d", (int)r->humidity);
    lv_label_set_text_fmt(add_label(105), "Pressure (hPa): %d", (int)r->pressure);
    lv_label_set_text_fmt(add_label(145), "Battery (%%): %d", battery);
    xSemaphoreGive(xGuiSemaphore);
}

static void show_status(const char *text) {
    ESP_LOGI(TAG, "%s", text);
    xSemaphoreTake(xGuiSemaphore, portMAX_DELAY);
    lv_label_set_text(add_label(200), text);
    xSemaphoreGive(xGuiSemaphore);
}

// Linear approximation of a LiPo between empty (3.2 V) and full (4.2 V)
static int battery_percent(void) {
    int percent = (int)((Core2ForAWS_PMU_GetBatVolt() - 3.2f) * 100.0f);
    return percent < 0 ? 0 : percent > 100 ? 100 : percent;
}

static bool in_range(float value, float min, float max) {
    return value >= min && value <= max;
}

typedef enum { LEVEL_GOOD, LEVEL_WARN, LEVEL_BAD } level_t;

static level_t level_of(float value, float good_min, float good_max, float warn_min, float warn_max) {
    if (in_range(value, good_min, good_max)) {
        return LEVEL_GOOD;
    }
    return in_range(value, warn_min, warn_max) ? LEVEL_WARN : LEVEL_BAD;
}

// Each value is rated on its own, the LED bars show the worse of the two:
//   temperature: green 20-22 °C, yellow 18-20 and 22-24 °C, red below 18 or above 24 °C
//   humidity:    green 45-55 %RH, yellow 40-45 and 55-60 %RH, red below 40 or above 60 %RH
static uint32_t comfort_color(const env3_reading_t *r) {
    level_t temperature = level_of(r->temperature, 20, 22, 18, 24);
    level_t humidity = level_of(r->humidity, 45, 55, 40, 60);
    level_t worst = temperature > humidity ? temperature : humidity;
    return worst == LEVEL_GOOD ? COLOR_GOOD : worst == LEVEL_WARN ? COLOR_WARN : COLOR_BAD;
}

static void set_led_bars(uint32_t color) {
    Core2ForAWS_Sk6812_SetSideColor(SK6812_SIDE_LEFT, color);
    Core2ForAWS_Sk6812_SetSideColor(SK6812_SIDE_RIGHT, color);
    Core2ForAWS_Sk6812_Show();
}

// The power chip (AXP192) keeps its outputs on while the ESP32 is in deep sleep, so everything
// that isn't needed has to be switched off explicitly. Core2ForAWS_Init() turns it all on again
// (the next boot resets the display and touch controller via AXP192 GPIO4).
//
// Don't touch AXP192 GPIO0: it selects whether the 5 V bus feeds the AXP192's input. Setting it
// to input while the 5 V boost (EXTEN) is on loops the boost's output back into the power input,
// which drains the battery within hours until the AXP192 shuts everything off.
static void power_down_peripherals(void) {
    Core2ForAWS_Sk6812_Clear();
    Core2ForAWS_Sk6812_Show();

    // Not freed on purpose: the I2C bus helper keeps a pointer to the last device's port
    // settings, and freeing them makes the next AXP192 access crash
    I2CDevice_t imu = i2c_malloc_device(I2C_NUM_1, 21, 22, 400000, 0x68);
    i2c_write_byte(imu, 0x6B, 0x40);    // MPU6886 PWR_MGMT_1: sleep
    I2CDevice_t touch = i2c_malloc_device(I2C_NUM_1, 21, 22, 400000, 0x38);
    i2c_write_byte(touch, 0xA5, 0x03);  // FT6336U power mode: hibernate

    Axp192_EnableExten(0);  // 5 V boost: Port A (ENV III), M-Bus, LED bars
    Axp192_EnableDCDC3(0);  // display backlight
    Axp192_EnableLDO2(0);   // display
}

#define BM8563_I2C_ADDR 0x51

static I2CDevice_t rtc_bus(void) {
    // The device is intentionally not freed: the bus helper keeps a pointer to the last
    // device's port settings (see power_down_peripherals()).
    static I2CDevice_t rtc = NULL;
    if (rtc == NULL) {
        rtc = i2c_malloc_device(I2C_NUM_1, 21, 22, 400000, BM8563_I2C_ADDR);
    }
    return rtc;
}

static bool rtc_read(uint8_t reg, uint8_t *value) {
    I2CDevice_t rtc = rtc_bus();
    return rtc != NULL && i2c_read_bytes(rtc, reg, value, 1) == ESP_OK;
}

static bool rtc_write(uint8_t reg, uint8_t value) {
    I2CDevice_t rtc = rtc_bus();
    return rtc != NULL && i2c_write_bytes(rtc, reg, &value, 1) == ESP_OK;
}

// Stop the countdown timer (TE=0, 1/60 Hz) and clear/disable both interrupts. Register 01h's
// TF/AF flags are cleared by writing 0; TIE/AIE and TI_TP are also cleared.
static bool rtc_stop_and_clear(void) {
    bool stopped = rtc_write(0x0E, 0x03);
    bool cleared = rtc_write(0x01, 0x00);
    return stopped && cleared;
}

// True when this boot was started by the BM8563 timer rather than by the user (power button,
// USB, reset or reflashing): bit 2 (TF) of its control register says the countdown expired.
// It has to be read before app_main() clears it.
static bool woke_from_rtc_timer(void) {
    uint8_t status = 0;
    return rtc_read(0x01, &status) && (status & 0x04) != 0;
}

// Arm the RTC countdown timer and route its interrupt (INT low on expiry) to the AXP192's
// power key input. The timer has to be stopped and reloaded explicitly: the BM8563 keeps
// counting across ESP32 resets (Core2ForAWS_Init() doesn't stop it), so just writing the
// count while TE is already 1 can leave the old countdown running.
static bool rtc_arm_timer(int seconds) {
    if (seconds <= 0 || seconds > 255 * 60) {
        return false;
    }
    uint8_t count;
    uint8_t control;
    if (seconds <= 255) {
        count = (uint8_t)seconds;
        control = 0x82;  // TE=1, 1 Hz
    } else {
        count = (uint8_t)((seconds + 30) / 60);
        if (count == 0) {
            count = 1;
        }
        control = 0x83;  // TE=1, 1/60 Hz (minutes)
    }

    if (!rtc_stop_and_clear()
        || !rtc_write(0x0F, count)
        || !rtc_write(0x0E, control)
        || !rtc_write(0x01, 0x01)) {  // TIE=1, TF=0 (write 0 clears), level interrupt
        rtc_stop_and_clear();
        return false;
    }

    uint8_t status = 0;
    uint8_t timer_control = 0;
    if (!rtc_read(0x01, &status) || !rtc_read(0x0E, &timer_control)
        || (status & 0x0D) != 0x01 || (timer_control & 0x80) == 0) {
        rtc_stop_and_clear();
        return false;
    }
    return true;
}

// Bring the AXP192 registers the kit BSP leaves at their power-on defaults in line with
// M5Unified (the UIFlow runtime). In particular reg32 bit2 is reserved and must be 0, and
// reg30 selects the VBUS/PSOUT path and current limit.
static void axp192_prepare(void) {
    Axp192_Write8Bit(0x30, 0x02);  // VBUS-IPSOUT: N_VBUSEN path, 500 mA current limit
    Axp192_Write8Bit(0x32, 0x42);  // battery monitor on, 2 s shutdown delay, bit2 clear
    Axp192_Write8Bit(0x35, 0xA2);  // enable RTC backup battery charge
    Axp192_Write8Bit(0x36, 0x0C);  // 128 ms power-on, 4 s power-off, 1 s long press
    Axp192_Write8Bit(0x40, 0x00);  // IRQ enables
    Axp192_Write8Bit(0x41, 0x00);
    Axp192_Write8Bit(0x42, 0x03);  // power key IRQ
    Axp192_Write8Bit(0x43, 0x00);
    Axp192_Write8Bit(0x44, 0x00);
    Axp192_Write8Bit(0x82, 0xFF);  // all ADC1 channels
    Axp192_Write8Bit(0x83, 0x80);  // internal temperature ADC
    Axp192_Write8Bit(0x84, 0x32);  // ADC sample rate / TS settings
}

// On the Core2, USB-C feeds the AXP192's ACIN input. Its VBUS pin sits on the internal 5 V bus,
// which the 5 V boost (EXTEN) drives itself, so reg 00h bit 5 ("VBUS present") reads 1 on battery
// too (0x21 there vs. 0xe5 on USB). Only bit 7, ACIN present, says whether USB is plugged in.
static bool usb_present(void) {
    return (Axp192_Read8Bit(0x00) & 0x80) != 0;
}

// esp_deep_sleep() is not good enough here: the AXP192 stays awake and keeps its own
// housekeeping, the 3.3 V rail and the RTC domain powered, which costs about 5-6 mA for the
// whole hour. UIFlow (the previous firmware) instead armed the BM8563's countdown timer and
// switched the AXP192 off, leaving only the RTC powered (~0.3 mA). On the Core2 the RTC's
// interrupt output is wired to the AXP192's power key input, so when the timer expires it
// switches the AXP192 back on and the ESP32 cold boots. That is also why UIFlow's publish
// interval was exactly 3600 s, while the ESP32's internal RC timer drifts to about 3588 s.
static void sleep_until_rtc_timer(int seconds) {
    // With USB connected the AXP192 stays on no matter what, and the RTC interrupt would just
    // poke the power key every hour, so fall back to the ESP32 timer in that case.
    if (usb_present()) {
        esp_deep_sleep((uint64_t)seconds * 1000000);
    }

    if (!rtc_arm_timer(seconds)) {
        // Powering the AXP192 off without an armed timer would switch the device off until
        // someone presses the power button, so rather keep the ESP32's own timer.
        ESP_LOGE(TAG, "Could not arm the RTC timer, using the ESP32 timer instead");
        esp_deep_sleep((uint64_t)seconds * 1000000);
    }
    Axp192_PowerOff();

    // Only reached when the AXP192 did not cut the power; never keep running with the radios on
    vTaskDelay(pdMS_TO_TICKS(100));
    esp_deep_sleep((uint64_t)seconds * 1000000);
}

// If anything hangs (Wi-Fi, TLS, a sensor), go to sleep anyway instead of draining the battery
#define MAX_AWAKE_MS 90000

static void awake_too_long(void *arg) {
    ESP_LOGE(TAG, "Still awake after %d ms, forcing sleep", MAX_AWAKE_MS);
    esp_deep_sleep((uint64_t)SLEEP_SECONDS * 1000000);
}

static void start_awake_guard(void) {
    const esp_timer_create_args_t args = {.callback = awake_too_long, .name = "awake_guard"};
    esp_timer_handle_t timer;
    if (esp_timer_create(&args, &timer) == ESP_OK) {
        esp_timer_start_once(timer, (uint64_t)MAX_AWAKE_MS * 1000);
    }
}

// Prints the device certificate as the TLS stack presents it. register.sh reads it from the
// serial log. It can't use the certificate read by Espressif's utility: AWS IoT identifies a
// certificate by the fingerprint of its exact bytes, and the utility reconstructs the
// compressed certificate with a different Authority Key Identifier than this firmware does.
static void print_device_certificate(void) {
    for (int attempt = 0; attempt < 3; attempt++) {
        const atcacert_def_t *def = NULL;
        mbedtls_x509_crt crt;
        mbedtls_x509_crt_init(&crt);
        if (tng_get_device_cert_def(&def) == 0 && atca_mbedtls_cert_add(&crt, def) == 0) {
            unsigned char b64[801];
            size_t len = 0;
            if (mbedtls_base64_encode(b64, sizeof(b64) - 1, &len, crt.raw.p, crt.raw.len) == 0) {
                b64[len] = '\0';
                printf("-----BEGIN CERTIFICATE-----\n");
                for (size_t i = 0; i < len; i += 64) {
                    printf("%.64s\n", (const char *)b64 + i);
                }
                printf("-----END CERTIFICATE-----\n");
                mbedtls_x509_crt_free(&crt);
                return;
            }
        }
        mbedtls_x509_crt_free(&crt);
        vTaskDelay(pdMS_TO_TICKS(100));
    }
    ESP_LOGE(TAG, "Could not read the device certificate from the secure element");
}

static bool publish(const char *payload) {
    AWS_IoT_Client client;
    IoT_Client_Init_Params init = iotClientInitParamsDefault;
    init.pHostURL = AWS_IOT_ENDPOINT;
    init.port = 8883;
    init.pRootCALocation = aws_root_ca_pem_start;
    // "#" tells the SDK to take the certificate and private key (slot 0) from the secure element
    init.pDeviceCertLocation = "#";
    init.pDevicePrivateKeyLocation = "#0";
    init.mqttCommandTimeout_ms = 20000;
    init.tlsHandshakeTimeout_ms = 5000;
    init.isSSLHostnameVerify = true;
    if (aws_iot_mqtt_init(&client, &init) != SUCCESS) {
        return false;
    }

    IoT_Client_Connect_Params connect = iotClientConnectParamsDefault;
    connect.keepAliveIntervalInSec = 60;
    connect.isCleanSession = true;
    connect.MQTTVersion = MQTT_3_1_1;
    connect.pClientID = CLIENT_ID;
    connect.clientIDLen = strlen(CLIENT_ID);

    IoT_Error_t rc = FAILURE;
    for (int attempt = 1; attempt <= MQTT_CONNECT_ATTEMPTS && rc != SUCCESS; attempt++) {
        rc = aws_iot_mqtt_connect(&client, &connect);
        if (rc != SUCCESS) {
            ESP_LOGE(TAG, "MQTT connect attempt %d failed: %d", attempt, rc);
            vTaskDelay(pdMS_TO_TICKS(1000));
        }
    }
    if (rc != SUCCESS) {
        return false;
    }

    IoT_Publish_Message_Params message = {
        .qos = QOS1,
        .isRetained = 0,
        .payload = (void *)payload,
        .payloadLen = strlen(payload),
    };
    rc = aws_iot_mqtt_publish(&client, TOPIC, strlen(TOPIC), &message);
    aws_iot_mqtt_disconnect(&client);
    return rc == SUCCESS;
}

void app_main(void) {
    start_awake_guard();
    bool timer_wake = woke_from_rtc_timer();
    // Stop the timer and clear its flags, so the RTC interrupt doesn't keep holding the AXP192's
    // power key low and a timer left over from an earlier boot or from UIFlow can't fire
    if (!rtc_stop_and_clear()) {
        ESP_LOGW(TAG, "Could not stop the RTC timer");
    }
    Core2ForAWS_Init();
    axp192_prepare();
    // The backlight is off after Core2ForAWS_Init() (patched in setup.sh). Draw the black
    // background first so the uninitialized panel (white) is never visible.
    style_screen();
    vTaskDelay(pdMS_TO_TICKS(200));
    Core2ForAWS_Display_SetBrightness(DISPLAY_BRIGHTNESS);
    Axp192_EnableDCDC3(1);
    set_led_bars(COLOR_BUSY);

    // After a timer wake-up nobody is registering the device, so skip the log noise
    if (!timer_wake) {
        print_device_certificate();
    }

    env3_reading_t reading;
    if (!env3_init() || !env3_read(&reading)) {
        show_status("ENV III sensor not found on Port A");
        set_led_bars(COLOR_BAD);
    } else {
        int battery = battery_percent();
        show_readings(&reading, battery);
        // Show the result before Wi-Fi starts: Wi-Fi traffic can delay the interrupts that
        // drive the LED bars and scramble their colors
        set_led_bars(comfort_color(&reading));

        char payload[128];
        snprintf(payload, sizeof(payload),
                 "{\"temperature\":%.2f,\"humidity\":%.2f,\"pressure\":%.2f,\"battery\":%d}",
                 reading.temperature, reading.humidity, reading.pressure, battery);
        ESP_LOGI(TAG, "Payload: %s", payload);

        if (!wifi_connect(WIFI_TIMEOUT_MS)) {
            show_status("Wi-Fi connection failed");
        } else if (!publish(payload)) {
            show_status("Publish to AWS IoT failed");
        } else {
            show_status("Published to " TOPIC);
        }
    }

    // Give the result time on screen before powering down
    vTaskDelay(pdMS_TO_TICKS(DISPLAY_MS));
    ESP_LOGI(TAG, "Sleeping for %d s (battery %.2f V, %.1f mA, USB %.2f V)", SLEEP_SECONDS,
             Core2ForAWS_PMU_GetBatVolt(), Core2ForAWS_PMU_GetBatCurrent(), Axp192_GetAcinVolt());
    power_down_peripherals();
    sleep_until_rtc_timer(SLEEP_SECONDS);
}
