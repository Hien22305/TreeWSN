#include <Arduino.h>
#include <atomic>
#include "Config.h"
#include "StatusLED.h"
static std::atomic<bool> enabled{true};
void enableLED(bool on) { enabled = on; }
static std::atomic<Light> mode{BOOT};
static std::atomic<uint32_t> lastPulse{0};
void show(Light value) { mode.store(value); }
void pulse() { lastPulse.store(millis()); }
static void ledTask(void*) {
  uint32_t old = ~0u;
  for (;;) {
    const auto now = millis();
    bool on = now % 1000 < 300;
    uint32_t color = 0;
    const Light state = mode.load();
    switch (state) {
      case REJOINING:
        color = now % 400 < 150 ? 0x000012 : 0;
        break;
      case RECOVERING:
        color = on ? 0x140500 : 0;
        break;
      case PARTIAL_NET:
        color = 0x0a0a00;
        break;
      case BOOT:
        color = 0x080808;
        break;
      case SEARCH:
        color = on ? 0x000012 : 0;
        break;
      case READY:
        color = 0x000200;
        break;
      case LOST:
        color = on ? 0x120000 : 0;
        break;
      case SENSOR_FAIL:
        color = on ? 0x100800 : 0;
        break;
      case JOIN:
        color = 0x080008;
        break;
    }
    if (state == READY && now - lastPulse.load() < 100 && now >= 100) color = 0x001800;
    if (!enabled) color = 0;
    if (old != color) {
      rgbLedWrite(cfg::Pixel, color >> 16, color >> 8, color);
      old = color;
    }
    delay(25);
  }
}
void startLED() {
  if (cfg::Pixel >= 0 && xTaskCreate(ledTask, "LED", 3072, nullptr, 1, nullptr) != pdPASS) abort();
}
