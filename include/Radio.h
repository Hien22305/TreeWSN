#pragma once
#include "Protocol.h"
namespace radio {
void setDebug(bool enabled);
bool debug();
int neighborRssi(uint16_t address);
bool begin();
bool joined();
bool send(wsn::Frame frame, uint16_t target);
bool receive(wsn::Rx& rx);
uint32_t drops();
uint8_t channel();
uint16_t pan();
}  // namespace radio
