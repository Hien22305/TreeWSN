#pragma once
#include "Config.h"
#include <cstring>
namespace wsn {
// Wire v2. Little endian, fixed-width integers. No pointer or float on air.
enum Kind : uint8_t { DATA = 1, ACK = 2, BEACON = 3 };
struct __attribute__((packed)) Frame {
  uint16_t magic = 0x534e;
  uint8_t version = 2, kind = DATA, src = cfg::Node, dst = cfg::Gateway;
  uint8_t relay = 0xff, hops = 1;
  uint32_t session = 0, seq = 0, sampleMs = 0;
  int16_t temp100 = 0;
  uint16_t rh100 = 0;
  uint8_t error = 0;              // 0 OK, 1 no I2C device, 2 short read, 3 CRC
  uint16_t previousRtt = 0xffff;  // last success, milliseconds
  uint32_t previousSeq = 0;
  uint32_t clockMs = 0, revision = 0;
  uint16_t interval = 2000;
  uint8_t tree = 1, led = 1, firstLqi = 0;
};
static_assert(sizeof(Frame) == 44);
struct Rx {
  Frame frame;
  uint32_t at;
  uint16_t address;
  int lqi;
};
inline bool valid(const Frame& f) {
  if (f.magic != 0x534e || f.version != 2 || !f.session || !f.seq ||
      (f.relay == 3 ? f.hops != 2 : (f.relay != 255 || f.hops != 1)) || f.error > 3)
    return false;
  if (f.kind == BEACON) return f.src == 3;
  if (f.interval < 2000 || f.interval > 60000 || f.tree > 1 || f.led > 1) return false;
  if (!f.error && (f.temp100 < -4500 || f.temp100 > 13000 || f.rh100 > 10000)) return false;
  if (f.kind == DATA) return f.dst == 0 && f.src >= 1 && f.src <= cfg::MaxNodes;
  return f.kind == ACK && f.src == 0 && f.dst >= 1 && f.dst <= cfg::MaxNodes;
}
inline Frame reply(Frame f) {
  f.kind = ACK;
  f.dst = f.src;
  f.src = 0;
  return f;
}
inline bool matches(const Frame& a, const Frame& s) {
  return valid(a) && a.kind == ACK && a.dst == s.src && a.session == s.session && a.seq == s.seq;
}
}  // namespace wsn
