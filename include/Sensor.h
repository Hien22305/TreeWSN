#pragma once
#include "Protocol.h"
void startSensor();
bool nextSample(wsn::Frame& frame);
void sampleNow();
