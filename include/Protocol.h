#pragma once
#include "Config.h"
#include <cstring>
#include <cstddef>
namespace wsn {
// Wire v3. Little endian, fixed-width integers. No pointer or float on air.
enum Kind : uint8_t { DATA = 1, ACK = 2, BEACON = 3, STATS = 4, PROBE = 5, PROBE_REPLY = 6 };
struct __attribute__((packed)) Frame {
  uint16_t magic = 0x534e;
  uint8_t version = 3, kind = DATA, src = cfg::Node, dst = cfg::Gateway;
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
  // DATA: estimated gateway time at acquisition. ACK: gateway receive time.
  uint32_t networkMs = UINT32_MAX;
};
static_assert(sizeof(Frame) == 48);
// STATS shares the 16-byte header. seq is source uptime at snapshot, not a DATA sequence.
struct Counters {
  uint32_t queued, skipped, errors, ackOK, timeouts, recoveries, recoveryMs;
};
static_assert(offsetof(Frame, sampleMs) == 16 && sizeof(Counters) == offsetof(Frame, networkMs) - 16);
inline Counters counters(const Frame& f) {
  Counters c;
  memcpy(&c, reinterpret_cast<const uint8_t*>(&f) + 16, sizeof c);
  return c;
}
inline Frame statsFrame(uint32_t session, uint32_t now, const Counters& c) {
  Frame f;
  f.kind = STATS;
  f.session = session;
  f.seq = now;
  memcpy(reinterpret_cast<uint8_t*>(&f) + 16, &c, sizeof c);
  return f;
}
// DATA only. ACK replaces this field with the Gateway clock as in v2.1.
inline uint32_t firstLink(uint16_t addr, int rssi) {
  return 0xa5000000u | (uint32_t(uint8_t(rssi)) << 16) | addr;
}
struct Rx {
  Frame frame;
  uint32_t at;
  uint16_t address;
  int lqi;
};
inline bool valid(const Frame& f) {
  if (f.magic != 0x534e || f.version != 3 || !f.session || !f.seq ||
      (f.relay == 3 ? f.hops != 2 : (f.relay != 255 || f.hops != 1)))
    return false;
  if (f.kind == PROBE || f.kind == PROBE_REPLY) {
    uint8_t child = f.kind == PROBE ? f.src : f.dst;
    uint8_t parent = f.kind == PROBE ? f.dst : f.src;
    return f.relay == 255 && child >= 1 && child <= 3 && parent == (child == 3 ? 0 : 3);
  }
  if (f.kind == STATS) {
    auto c = counters(f);
    return f.dst == 0 && f.src >= 1 && f.src <= cfg::MaxNodes && !(f.src == 3 && f.relay == 3) &&
           c.ackOK <= c.queued && c.timeouts <= c.queued - c.ackOK;
  }
  if (f.error > 3) return false;
  if (f.kind == BEACON) return f.src == 3;
  if (f.interval < 2000 || f.interval > 60000 || f.tree > 1 || f.led > 1) return false;
  if (!f.error && (f.temp100 < -4500 || f.temp100 > 13000 || f.rh100 > 10000)) return false;
  if (f.kind == DATA) return f.dst == 0 && f.src >= 1 && f.src <= cfg::MaxNodes;
  return f.kind == ACK && f.src == 0 && f.dst >= 1 && f.dst <= cfg::MaxNodes;
}
inline Frame probeReply(Frame f) {
  f.kind = PROBE_REPLY;
  f.dst = f.src;
  f.src = f.dst == 3 ? 0 : 3;
  return f;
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
