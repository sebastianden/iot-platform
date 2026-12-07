// Reads the ENV III unit, shows the values, publishes them to AWS IoT Core
// and deep sleeps for an hour. TLS uses the key in the ATECC608 secure element.

#include <stdio.h>
#include <string.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"
#include "esp_sleep.h"

#include "aws_iot_mqtt_client_interface.h"
#include "core2forAWS.h"

#include "env3.h"
#include "secrets.h"
#include "wifi.h"

#define CLIENT_ID "core2"
#define TOPIC "iot/core2"
#define SLEEP_SECONDS 3600
#define WIFI_TIMEOUT_MS 30000
#define MQTT_CONNECT_ATTEMPTS 5

static const char *TAG = "MAIN";

extern const char aws_root_ca_pem_start[] asm("_binary_aws_root_ca_pem_start");

static lv_obj_t *add_label(int y) {
    lv_obj_t *label = lv_label_create(lv_scr_act(), NULL);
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

static bool is_comfortable(const env3_reading_t *r) {
    return r->temperature >= 19 && r->temperature <= 21 &&
           r->humidity >= 40 && r->humidity <= 60;
}

static void set_led_bars(uint32_t color) {
    Core2ForAWS_Sk6812_SetSideColor(SK6812_SIDE_LEFT, color);
    Core2ForAWS_Sk6812_SetSideColor(SK6812_SIDE_RIGHT, color);
    Core2ForAWS_Sk6812_Show();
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
    Core2ForAWS_Init();
    Core2ForAWS_Display_SetBrightness(30);

    env3_reading_t reading;
    if (!env3_init() || !env3_read(&reading)) {
        show_status("ENV III sensor not found on Port A");
        set_led_bars(0xff0000);
    } else {
        int battery = battery_percent();
        show_readings(&reading, battery);
        set_led_bars(is_comfortable(&reading) ? 0x33cc00 : 0xff0000);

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

    // Give the display time to refresh before sleeping
    vTaskDelay(pdMS_TO_TICKS(4000));
    ESP_LOGI(TAG, "Sleeping for %d s", SLEEP_SECONDS);
    esp_deep_sleep((uint64_t)SLEEP_SECONDS * 1000000);
}
