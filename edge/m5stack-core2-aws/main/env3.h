#pragma once

#include <stdbool.h>

typedef struct {
    float temperature; // °C (SHT30)
    float humidity;    // %RH (SHT30)
    float pressure;    // hPa (QMP6988)
} env3_reading_t;

// M5Stack ENV III unit on Port A. Call env3_init() once before env3_read().
bool env3_init(void);
bool env3_read(env3_reading_t *out);
