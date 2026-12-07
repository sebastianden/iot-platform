// M5Stack ENV III unit: SHT30 (temperature, humidity) + QMP6988 (pressure).
// QMP6988 compensation is ported from https://github.com/m5stack/M5Unit-ENV (QMP6988.cpp).

#include <stdint.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_log.h"

#include "core2forAWS.h"
#include "env3.h"

#define SHT30_ADDR 0x44
#define QMP6988_ADDR 0x70

#define QMP6988_REG_CALIBRATION 0xA0
#define QMP6988_REG_CONFIG 0xF1
#define QMP6988_REG_CTRL_MEAS 0xF4
#define QMP6988_REG_DATA 0xF7
#define QMP6988_REG_RESET 0xE0

static const char *TAG = "ENV3";

static I2CDevice_t sht30;
static I2CDevice_t qmp6988;

// QMP6988 calibration coefficients converted to fixed point (see datasheet)
static struct {
    int32_t a0, b00, a1, a2;
    int64_t bt1, bt2, bp1, b11, bp2, b12, b21, bp3;
} k;

static bool qmp6988_load_calibration(void) {
    uint8_t c[25];
    for (int i = 0; i < sizeof(c); i++) {
        if (Core2ForAWS_Port_A_I2C_Read(qmp6988, QMP6988_REG_CALIBRATION + i, &c[i], 1) != ESP_OK) {
            return false;
        }
    }

    // a0 and b00 are signed 20-bit values; shifting left then right sign-extends them
    k.a0 = (int32_t)(((uint32_t)c[18] << 24) | (c[19] << 16) | ((c[24] & 0x0f) << 12)) >> 12;
    k.b00 = (int32_t)(((uint32_t)c[0] << 24) | (c[1] << 16) | ((c[24] >> 4) << 12)) >> 12;

    k.a1 = 3608L * (int16_t)((c[20] << 8) | c[21]) - 1731677965L;
    k.a2 = 16889L * (int16_t)((c[22] << 8) | c[23]) - 87619360L;
    k.bt1 = 2982LL * (int16_t)((c[2] << 8) | c[3]) + 107370906LL;
    k.bt2 = 329854LL * (int16_t)((c[4] << 8) | c[5]) + 108083093LL;
    k.bp1 = 19923LL * (int16_t)((c[6] << 8) | c[7]) + 1133836764LL;
    k.b11 = 2406LL * (int16_t)((c[8] << 8) | c[9]) + 118215883LL;
    k.bp2 = 3079LL * (int16_t)((c[10] << 8) | c[11]) - 181579595LL;
    k.b12 = 6846LL * (int16_t)((c[12] << 8) | c[13]) + 85590281LL;
    k.b21 = 13836LL * (int16_t)((c[14] << 8) | c[15]) + 79333336LL;
    k.bp3 = 2915LL * (int16_t)((c[16] << 8) | c[17]) + 157155561LL;
    return true;
}

// Compensated temperature in 1/256 °C
static int16_t qmp6988_compensate_temperature(int32_t dt) {
    int64_t wk1 = (int64_t)k.a1 * dt;
    int64_t wk2 = ((int64_t)k.a2 * dt) >> 14;
    wk2 = (wk2 * dt) >> 10;
    wk2 = ((wk1 + wk2) / 32767) >> 19;
    return (int16_t)((k.a0 + wk2) >> 4);
}

// Compensated pressure in 1/16 Pa
static int32_t qmp6988_compensate_pressure(int32_t dp, int16_t tx) {
    int64_t wk1, wk2, wk3;

    wk1 = k.bt1 * tx;
    wk2 = (k.bp1 * dp) >> 5;
    wk1 += wk2;
    wk2 = (k.bt2 * tx) >> 1;
    wk2 = (wk2 * tx) >> 8;
    wk3 = wk2;
    wk2 = (k.b11 * tx) >> 4;
    wk2 = (wk2 * dp) >> 1;
    wk3 += wk2;
    wk2 = (k.bp2 * dp) >> 13;
    wk2 = (wk2 * dp) >> 1;
    wk3 += wk2;
    wk1 += wk3 >> 14;
    wk2 = k.b12 * tx;
    wk2 = (wk2 * tx) >> 22;
    wk2 = (wk2 * dp) >> 1;
    wk3 = wk2;
    wk2 = (k.b21 * tx) >> 6;
    wk2 = (wk2 * dp) >> 23;
    wk2 = (wk2 * dp) >> 1;
    wk3 += wk2;
    wk2 = (k.bp3 * dp) >> 12;
    wk2 = (wk2 * dp) >> 23;
    wk2 = wk2 * dp;
    wk3 += wk2;
    wk1 += wk3 >> 15;
    wk1 /= 32767L;
    wk1 >>= 11;
    wk1 += k.b00;
    return (int32_t)wk1;
}

static bool qmp6988_init(void) {
    uint8_t reset = 0xE6, zero = 0x00;
    Core2ForAWS_Port_A_I2C_Write(qmp6988, QMP6988_REG_RESET, &reset, 1);
    vTaskDelay(pdMS_TO_TICKS(20));
    Core2ForAWS_Port_A_I2C_Write(qmp6988, QMP6988_REG_RESET, &zero, 1);

    if (!qmp6988_load_calibration()) {
        return false;
    }

    uint8_t filter = 0x02;    // IIR filter coefficient 4
    uint8_t ctrl_meas = 0x33; // temperature 1x, pressure 8x oversampling, normal mode
    return Core2ForAWS_Port_A_I2C_Write(qmp6988, QMP6988_REG_CONFIG, &filter, 1) == ESP_OK &&
           Core2ForAWS_Port_A_I2C_Write(qmp6988, QMP6988_REG_CTRL_MEAS, &ctrl_meas, 1) == ESP_OK;
}

static bool qmp6988_read(float *pressure_hpa) {
    uint8_t d[6];
    if (Core2ForAWS_Port_A_I2C_Read(qmp6988, QMP6988_REG_DATA, d, sizeof(d)) != ESP_OK) {
        return false;
    }
    int32_t dp = (int32_t)(((uint32_t)d[0] << 16) | (d[1] << 8) | d[2]) - 8388608;
    int32_t dt = (int32_t)(((uint32_t)d[3] << 16) | (d[4] << 8) | d[5]) - 8388608;

    int16_t tx = qmp6988_compensate_temperature(dt);
    *pressure_hpa = qmp6988_compensate_pressure(dp, tx) / 16.0f / 100.0f;
    return true;
}

static bool sht30_read(float *temperature, float *humidity) {
    // Single shot, high repeatability, no clock stretching: command 0x2400
    uint8_t cmd_lsb = 0x00;
    if (Core2ForAWS_Port_A_I2C_Write(sht30, 0x24, &cmd_lsb, 1) != ESP_OK) {
        return false;
    }
    vTaskDelay(pdMS_TO_TICKS(20));

    // Temperature MSB, LSB, CRC, humidity MSB, LSB, CRC
    uint8_t d[6];
    if (Core2ForAWS_Port_A_I2C_Read(sht30, I2C_NO_REG, d, sizeof(d)) != ESP_OK) {
        return false;
    }
    *temperature = -45.0f + 175.0f * ((d[0] << 8) | d[1]) / 65535.0f;
    *humidity = 100.0f * ((d[3] << 8) | d[4]) / 65535.0f;
    return true;
}

bool env3_init(void) {
    sht30 = Core2ForAWS_Port_A_I2C_Begin(SHT30_ADDR, PORT_A_I2C_STANDARD_BAUD);
    qmp6988 = Core2ForAWS_Port_A_I2C_Begin(QMP6988_ADDR, PORT_A_I2C_STANDARD_BAUD);

    if (!qmp6988_init()) {
        ESP_LOGE(TAG, "QMP6988 not found on Port A");
        return false;
    }
    // Let the QMP6988 complete its first measurement
    vTaskDelay(pdMS_TO_TICKS(100));
    return true;
}

bool env3_read(env3_reading_t *out) {
    if (!sht30_read(&out->temperature, &out->humidity)) {
        ESP_LOGE(TAG, "SHT30 read failed");
        return false;
    }
    if (!qmp6988_read(&out->pressure)) {
        ESP_LOGE(TAG, "QMP6988 read failed");
        return false;
    }
    return true;
}
