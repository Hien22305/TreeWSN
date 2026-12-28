#include "NodeManager.h"
namespace wsn {
// Window counts unique packets even if a late packet fills a hole.
Result NodeState::accept(const Frame& f, uint32_t now) {
  if (f.session != session) {
    if (f.session == previousSession) return Result::Stale;
    NodeState next;
    next.previousSession = session;
    next.session = f.session;
    next.first = next.highest = f.seq;
    next.recovering = recovering;
    next.offlineAt = offlineAt;
    next.recoveryCount = recoveryCount;
    *this = next;
  }
  if (f.seq > highest) {
    uint32_t delta = f.seq - highest;
    bitmap = delta >= 64 ? 0 : (bitmap << delta);
    highest = f.seq;
  }
  uint32_t age = highest - f.seq;
  if (age >= 64) {
    ++latePackets;
    return Result::Stale;
  }
  uint64_t bit = 1ULL << age;
  if (bitmap & bit) {
    ++duplicates;
    return Result::Duplicate;
  }
  bitmap |= bit;
  if (f.seq < first) first = f.seq;
  ++received;
  latest = age == 0;
  newRtt = false;
  if (!latest) {
    ++outOfOrder;
    ++latePackets;
    return Result::Fresh;
  }
  lastSample = f;
  lastDataAt = now;
  newRtt = f.previousSeq > lastRttSeq && f.previousSeq < f.seq &&
           f.previousRtt <= cfg::AckLimit;
  if (newRtt) lastRttSeq = f.previousSeq;
  // After an outage require proof of an ACK for a post-outage DATA.
  if (recovering) {
    if (!probeSeq) probeSeq = f.seq;
    probeAt = now;
    if (!newRtt || f.previousSeq < probeSeq) return Result::Fresh;
    recovering = false;
    recoveryMs = now - offlineAt;
    ++recoveryCount;
  }
  lastSeen = now;
  online = true;
  return Result::Fresh;
}
bool NodeState::expire(uint32_t now) {
  if (recovering && probeSeq && now - probeAt >= timeout) probeSeq = 0;
  if (!online || now - lastSeen < timeout) return false;
  online = false;
  recovering = true;
  offlineAt = now;
  probeSeq = 0;
  return true;
}
}  // namespace wsn
