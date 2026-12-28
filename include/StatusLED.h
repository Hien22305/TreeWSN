#pragma once
enum Light { BOOT, SEARCH, READY, LOST, SENSOR_FAIL, JOIN, RECOVERING, PARTIAL_NET, REJOINING };
void startLED();
void show(Light state);
void pulse();
void enableLED(bool on);
