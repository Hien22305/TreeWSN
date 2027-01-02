#include <Arduino.h>
#include "Radio.h"
#include "Log.h"
#include "StatusLED.h"
#include "NodeManager.h"
#include "ZigbeeGateway.h"
#ifndef ZIGBEE_MODE_ZCZR
#error Select coordinator
#endif
using namespace wsn;
static NodeState nodes[cfg::MaxNodes + 1];
static SemaphoreHandle_t guard;
static uint32_t started;
static Frame desired[4];
struct Command {
  uint32_t revision = 0, deadline = 0;
  bool pending = false, expired = false;
};
static Command commandsById[4];
static bool applied(const Frame& f, const Frame& d) {
  return f.revision == d.revision && f.tree == d.tree && f.interval == d.interval && f.led == d.led;
}
static void configReply(unsigned id, const char* status) {
  const Frame& d = desired[id];
  emitLine(R"({"type":"config","id":%u,"gw_ms":%lu,"status":"%s","mode":"%s","interval_ms":%u,"led":%u,"revision":%lu})",
           id, (unsigned long)millis(), status, d.tree ? "TREE" : "STAR", d.interval, d.led,
           (unsigned long)d.revision);
}
static void expireCommands(uint32_t now) {
  for (unsigned i = 1; i <= cfg::MaxNodes; ++i) {
    Command& c = commandsById[i];
    if (c.pending && (int32_t)(now - c.deadline) >= 0) {
      c.pending = false;
      c.expired = true;
      configReply(i, "EXPIRED");
    }
  }
}
static void command(const char* line) {
  if (!strcmp(line, "DEBUG ON") || !strcmp(line, "DEBUG OFF")) {
    radio::setDebug(!strcmp(line, "DEBUG ON"));
    emitLine(R"({"type":"event","event":"DEBUG","gw_ms":%lu,"enabled":%s})",
             (unsigned long)millis(), radio::debug() ? "true" : "false");
    return;
  }
  unsigned id, ms, led, rev;
  char mode[8], extra;
  unsigned words = 0;
  for (const char* it = line; *it; ++it)
    if (*it != ' ' && (it == line || it[-1] == ' ')) ++words;
  if (words != 6 || strpbrk(line, "+-") || sscanf(line, "SET %1u %7s %5u %1u %9u %c", &id, mode, &ms, &led, &rev, &extra) != 5 ||
      id < 1 || id > 3 || ms < 2000 || ms > 60000 || led > 1 || !rev ||
      (strcmp(mode, "TREE") && strcmp(mode, "STAR"))) {
    emitLine(R"({"type":"config","status":"REJECTED","code":"bad_command"})");
    return;
  }
  Command& c = commandsById[id];
  if ((cfg::TREE_STRICT && !strcmp(mode, "STAR")) || rev <= c.revision) {
    emitLine(R"({"type":"config","id":%u,"revision":%u,"last_revision":%lu,"status":"REJECTED","code":"%s"})",
             id, rev, (unsigned long)c.revision, !strcmp(mode, "STAR") && cfg::TREE_STRICT ? "tree_strict" : "old_revision");
    return;
  }
  if (c.pending) configReply(id, "SUPERSEDED");
  unsigned previous = max((unsigned)nodes[id].lastSample.interval, (unsigned)desired[id].interval);
  uint32_t wait = 3UL * max(ms, previous) + cfg::AckLimit;
  c = {rev, uint32_t(millis() + wait), true, false};
  Frame& d = desired[id];
  d.tree = !strcmp(mode, "TREE");
  d.interval = ms;
  d.revision = rev;
  d.led = led;
  configReply(id, "PENDING");
}
static void commands() {
  static char line[96];
  static size_t n = 0;
  for (int budget = 96; budget && Serial.available(); --budget) {
    int c = Serial.read();
    if (c == '\r') continue;
    if (c != '\n') {
      if (n < sizeof line) line[n++] = c;
      continue;
    }
    if (n >= sizeof line || memchr(line, 0, n)) command("");
    else {
      line[n] = 0;
      command(line);
    }
    n = 0;
  }
}
static const char* role(unsigned id) { return id == 3 ? "RELAY" : "SENSOR"; }
static const char* sensorStatus(uint8_t code) {
  static const char* names[] = {"OK", "I2C_ERROR", "SHORT_READ", "CRC_ERROR"};
  return names[code];
}
// RSSI is a neighbor-table observation. LQI belongs to this received frame.
static void linkFields(char (&out)[256], const Frame& f, uint16_t addr, int rssi, int lqi) {
  char source[8] = "null", first[8] = "null", last[8] = "null", firstLqi[8] = "null";
  if (f.relay == 3) {
    snprintf(firstLqi, sizeof firstLqi, "%u", f.firstLqi);
    if ((f.clockMs >> 24) == 0xa5) {
      snprintf(source, sizeof source, "%u", (unsigned)(f.clockMs & 0xffff));
      int8_t dbm = (int8_t)(f.clockMs >> 16);
      if (dbm < 0) snprintf(first, sizeof first, "%d", dbm);
    }
  } else snprintf(source, sizeof source, "%u", addr);
  if (rssi < 0) snprintf(last, sizeof last, "%d", rssi);
  snprintf(out, sizeof out,
           R"("source_addr":%s,"last_hop_addr":%u,"rssi_source_router":%s,"rssi_last_hop":%s,"lqi_last_hop":%d,"first_hop_lqi":%s)",
           source, addr, first, last, lqi, firstLqi);
}
static void nodeStatus(unsigned id, const NodeState& n, uint32_t now) {
  if (!n.session) {
    emitLine(R"({"type":"node_status","id":%u,"gw_ms":%lu,"role":"%s","status":"NEVER_SEEN","online":false,"route":null,"last_seen_ms":null,"age_ms":null})",
             id, (unsigned long)now, role(id));
    return;
  }
  const Frame& f = n.lastSample;
  char link[256];
  linkFields(link, f, n.lastAddr, n.lastRssi, n.lastLqi);
  char temp[16] = "null", rh[16] = "null";
  if (!f.error && n.online) {
    snprintf(temp, sizeof temp, "%.2f", f.temp100 / 100.);
    snprintf(rh, sizeof rh, "%.2f", f.rh100 / 100.);
  }
  emitLine(R"({"type":"node_status","id":%u,"gw_ms":%lu,"role":"%s","status":"%s","online":%s,"last_seen_ms":%lu,"age_ms":%lu,"session":%lu,"seq":%lu,"route":"%s","relay":%s,"hops":%u,"interval_ms":%u,"led":%u,"revision":%lu,"sensor_status":"%s","uptime_ms":%lu,"temp_c":%s,"rh_pct":%s,%s})",
           id, (unsigned long)now, role(id), n.status(), n.online ? "true" : "false",
           (unsigned long)n.lastDataAt, (unsigned long)(now - n.lastDataAt),
           (unsigned long)n.session, (unsigned long)f.seq, f.relay == 3 ? "RELAY" : "DIRECT",
           f.relay == 3 ? "3" : "null", f.hops, f.interval, f.led, (unsigned long)f.revision,
           sensorStatus(f.error), (unsigned long)f.sampleMs, temp, rh, link);
}
static void statistics(const Rx& r) {
  const Frame& f = r.frame;
  const Counters c = counters(f);
  xSemaphoreTake(guard, portMAX_DELAY);
  auto& n = nodes[f.src];
  bool accept = n.session == f.session && (!n.statsAt || (int32_t)(f.seq - n.statsAt) > 0);
  if (accept) n.statsAt = f.seq;
  uint32_t received = n.received, highest = n.highest;
  xSemaphoreGive(guard);
  if (!accept) return;
  emitLine(R"({"type":"statistics","id":%u,"session":%lu,"gw_ms":%lu,"uptime_ms":%lu,"sample_total":%lu,"tx_total":%lu,"queued":%lu,"send_error":%lu,"skipped_samples":%lu,"ack_ok":%lu,"ack_timeout":%lu,"ack_abort":%lu,"recovery_count":%lu,"recovery_ms":%lu,"received":%lu,"max_seq":%lu})",
           f.src, (unsigned long)f.session, (unsigned long)r.at, (unsigned long)f.seq,
           (unsigned long)(c.queued + c.skipped + c.errors), (unsigned long)(c.queued + c.errors),
           (unsigned long)c.queued, (unsigned long)c.errors, (unsigned long)c.skipped,
           (unsigned long)c.ackOK, (unsigned long)c.timeouts, (unsigned long)(c.queued - c.ackOK - c.timeouts),
           (unsigned long)c.recoveries, (unsigned long)c.recoveryMs, (unsigned long)received, (unsigned long)highest);
}
static void process(const Rx& r) {
  const Frame& f = r.frame;
  if (!r.address) return;
  if (f.kind == PROBE && f.dst == 0) {
    radio::send(probeReply(f), r.address);
    return;
  }
  if (f.kind == STATS) {
    if (!cfg::TREE_STRICT || f.src == 3 || f.relay == 3) statistics(r);
    return;
  }
  if (f.kind != DATA) return;
  // ACK acknowledges valid radio reception, including duplicates.
  if (f.src == 3 && f.relay != 255) return;
  Frame a = reply(f);
  auto& cmd = commandsById[f.src];
  auto d = cmd.expired ? f : desired[f.src];
  a.interval = d.interval;
  a.tree = d.tree;
  a.led = d.led;
  a.revision = d.revision;
  a.networkMs = r.at;
  a.clockMs = millis();
  bool ok = radio::send(a, r.address);
  char via[10] = "null", first[10] = "null";
  if (f.relay == 3) {
    strcpy(via, "3");
    snprintf(first, sizeof first, "%u", f.firstLqi);
  }
  int rssi = radio::neighborRssi(r.address);
  xSemaphoreTake(guard, portMAX_DELAY);
  auto& current = nodes[f.src];
  bool isNew = !current.online || current.session != f.session;
  bool recovering = current.recovering;
  auto result = current.accept(f, r.at);
  if (result == Result::Fresh && current.latest) {
    current.timeout = 3UL * max(f.interval, d.interval) + 1500;
    current.lastAddr = r.address;
    current.lastRssi = rssi;
    current.lastLqi = r.lqi;
  }
  NodeState state = current;
  xSemaphoreGive(guard);
  if (result != Result::Fresh) {
    emitLine(R"({"type":"event","event":"%s","id":%u,"session":%lu,"seq":%lu,"duplicates":%lu,"gw_ms":%lu})",
             result == Result::Duplicate ? "duplicate" : "stale", f.src, (unsigned long)f.session,
             (unsigned long)f.seq, (unsigned long)state.duplicates, (unsigned long)r.at);
    return;
  }
  if (cmd.pending && state.latest && applied(f, d)) {
    cmd.pending = false;
    configReply(f.src, "APPLIED");
  }
  if (!state.latest)
    emitLine(R"({"type":"event","event":"OUT_OF_ORDER","gw_ms":%lu,"id":%u,"session":%lu,"seq":%lu,"highest":%lu})",
             (unsigned long)r.at, f.src, (unsigned long)f.session, (unsigned long)f.seq, (unsigned long)state.highest);
  if (state.latest && state.online) pulse();
  if (isNew && state.online) {
    emitLine(R"({"type":"event","event":"NODE_ONLINE","id":%u,"session":%lu,"gw_ms":%lu})", f.src, (unsigned long)f.session, (unsigned long)r.at);
    if (recovering)
      emitLine(R"({"type":"event","event":"RECOVERY_COMPLETE","id":%u,"session":%lu,"seq":%lu,"gw_ms":%lu,"recovery_ms":%lu,"recovery_count":%lu})",
               f.src, (unsigned long)f.session, (unsigned long)f.seq, (unsigned long)r.at,
               (unsigned long)state.recoveryMs, (unsigned long)state.recoveryCount);
  }
  char timing[180];
  uint32_t cycle = (uint64_t(f.networkMs) + f.interval / 2) / f.interval;
  int32_t phase = f.networkMs - cycle * f.interval;
  bool estimated = f.networkMs != UINT32_MAX && r.at - f.networkMs <= 2UL * f.interval;
  if (estimated)
    snprintf(timing, sizeof timing, R"("cycle_id":%lu,"sample_gw_ms":%lu,"phase_ms":%ld,"sync_status":"%s")",
             (unsigned long)cycle, (unsigned long)f.networkMs, (long)phase,
             phase >= -50 && phase <= 50 ? "ESTIMATED" : "LATE");
  else
    strcpy(timing, R"("cycle_id":null,"sample_gw_ms":null,"phase_ms":null,"sync_status":"UNSYNCED")");
  char t[16] = "null", h[16] = "null", rtt[12] = "null";
  char link[256];
  linkFields(link, f, r.address, rssi, r.lqi);
  if (!f.error) {
    snprintf(t, sizeof t, "%.2f", f.temp100 / 100.);
    snprintf(h, sizeof h, "%.2f", f.rh100 / 100.);
  }
  if (f.previousSeq && f.previousRtt != 0xffff) snprintf(rtt, sizeof rtt, "%u", f.previousRtt);
  emitLine(
      R"({"type":"sample","v":2,"id":%u,"dst":0,"session":%lu,"seq":%lu,"sample_ms":%lu,"gw_ms":%lu,%s,"quality":"%s","temp_c":%s,"rh_pct":%s,"sensor_error":%u,"addr":%u,"lqi":%d,"relay":%s,"hops":%u,"lqi_source_router":%s,"mode":"%s","interval_ms":%u,"led":%u,"revision":%lu,"applied":%s,"ack_queued":%s,"rtt_seq":%lu,"rtt_ms":%s,"first_seq":%lu,"max_seq":%lu,"unique":%lu,"gaps":%lu,"duplicates":%lu,"pdr_window_pct":%.2f,)"
      R"("is_latest":%s,"online":%s,"rtt_new":%s,"out_of_order":%lu,"late_packets":%lu,"role":"%s","sensor_status":"%s","route":"%s",%s})",
      f.src, (unsigned long)f.session, (unsigned long)f.seq, (unsigned long)f.sampleMs,
      (unsigned long)r.at, timing, f.error ? "BAD" : estimated && phase >= -50 && phase <= 50 ? "GOOD" : "UNCERTAIN", t, h, f.error, r.address, r.lqi, via, f.hops, first, f.tree ? "TREE" : "STAR",
      f.interval, f.led, (unsigned long)f.revision,
      !cmd.expired && applied(f, d) ? "true" : "false",
      ok ? "true" : "false", (unsigned long)f.previousSeq, rtt, (unsigned long)state.first,
      (unsigned long)state.highest, (unsigned long)state.received, (unsigned long)state.gaps(),
      (unsigned long)state.duplicates, 100. * state.received / state.span(),
      state.latest ? "true" : "false", state.online ? "true" : "false",
      state.newRtt ? "true" : "false", (unsigned long)state.outOfOrder, (unsigned long)state.latePackets,
      role(f.src), sensorStatus(f.error), f.relay == 3 ? "RELAY" : "DIRECT", link);
}
static void receiver(void*) {
  for (;;) {
    expireCommands(millis());
    commands();
    Rx r;
    while (radio::receive(r)) process(r);
    delay(5);
  }
}
static void networkStatus(uint32_t now, unsigned count, unsigned seen, unsigned recovering, bool open) {
  emitLine(
      R"({"type":"network","firmware":"2.4","mode":"%s","id":0,"role":"GATEWAY","total_nodes":%u,"gw_ms":%lu,"channel":%u,"pan":%u,"online":%u,"never_seen":%u,"offline":%u,"recovering":%u,"join_open":%s,"debug":%s,"rx_drop":%lu,"log_drop":%u})",
      cfg::TREE_STRICT ? "TREE_STRICT" : "TREE", cfg::MaxNodes, (unsigned long)now, radio::channel(), radio::pan(),
      count, cfg::MaxNodes - seen, seen - count, recovering, open ? "true" : "false",
      radio::debug() ? "true" : "false", (unsigned long)radio::drops(), logDrops());
}
static void monitor(void*) {
  uint32_t heartbeat = millis() - 5000;
  for (;;) {
    unsigned count = 0, seen = 0, recovering = 0;
    NodeState snapshot[cfg::MaxNodes + 1];
    bool gone[cfg::MaxNodes + 1]{};
    xSemaphoreTake(guard, portMAX_DELAY);
    uint32_t now = millis();
    for (unsigned i = 1; i <= cfg::MaxNodes; ++i) {
      gone[i] = nodes[i].expire(now);
      snapshot[i] = nodes[i];
    }
    xSemaphoreGive(guard);
    for (unsigned i = 1; i <= cfg::MaxNodes; ++i) {
      const auto& n = snapshot[i];
      count += n.online;
      seen += n.session != 0;
      recovering += n.recovering && n.probeSeq != 0;
      if (gone[i])
        emitLine(R"({"type":"event","event":"NODE_OFFLINE","id":%u,"session":%lu,"gw_ms":%lu})",
                 i, (unsigned long)n.session, (unsigned long)now);
    }
    bool open = now - started < 1000UL * cfg::JoinSeconds;
    show(count == cfg::MaxNodes ? READY : recovering ? RECOVERING : count ? PARTIAL_NET :
         seen ? LOST : open ? JOIN : SEARCH);
    if (now - heartbeat >= 5000) {
      heartbeat = now;
      networkStatus(now, count, seen, recovering, open);
      for (unsigned i = 1; i <= cfg::MaxNodes; ++i) nodeStatus(i, snapshot[i], now);
    }
    delay(200);
  }
}
void startGateway() {
  guard = xSemaphoreCreateMutex();
  if (!guard || !radio::begin()) {
    show(LOST);
    emitLine(R"({"type":"event","event":"INIT_ERROR"})");
    delay(3000);
    ESP.restart();
  }
  started = millis();
  if (xTaskCreate(receiver, "GWRadio", 8192, nullptr, 3, nullptr) != pdPASS ||
      xTaskCreate(monitor, "Monitor", 8192, nullptr, 2, nullptr) != pdPASS)
    abort();
}
