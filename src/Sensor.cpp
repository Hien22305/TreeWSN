#include <Arduino.h>
#include <Wire.h>
#include "Sensor.h"
static QueueHandle_t samples;
static uint8_t crc(const uint8_t* data) {
  uint8_t c = 0xff;
  for (int j = 0; j < 2; j++) {
    c ^= data[j];
    for (int k = 0; k < 8; k++) c = (c & 128) ? (c << 1) ^ 0x31 : c << 1;
  }
  return c;
}
static uint8_t measure(wsn::Frame& f) {
  // Single shot, high repeatability, no clock stretching.
  for (uint8_t addr : {0x44, 0x45}) {
    Wire.beginTransmission(addr);
    Wire.write(0x24);
    Wire.write(0x00);
    if (Wire.endTransmission() != 0) continue;
    delay(20);
    if (Wire.requestFrom(addr, (size_t)6) != 6) return 2;
    uint8_t b[6];
    for (auto& x : b) x = Wire.read();
    if (crc(b) != b[2] || crc(b + 3) != b[5]) return 3;
    uint32_t t = b[0] * 256 + b[1], h = b[3] * 256 + b[4];
    f.temp100 = (int32_t)((17500 * t + 32767) / 65535) - 4500;
    f.rh100 = (10000 * h + 32767) / 65535;
    return 0;
  }
  return 1;
}
static void sensorTask(void*) {
  bool ready = false;
  uint32_t notice;
  for (;;) {
    xTaskNotifyWait(0, UINT32_MAX, &notice, portMAX_DELAY);
    if (!ready) {
      ready = Wire.begin(cfg::SDApin, cfg::SCLpin, 100000);
      Wire.setTimeOut(50);
    }
    wsn::Frame f;
    f.sampleMs = millis();
    f.error = ready ? measure(f) : 1;
    xQueueOverwrite(samples, &f);
  }
}
static TaskHandle_t reader;
void sampleNow() { xTaskNotify(reader, 1, eSetValueWithOverwrite); }
void startSensor() {
  samples = xQueueCreate(1, sizeof(wsn::Frame));
  if (!samples || xTaskCreate(sensorTask, "SHT30", 4096, nullptr, 2, &reader) != pdPASS) abort();
}
bool nextSample(wsn::Frame& frame) { return xQueueReceive(samples, &frame, 0) == pdTRUE; }
