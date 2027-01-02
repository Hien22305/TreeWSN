#include <Arduino.h>
#include <Zigbee.h>
#include <nwk/esp_zigbee_nwk.h>
#include <atomic>
#include "Radio.h"
#include "Log.h"
// Keep the Arduino binding observer for other APS traffic.
extern bool zb_apsde_data_indication_handler(esp_zb_apsde_data_ind_t);
namespace radio {
static QueueHandle_t inbox;
static std::atomic<uint32_t> lost{0};
static std::atomic<bool> verbose{cfg::Node != 0};
void setDebug(bool enabled) { verbose = enabled; }
bool debug() { return verbose.load(); }
// Written and read only by the radio receiver task. 127 denotes unknown.
static esp_zb_nwk_neighbor_info_t neighbors[8];
static unsigned neighborCount;
static uint32_t neighborAt;
int neighborRssi(uint16_t address) {
  if (millis() - neighborAt <= 15000)
    for (unsigned i = 0; i < neighborCount; ++i)
      if (neighbors[i].short_addr == address && neighbors[i].rssi < 0) return neighbors[i].rssi;
  return 127;
}
// Keep formatting and Serial work out of the Zigbee callbacks.
struct BeaconEvent {
  uint32_t at, session, seq, length;
  const char* reason;
  uint16_t addr;
  uint8_t status;
  bool raw = false;
  uint16_t dst, profile, cluster;
  uint8_t mode, srcEp, dstEp;
  int lqi;
  const char* confirmation = nullptr;
  uint8_t source = 0;
};
static QueueHandle_t events;
static std::atomic<unsigned> eventDrops{0};
static void note(BeaconEvent e) {
  if (xQueueSend(events, &e, 0) != pdTRUE) ++eventDrops;
}
static void confirmed(esp_zb_apsde_data_confirm_t c) {
  if (c.src_endpoint != cfg::Endpoint) return;
  wsn::Frame f;
  if (c.asdu && c.asdu_length == sizeof f) memcpy(&f, c.asdu, sizeof f);
  BeaconEvent e{millis(), f.session, f.seq, c.asdu_length, nullptr, c.dst_addr.addr_short, c.status};
  if (e.addr != 0xffff) {
    e.confirmation = "APS_CONFIRM";
    if (wsn::valid(f)) {
      e.source = f.kind == wsn::ACK ? f.dst : f.src;
      if (f.kind == wsn::DATA)
        e.confirmation = f.relay == 3 ? "FORWARD_CONFIRM" : "DATA_CONFIRM";
      if (f.kind == wsn::ACK)
        e.confirmation = cfg::Node == 3 ? "ACK_BACK_CONFIRM" : "ACK_CONFIRM";
    }
  }
  note(e);
}
class LabEndpoint : public ZigbeeEP {
 public:
  LabEndpoint() : ZigbeeEP(cfg::Endpoint) {
    _device_id = ESP_ZB_HA_TEST_DEVICE_ID;
    _power_source = ZB_POWER_SOURCE_MAINS;
    _ep_config = {.endpoint = cfg::Endpoint,
                  .app_profile_id = ESP_ZB_AF_HA_PROFILE_ID,
                  .app_device_id = ESP_ZB_HA_TEST_DEVICE_ID,
                  .app_device_version = 0};
    _cluster_list = esp_zb_zcl_cluster_list_create();
    esp_zb_basic_cluster_cfg_t basic{};
    basic.zcl_version = ESP_ZB_ZCL_BASIC_ZCL_VERSION_DEFAULT_VALUE;
    basic.power_source = ESP_ZB_ZCL_BASIC_POWER_SOURCE_DEFAULT_VALUE;
    ESP_ERROR_CHECK(esp_zb_cluster_list_add_basic_cluster(
        _cluster_list, esp_zb_basic_cluster_create(&basic), ESP_ZB_ZCL_CLUSTER_SERVER_ROLE));
  }
};
static LabEndpoint endpoint;
static bool incoming(esp_zb_apsde_data_ind_t in) {
  wsn::Rx rx{};
  bool full = in.asdu && in.asdu_length == sizeof rx.frame;
  if (full) memcpy(&rx.frame, in.asdu, sizeof rx.frame);
  // Snapshot metadata before filtering. Never retain the stack's ASDU pointer.
  if (in.dst_short_addr >= 0xfff8 || in.dst_endpoint == 0xff ||
      (full && rx.frame.kind == wsn::BEACON) || (cfg::Node <= 2 && in.cluster_id == cfg::Cluster)) {
    note({millis(), rx.frame.session, rx.frame.seq, in.asdu_length, nullptr,
          in.src_short_addr, in.status, true, in.dst_short_addr, in.profile_id, in.cluster_id,
          in.dst_addr_mode, in.src_endpoint, in.dst_endpoint, in.lqi});
  }
  auto reject = [&](const char* reason) {
    if (cfg::Node && (rx.frame.kind == wsn::BEACON ||
                      (in.cluster_id == cfg::Cluster && in.dst_short_addr == 0xffff)))
      note({millis(), rx.frame.session, rx.frame.seq, in.asdu_length, reason,
            in.src_short_addr, in.status});
  };
  if (in.dst_endpoint != cfg::Endpoint || in.profile_id != ESP_ZB_AF_HA_PROFILE_ID ||
      in.cluster_id != cfg::Cluster) {
    reject(in.dst_endpoint != cfg::Endpoint ? "DST_EP" :
           in.profile_id != ESP_ZB_AF_HA_PROFILE_ID ? "PROFILE" : "CLUSTER");
    return zb_apsde_data_indication_handler(in);
  }
  if (in.status || !full || in.src_endpoint != cfg::Endpoint) {
    reject(in.status ? "STATUS" : !in.asdu ? "NO_PAYLOAD" : !full ? "LENGTH" : "SRC_EP");
    return true;
  }
  const auto& f = rx.frame;
  if (!wsn::valid(f)) {
    reject(f.magic != 0x534e ? "MAGIC" : f.version != 3 ? "VERSION" :
           !f.session ? "SESSION" : !f.seq ? "SEQ" : f.src != 3 ? "SOURCE" :
           f.error > 3 ? "ERROR" : "FRAME");
    return true;
  }
  rx.at = millis();
  rx.address = in.src_short_addr;
  rx.lqi = in.lqi;
  if (xQueueSend(inbox, &rx, 0) != pdTRUE) {
    ++lost;
    reject("QUEUE_FULL");
  }
  return true;
}
bool begin() {
  events = xQueueCreate(24, sizeof(BeaconEvent));
  if (!events) return false;
  inbox = xQueueCreate(16, sizeof(wsn::Rx));
  if (!inbox || !Zigbee.addEndpoint(&endpoint)) return false;
  Zigbee.setPrimaryChannelMask(1UL << cfg::Channel);
  if (!Zigbee.begin(cfg::Node == 0 ? ZIGBEE_COORDINATOR : ZIGBEE_ROUTER, false)) return false;
  if (debug()) emitLine(R"({"type":"firmware","version":"2.4","id":%u,"tree_strict":%s,"aps_ack":%s})",
           cfg::Node, cfg::TREE_STRICT ? "true" : "false", cfg::ApsAck ? "true" : "false");
#if DEVICE_ID == 0
  esp_zb_lock_acquire(portMAX_DELAY);
  Zigbee.openNetwork(cfg::JoinSeconds);
  esp_zb_lock_release();
#endif
  esp_zb_lock_acquire(portMAX_DELAY);
  esp_zb_aps_data_indication_handler_register(incoming);
  esp_zb_aps_data_confirm_handler_register(confirmed);
  esp_zb_lock_release();
  return true;
}
bool joined() {
  static bool connected = false;
  static uint32_t poll = 0, nextAttempt = millis() + 10000;
  const uint32_t now = millis();
  if ((int32_t)(now - poll) < 0 || !esp_zb_lock_acquire(0)) return connected;
  poll = now + 250;
  bool wasJoined = connected;
  connected = esp_zb_bdb_dev_joined();
  if (wasJoined || connected) nextAttempt = now + 10000;
  // Arduino retries failed steering itself. Only restart idle, unjoined BDB.
  bool check = !connected && (int32_t)(now - nextAttempt) >= 0;
  auto status = esp_zb_get_bdb_commissioning_status();
  bool attempt = check && (status == ESP_ZB_BDB_STATUS_SUCCESS ||
                           status == ESP_ZB_BDB_STATUS_NOT_ON_A_NETWORK ||
                           status == ESP_ZB_BDB_STATUS_CANCELLED);
  esp_err_t result = ESP_OK;
  if (attempt)
    result = esp_zb_bdb_start_top_level_commissioning(ESP_ZB_BDB_MODE_NETWORK_STEERING);
  esp_zb_lock_release();
  if (check) {
    nextAttempt = now + 15000;
    emitLine("%s id=%u ms=%lu bdb=%d result=%d",
             attempt ? (result == ESP_OK ? "REJOIN_START" : "REJOIN_FAILED") : "REJOIN_WAIT",
             cfg::Node, (unsigned long)now, (int)status, result);
  }
  return connected;
}
static void logNetwork(uint32_t now) {
  esp_zb_nwk_info_iterator_t it = ESP_ZB_NWK_INFO_ITERATOR_INIT;
  unsigned count = 0;
  if (!esp_zb_lock_acquire(0)) {
    if (debug()) emitLine(R"({"type":"NETWORK","id":%u,"ms":%lu,"error":"lock_busy"})", cfg::Node, (unsigned long)now);
    return;
  }
  auto addr = esp_zb_get_short_address();
  auto panId = esp_zb_get_pan_id();
  auto ch = esp_zb_get_current_channel();
  esp_err_t status = ESP_OK;
  while (count < 8 && (status = esp_zb_nwk_get_next_neighbor(&it, &neighbors[count])) == ESP_OK)
    ++count;
  esp_zb_lock_release();
  neighborCount = count;
  neighborAt = now;
  if (!debug()) return;
  emitLine(R"({"type":"NETWORK","id":%u,"ms":%lu,"addr":%u,"pan":%u,"channel":%u,"neighbors":%u,"limited":%s,"error":%d,"diag_drop":%u,"rx_drop":%u,"log_drop":%u})",
           cfg::Node, (unsigned long)now, addr, panId, ch, count, count == 8 ? "true" : "false",
           status == ESP_ERR_NOT_FOUND ? 0 : status, eventDrops.load(), lost.load(), logDrops());
  for (unsigned i = 0; i < count; ++i) {
    const auto& n = neighbors[i];
    emitLine(R"({"type":"NEIGHBOR","id":%u,"ms":%lu,"addr":%u,"lqi":%u,"rssi":%d,"age":%u,"relationship":%u,"cost":%u})",
             cfg::Node, (unsigned long)now, n.short_addr, n.lqi, n.rssi, n.age, n.relationship, n.outgoing_cost);
  }
}
bool receive(wsn::Rx& r) {
  static uint32_t nextLog, nextNetwork;
  uint32_t now = millis();
  if ((int32_t)(now - nextNetwork) >= 0) {
    nextNetwork = now + 10000;
    logNetwork(now);
  }
  BeaconEvent e;
  if ((int32_t)(now - nextLog) >= 0 && xQueueReceive(events, &e, 0) == pdTRUE) {
    if (!debug()) return xQueueReceive(inbox, &r, 0) == pdTRUE;
    nextLog = now + 40;
    if (e.confirmation)
      emitLine(R"({"type":"%s","ms":%lu,"device":%u,"id":%u,"addr":%u,"session":%lu,"seq":%lu,"status":%u})",
               e.confirmation, (unsigned long)e.at, cfg::Node, e.source, e.addr,
               (unsigned long)e.session, (unsigned long)e.seq, e.status);
    else if (e.raw)
      emitLine(R"({"type":"APS_RAW","id":%u,"ms":%lu,"src":%u,"dst":%u,"mode":%u,"src_ep":%u,"dst_ep":%u,"profile":%u,"cluster":%u,"len":%lu,"status":%u,"lqi":%d,"session":%lu,"seq":%lu})",
               cfg::Node, (unsigned long)e.at, e.addr, e.dst, e.mode, e.srcEp, e.dstEp, e.profile,
               e.cluster, (unsigned long)e.length, e.status, e.lqi, (unsigned long)e.session, (unsigned long)e.seq);
    else
      emitLine("%s ms=%lu id=%u addr=%u session=%lu seq=%lu status=0x%02x len=%lu reason=%s diag_drop=%u",
             e.reason ? "BEACON_REJECT" : "BEACON_CONFIRM", (unsigned long)e.at, cfg::Node, e.addr,
             (unsigned long)e.session, (unsigned long)e.seq, e.status, (unsigned long)e.length,
             e.reason ? e.reason : "APS", eventDrops.load());
  }
  return xQueueReceive(inbox, &r, 0) == pdTRUE;
}
uint32_t drops() { return lost.load(); }
bool send(wsn::Frame f, uint16_t target) {
  esp_zb_apsde_data_req_t req{};
  req.dst_addr_mode = ESP_ZB_APS_ADDR_MODE_16_ENDP_PRESENT;
  req.dst_addr.addr_short = target;
  req.dst_endpoint = req.src_endpoint = cfg::Endpoint;
  req.profile_id = ESP_ZB_AF_HA_PROFILE_ID;
  req.cluster_id = cfg::Cluster;
  req.asdu_length = sizeof f;
  req.asdu = reinterpret_cast<uint8_t*>(&f);
  // One end-to-end ACK deadline. Avoid APS retries outliving that transaction.
  req.tx_options = cfg::ApsAck && target != 0xffff ? ESP_ZB_APSDE_TX_OPT_ACK_TX : 0;
  req.radius = 1;
  if (!esp_zb_lock_acquire(pdMS_TO_TICKS(200))) {
    if (f.kind == wsn::BEACON)
      emitLine("BEACON_TX ms=%lu id=3 session=%lu seq=%lu queued=0 reason=LOCK_TIMEOUT",
               (unsigned long)millis(), (unsigned long)f.session, (unsigned long)f.seq);
    return false;
  }
  auto status = esp_zb_aps_data_request(&req);
  esp_zb_lock_release();
  if (f.kind == wsn::BEACON)
    emitLine("BEACON_TX ms=%lu id=3 session=%lu seq=%lu queued=%d status=%d",
             (unsigned long)millis(), (unsigned long)f.session, (unsigned long)f.seq,
             status == ESP_OK, (int)status);
  return status == ESP_OK;
}
uint8_t channel() {
  esp_zb_lock_acquire(portMAX_DELAY);
  auto c = esp_zb_get_current_channel();
  esp_zb_lock_release();
  return c;
}
uint16_t pan() {
  esp_zb_lock_acquire(portMAX_DELAY);
  auto p = esp_zb_get_pan_id();
  esp_zb_lock_release();
  return p;
}
}  // namespace radio
