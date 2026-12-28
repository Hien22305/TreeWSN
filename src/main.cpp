#include <Arduino.h>
#include "Sensor.h"
#include "ZigbeeNode.h"
#include "ZigbeeGateway.h"
#include "StatusLED.h"
#include "Log.h"
void setup() {
  startLog();
  startLED();
#if DEVICE_ID == 0
  startGateway();
#else
  startSensor();
  startNode();
#endif
}
void loop() { delay(1000); }
