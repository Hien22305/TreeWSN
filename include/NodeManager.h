#pragma once
#include "Protocol.h"
namespace wsn {
enum class Result { Fresh, Duplicate, Stale };
struct NodeState {
  uint32_t session = 0, previousSession = 0, lastSeen = 0, first = 0, highest = 0, received = 0,
           duplicates = 0, outOfOrder = 0, latePackets = 0, lastRttSeq = 0;
  uint32_t offlineAt = 0, probeSeq = 0, probeAt = 0, recoveryCount = 0, recoveryMs = 0;
  uint64_t bitmap = 0;
  uint32_t timeout = cfg::Offline;
  bool online = false, recovering = false, latest = false, newRtt = false;
  uint32_t span() const { return highest ? highest - first + 1 : 0; }
  uint32_t gaps() const { return span() - received; }
  Result accept(const Frame& f, uint32_t now);
  bool expire(uint32_t now);
};
}  // namespace wsn
