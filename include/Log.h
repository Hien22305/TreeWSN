#pragma once
void startLog();
void emitLine(const char* format, ...) __attribute__((format(printf, 1, 2)));
unsigned logDrops();
