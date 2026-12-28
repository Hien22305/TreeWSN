#pragma once
#include <stdint.h>
namespace cfg {
constexpr uint8_t Node = DEVICE_ID, Gateway = 0, MaxNodes = 3;
constexpr bool TREE_STRICT = true;
constexpr bool ApsAck = false;  // Set true for comparison with the previous per-hop retry policy.
constexpr uint32_t BeaconExpiry = 11500;
constexpr int SDApin = 23, SCLpin = 22, Pixel = 8;  // -1 disables RGB
constexpr unsigned Period = 2000, AckLimit = 1500, Offline = 7500;
constexpr uint8_t Channel = 20, Endpoint = 10, JoinSeconds = 120;
constexpr uint16_t Cluster = 0xfc11;
static_assert(Node >= 0 && Node <= MaxNodes && Period > AckLimit && Offline > Period);
}  // namespace cfg
