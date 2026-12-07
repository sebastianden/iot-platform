#pragma once

#include <stdbool.h>

// Connects to the Wi-Fi from secrets.h. Returns false if not connected within timeout_ms.
bool wifi_connect(int timeout_ms);
