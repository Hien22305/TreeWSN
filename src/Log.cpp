#include <Arduino.h>
#include <atomic>
#include "Log.h"
struct Line {
  char text[1152];
};
static QueueHandle_t lines;
static std::atomic<unsigned> omitted{0};
static void writer(void*) {
  Line line;
  for (;;)
    if (xQueueReceive(lines, &line, portMAX_DELAY) == pdTRUE) Serial.println(line.text);
}
void startLog() {
  Serial.begin(115200);
  lines = xQueueCreate(12, sizeof(Line));
  if (!lines || xTaskCreate(writer, "Serial", 4096, nullptr, 1, nullptr) != pdPASS) abort();
}
unsigned logDrops() { return omitted.load(); }
void emitLine(const char* fmt, ...) {
  Line l;
  va_list ap;
  va_start(ap, fmt);
  int n = vsnprintf(l.text, sizeof l.text, fmt, ap);
  va_end(ap);
  if (n < 0 || n >= (int)sizeof l.text || xQueueSend(lines, &l, 0) != pdTRUE) ++omitted;
}
