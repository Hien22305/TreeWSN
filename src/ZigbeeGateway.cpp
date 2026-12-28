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
// USB command: SET <id> <TREE|STAR> <period ms> <LED 0|1> <revision>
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
    bool fits = n < sizeof line;
    if (fits) line[n] = 0;
    n = 0;
    unsigned id, ms, led, rev;
    char mode[8], extra;
    if (!fits || sscanf(line, "SET %1u %7s %5u %1u %9u %c", &id, mode, &ms, &led, &rev, &extra) != 5 ||
        id < 1 || id > 3 || ms < 2000 || ms > 60000 || led > 1 || !rev ||
        (strcmp(mode, "TREE") && strcmp(mode, "STAR"))) {
      emitLine(R"({"type":"error","code":"bad_command"})");
      continue;
    }
    if (cfg::TREE_STRICT && !strcmp(mode, "STAR")) {
      emitLine(R"({"type":"error","code":"tree_strict"})");
      continue;
    }
    Frame& d = desired[id];
    d.tree = !strcmp(mode, "TREE");
    d.interval = ms;
    d.revision = rev;
    d.led = led;
    emitLine(R"({"type":"queued","id":%u,"revision":%u})", id, rev);
  }
}
static void process(const Rx& r) {
  const Frame& f = r.frame;
  if (f.kind != DATA || r.address == 0) return;
  // ACK acknowledges valid radio reception, including duplicates.
  if (f.src == 3 && f.relay != 255) return;
  Frame a = reply(f);
  auto d = desired[f.src];
  a.interval = d.interval;
  a.tree = d.tree;
  a.led = d.led;
  a.revision = d.revision;
  a.clockMs = millis();
  bool ok = radio::send(a, r.address);
  char via[10] = "null", first[10] = "null";
  if (f.relay == 3) {
    strcpy(via, "3");
    snprintf(first, sizeof first, "%u", f.firstLqi);
  }
  xSemaphoreTake(guard, portMAX_DELAY);
  auto& current = nodes[f.src];
  bool isNew = !current.online || current.session != f.session;
  bool recovering = current.recovering;
  auto result = current.accept(f, r.at);
  if (result == Result::Fresh && current.latest)
    current.timeout = 3UL * max(f.interval, d.interval) + 1500;
  NodeState state = current;
  xSemaphoreGive(guard);
  if (result != Result::Fresh) {
    emitLine(R"({"type":"%s","id":%u,"session":%lu,"seq":%lu,"duplicates":%lu})",
             result == Result::Duplicate ? "duplicate" : "stale", f.src, (unsigned long)f.session,
             (unsigned long)f.seq, (unsigned long)state.duplicates);
    return;
  }
  if (!state.latest)
    emitLine(R"({"type":"OUT_OF_ORDER","gw_ms":%lu,"id":%u,"session":%lu,"seq":%lu,"highest":%lu})",
             (unsigned long)r.at, f.src, (unsigned long)f.session, (unsigned long)f.seq, (unsigned long)state.highest);
  if (state.latest && state.online) pulse();
  if (isNew && state.online) {
    emitLine(R"({"type":"online","id":%u,"session":%lu,"gw_ms":%lu})", f.src, (unsigned long)f.session, (unsigned long)r.at);
    if (recovering)
      emitLine(R"({"type":"RECOVERY_COMPLETE","id":%u,"session":%lu,"seq":%lu,"gw_ms":%lu,"recovery_ms":%lu,"recovery_count":%lu})",
               f.src, (unsigned long)f.session, (unsigned long)f.seq, (unsigned long)r.at,
               (unsigned long)state.recoveryMs, (unsigned long)state.recoveryCount);
  }
  char t[16] = "null", h[16] = "null", rtt[12] = "null";
  if (!f.error) {
    snprintf(t, sizeof t, "%.2f", f.temp100 / 100.);
    snprintf(h, sizeof h, "%.2f", f.rh100 / 100.);
  }
  if (f.previousSeq && f.previousRtt != 0xffff) snprintf(rtt, sizeof rtt, "%u", f.previousRtt);
  emitLine(
      R"({"type":"sample","v":2,"id":%u,"dst":0,"session":%lu,"seq":%lu,"sample_ms":%lu,"gw_ms":%lu,"temp_c":%s,"rh_pct":%s,"sensor_error":%u,"addr":%u,"lqi":%d,"relay":%s,"hops":%u,"lqi_source_router":%s,"mode":"%s","interval_ms":%u,"led":%u,"revision":%lu,"applied":%s,"ack_queued":%s,"rtt_seq":%lu,"rtt_ms":%s,"first_seq":%lu,"max_seq":%lu,"unique":%lu,"gaps":%lu,"duplicates":%lu,"pdr_window_pct":%.2f,)"
      R"("is_latest":%s,"online":%s,"rtt_new":%s,"out_of_order":%lu,"late_packets":%lu})",
      f.src, (unsigned long)f.session, (unsigned long)f.seq, (unsigned long)f.sampleMs,
      (unsigned long)r.at, t, h, f.error, r.address, r.lqi, via, f.hops, first, f.tree ? "TREE" : "STAR",
      f.interval, f.led, (unsigned long)f.revision,
      (d.revision == f.revision && d.tree == f.tree && d.interval == f.interval && d.led == f.led)
          ? "true"
          : "false",
      ok ? "true" : "false", (unsigned long)f.previousSeq, rtt, (unsigned long)state.first,
      (unsigned long)state.highest, (unsigned long)state.received, (unsigned long)state.gaps(),
      (unsigned long)state.duplicates, 100. * state.received / state.span(),
      state.latest ? "true" : "false", state.online ? "true" : "false",
      state.newRtt ? "true" : "false", (unsigned long)state.outOfOrder, (unsigned long)state.latePackets);
}
static void receiver(void*) {
  for (;;) {
    commands();
    Rx r;
    while (radio::receive(r)) process(r);
    delay(5);
  }
}
static void monitor(void*) {
  uint32_t heartbeat = millis() - 5000;
  for (;;) {
    unsigned count = 0, seen = 0, recovering = 0;
    for (int i = 1; i <= cfg::MaxNodes; i++) {
      xSemaphoreTake(guard, portMAX_DELAY);
      bool gone = nodes[i].expire(millis());
      count += nodes[i].online;
      seen += nodes[i].session != 0;
      recovering += nodes[i].recovering && nodes[i].probeSeq != 0;
      xSemaphoreGive(guard);
      if (gone) emitLine(R"({"type":"offline","id":%d,"gw_ms":%lu})", i, (unsigned long)millis());
    }
    uint32_t now = millis();
    bool open = now - started < 1000UL * cfg::JoinSeconds;
    show(count == cfg::MaxNodes ? READY : recovering ? RECOVERING : count ? PARTIAL_NET :
         seen ? LOST : open ? JOIN : SEARCH);
    if (now - heartbeat >= 5000) {
      heartbeat = now;
      emitLine(
          R"({"type":"gateway","gw_ms":%lu,"channel":%u,"pan":%u,"online":%u,"never_seen":%u,"offline":%u,"recovering":%u,"join_open":%s,"rx_drop":%lu,"log_drop":%u})",
          (unsigned long)now, radio::channel(), radio::pan(), count, cfg::MaxNodes - seen, seen - count,
          recovering, open ? "true" : "false", (unsigned long)radio::drops(),
          logDrops());
    }
    delay(200);
  }
}
void startGateway() {
  guard = xSemaphoreCreateMutex();
  if (!guard || !radio::begin()) {
    show(LOST);
    emitLine(R"({"type":"init_error"})");
    delay(3000);
    ESP.restart();
  }
  started = millis();
  if (xTaskCreate(receiver, "GWRadio", 8192, nullptr, 3, nullptr) != pdPASS ||
      xTaskCreate(monitor, "Monitor", 4096, nullptr, 2, nullptr) != pdPASS)
    abort();
}
