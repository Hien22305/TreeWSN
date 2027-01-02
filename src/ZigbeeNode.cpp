#include <Arduino.h>
#include <esp_random.h>
#include "ZigbeeNode.h"
#include "Radio.h"
#include "Sensor.h"
#include "Log.h"
#include "StatusLED.h"
using namespace wsn;
struct ReturnPath {
  uint16_t addr;
  uint32_t session, seq, at;
};
static ReturnPath paths[3][4];
// Forward only leaf DATA and the matching coordinator ACK.
static void route(const Rx& r) {
  Frame f = r.frame;
  if (f.kind == STATS && f.src <= 2 && f.relay == 255 && r.address) {
    f.relay = 3;
    f.hops = 2;
    radio::send(f, 0);
    return;
  }
  if (f.kind == DATA && f.src <= 2 && f.relay == 255 && r.address != 0) {
    if (millis() - r.at >= cfg::AckLimit) {
      emitLine("FORWARD_EXPIRED id=%u session=%lu seq=%lu", f.src, (unsigned long)f.session, (unsigned long)f.seq);
      return;
    }
    ReturnPath* path = nullptr;
    for (auto& slot : paths[f.src]) {
      if (!slot.addr || millis() - slot.at >= cfg::AckLimit) path = &slot;
      else if (slot.session == f.session && slot.seq == f.seq) return;
    }
    if (!path) {
      emitLine("FORWARD_BUSY id=%u session=%lu seq=%lu", f.src, (unsigned long)f.session, (unsigned long)f.seq);
      return;
    }
    *path = {r.address, f.session, f.seq, r.at};
    f.relay = 3;
    f.hops = 2;
    f.firstLqi = r.lqi;
    f.clockMs = firstLink(r.address, radio::neighborRssi(r.address));
    bool ok = radio::send(f, 0);
    if (!ok) *path = {};
    emitLine("FORWARD id=%u session=%lu seq=%lu from=%u lqi=%d queued=%d forward_delay_ms=%lu", f.src,
             (unsigned long)f.session, (unsigned long)f.seq, r.address, r.lqi, ok, (unsigned long)(millis() - r.at));
  } else if (f.kind == ACK && f.dst <= 2 && f.relay == 3 && r.address == 0) {
    for (auto& path : paths[f.dst]) {
      if (!path.addr || path.session != f.session || path.seq != f.seq) continue;
      if (millis() - path.at >= cfg::AckLimit) {
        emitLine("ACK_LATE id=%u session=%lu seq=%lu elapsed_ms=%lu", f.dst,
                 (unsigned long)f.session, (unsigned long)f.seq, (unsigned long)(millis() - path.at));
        path = {};
        return;
      }
      bool ok = radio::send(f, path.addr);
      emitLine("ACK_BACK id=%u session=%lu seq=%lu queued=%d elapsed_ms=%lu", f.dst,
               (unsigned long)f.session, (unsigned long)f.seq, ok, (unsigned long)(millis() - path.at));
      path = {};
      return;
    }
    emitLine("ACK_REJECT id=%u session=%lu seq=%lu reason=RETURN_PATH", f.dst,
             (unsigned long)f.session, (unsigned long)f.seq);
  }
}
static void run(void*) {
  uint32_t session = esp_random() | 1u, seq = 0, next = millis(), beacon = next, seen = 0, retry = 0,
           sent = 0, lastOK = 0;
  uint16_t router = 0, target = 0;
  const char* lastReason = nullptr;
  uint16_t lastTarget = 0;
  bool pending = false, joined = false, everJoined = false, expired = false, recovering = false;
  uint32_t routerSession = 0, oldRouterSession = 0, joinedAt = 0, recoveryStart = 0;
  uint32_t samples = 0, skipped = 0, errors = 0, ackOK = 0, timeouts = 0, aborted = 0, recoveries = 0, statsAt = 0;
  uint32_t nextReport = millis() + 10000, recoveryMs = 0;
  auto startRecovery = [&](uint32_t at) {
    if (!recovering) recoveryStart = at;
    recovering = true;
  };
  // Keep link checks separate from DATA sequence numbers and ACK accounting.
  bool ready = !cfg::TREE_STRICT, probing = false;
  uint32_t probeSeq = 0, probeAt = 0, probeDue = 0;
  bool synced = false, measuring = false, buffered = false;
  uint32_t clockOffset = 0, sendAt = 0;
  Frame sample;
  auto invalidate = [&]() {
    synced = false;
    ready = !cfg::TREE_STRICT;
    probing = false;
    probeDue = millis();
  };
  Frame config, tx;
  unsigned fails = 0;
  for (;;) {
    uint32_t now = millis();
    bool connected = radio::joined();
    if (!connected && joined) {
      emitLine("NETWORK_LOST id=%u session=%lu ms=%lu", cfg::Node, (unsigned long)session, (unsigned long)now);
      startRecovery(now);
      joined = false;
      invalidate();
      fails = 0;
      router = 0;
      retry = 0;
      if (pending) {
        pending = false;
        ++aborted;
        emitLine("ACK_ABORT id=%u session=%lu seq=%lu reason=NETWORK_LOST", cfg::Node,
                 (unsigned long)session, (unsigned long)tx.seq);
      }
      memset(paths, 0, sizeof paths);
    }
    if (connected && !joined) {
      if (everJoined) emitLine("REJOIN_SUCCESS id=%u ms=%lu", cfg::Node, (unsigned long)now);
      everJoined = true;
      joined = true;
      invalidate();
      lastOK = now;
      next = now + 200 * cfg::Node;
      beacon = now;
      joinedAt = now;
      emitLine("JOIN id=%u pan=%u channel=%u tree_strict=%u", cfg::Node, radio::pan(), radio::channel(),
               cfg::TREE_STRICT);
    }
    Rx r;
    while (radio::receive(r)) {
      if (!joined) continue;
      const auto& a = r.frame;
      if (a.kind == PROBE_REPLY) {
        if (probing && r.address == router && a.dst == cfg::Node && a.session == session &&
            a.seq == probeSeq && r.at - probeAt < 1000 &&
            (cfg::Node == 3 || (!expired && r.at - seen < cfg::BeaconExpiry))) {
          ready = true;
          probing = false;
          fails = 0;
          next = r.at + 200 * (cfg::Node - 1);
          if (cfg::Node == 3) beacon = joinedAt = r.at;
          emitLine("LINK_READY id=%u addr=%u probe=%lu rtt_ms=%lu", cfg::Node, router,
                   (unsigned long)probeSeq, (unsigned long)(r.at - probeAt));
        }
        continue;
      }
      if (cfg::Node == 3) {
        if (a.kind == PROBE && a.dst == 3 && r.address && ready) {
          bool ok = radio::send(probeReply(a), r.address);
          emitLine("PROBE_BACK id=%u addr=%u probe=%lu queued=%d", a.src, r.address, (unsigned long)a.seq, ok);
        } else if (ready || a.kind == ACK) route(r);
      } else if (a.kind == BEACON) {
        const char* problem = !r.address ? "ZERO_ADDR" : a.session == oldRouterSession ? "OLD_SESSION" :
                              millis() - r.at >= cfg::BeaconExpiry ? "EXPIRED" : nullptr;
        emitLine("%s ms=%lu id=%u addr=%u session=%lu seq=%lu lqi=%d reason=%s",
                 problem ? "BEACON_REJECT" : "BEACON_RX", (unsigned long)r.at, cfg::Node,
                 r.address, (unsigned long)a.session, (unsigned long)a.seq, r.lqi,
                 problem ? problem : "OK");
        if (problem) continue;
        bool changed = routerSession && (routerSession != a.session || router != r.address);
        if (!router || changed || expired) {
          if (pending && target && changed) {
            pending = false;
            ++aborted;
            emitLine("ACK_ABORT id=%u session=%lu seq=%lu reason=ROUTER_CHANGED", cfg::Node,
                     (unsigned long)session, (unsigned long)tx.seq);
          }
          emitLine("%s ms=%lu id=%u router=%u session=%lu",
                   !routerSession ? "ROUTER_DISCOVERED" : expired || !router ? "ROUTER_RECOVERED" : "ROUTER_ADDRESS_UPDATE",
                   (unsigned long)r.at, cfg::Node, r.address, (unsigned long)a.session);
          if (routerSession && routerSession != a.session) oldRouterSession = routerSession;
          if (changed || expired) startRecovery(r.at);
          invalidate();
          routerSession = a.session;
          expired = false;
          retry = 0;
          fails = 0;
          next = probeDue = r.at + 200 * (cfg::Node - 1);
        }
        router = r.address;
        seen = r.at;
      }
      if (a.kind != ACK || a.dst != cfg::Node) continue;
      const char* reject = r.address != target ? "ADDRESS" : a.session != session ? "SESSION" :
                           a.seq != tx.seq ? "SEQUENCE" : !pending ? "NO_PENDING" :
                           r.at - sent > cfg::AckLimit ? "LATE" :
                           a.relay != (target ? 3 : 255) ? "RELAY" : nullptr;
      if (reject) {
        bool same = a.session == session && a.seq == tx.seq;
        emitLine("%s id=%u session=%lu seq=%lu addr=%u reason=%s elapsed_ms=%ld",
                 same && r.at - sent > cfg::AckLimit ? "ACK_LATE" : "ACK_REJECT", cfg::Node,
                 (unsigned long)a.session, (unsigned long)a.seq, r.address, reject,
                 same ? (long)(r.at - sent) : -1L);
        continue;
      }
      pending = false;
      ++ackOK;
      if (recovering) {
        recovering = false;
        ++recoveries;
        recoveryMs = r.at - recoveryStart;
        emitLine("RECOVERY_COMPLETE id=%u session=%lu seq=%lu recovery_ms=%lu recovery_count=%lu",
                 cfg::Node, (unsigned long)session, (unsigned long)a.seq,
                 (unsigned long)(r.at - recoveryStart), (unsigned long)recoveries);
      }
      lastOK = r.at;
      pulse();
      config.previousRtt = r.at - sent;
      config.previousSeq = tx.seq;
      config.interval = a.interval;
      config.tree = cfg::TREE_STRICT || a.tree;
      config.led = a.led;
      config.revision = a.revision;
      enableLED(a.led);
      fails = 0;
      // Estimate return delay after subtracting gateway processing. Reject noisy fixes.
      uint32_t transit = config.previousRtt - (a.clockMs - a.networkMs);
      if (transit <= 80) {
        uint32_t gatewayNow = a.clockMs + transit / 2;
        clockOffset = gatewayNow - r.at;
        synced = true;
        next = r.at + a.interval - gatewayNow % a.interval;
        if (next - sample.sampleMs < a.interval / 2) next += a.interval;
      } else {
        synced = false;
        next = sample.sampleMs + a.interval;
      }
      emitLine("ACK id=%u session=%lu seq=%lu rtt_ms=%u via=%u rev=%lu", cfg::Node, (unsigned long)session, (unsigned long)a.seq,
               config.previousRtt, target ? 3 : 0, (unsigned long)config.revision);
    }
    now = millis();
    if (joined && ready && cfg::Node == 3 && (int32_t)(now - beacon) >= 0) {
      Frame msg;
      msg.kind = BEACON;
      msg.session = session;
      msg.seq = seq + 1;
      radio::send(msg, 0xffff);
      beacon = now + (now - joinedAt < 6000 ? 1000 : 5000);
    }
    if (router && !expired && now - seen >= cfg::BeaconExpiry) {
      expired = true;
      invalidate();
      startRecovery(now);
      emitLine("ROUTER_TIMEOUT id=%u router=%u age_ms=%lu", cfg::Node, router, (unsigned long)(now - seen));
    }
    if (pending && now - sent >= cfg::AckLimit) {
      pending = false;
      ++timeouts;
      startRecovery(sent);
      emitLine("ACK_TIMEOUT id=%u session=%lu seq=%lu addr=%u", cfg::Node, (unsigned long)session,
               (unsigned long)tx.seq, target);
      ++fails;
      if (cfg::TREE_STRICT && fails >= 3) {
        invalidate();
        emitLine("LINK_RECHECK id=%u addr=%u", cfg::Node, target);
      } else if (!cfg::TREE_STRICT && target && fails >= 3) {
        retry = now + 15000;
        fails = 0;
      }
    }
    if (joined && !ready && !pending && (cfg::Node == 3 || (router && !expired)) &&
        (int32_t)(now - probeDue) >= 0) {
      Frame probe;
      probe.kind = PROBE;
      probe.dst = cfg::Node == 3 ? 0 : 3;
      probe.session = session;
      probe.seq = ++probeSeq;
      probeAt = now;
      probeDue = now + 1000;
      probing = radio::send(probe, router);
      emitLine("LINK_PROBE id=%u addr=%u probe=%lu queued=%d", cfg::Node, router, (unsigned long)probeSeq, probing);
    }
    if ((int32_t)(now - statsAt) >= 0) {
      statsAt = now + 5000;
      emitLine("STATS id=%u session=%lu ms=%lu sample_total=%lu tx_total=%lu queued=%lu send_error=%lu ack_ok=%lu ack_timeout=%lu skipped_samples=%lu recovery_count=%lu interval_ms=%u ack_abort=%lu",
               cfg::Node, (unsigned long)session, (unsigned long)now, (unsigned long)samples,
               (unsigned long)(seq + errors), (unsigned long)seq, (unsigned long)errors,
               (unsigned long)ackOK, (unsigned long)timeouts, (unsigned long)skipped, (unsigned long)recoveries,
               config.interval, (unsigned long)aborted);
    }
    // Snapshot only completed transactions. DATA and BEACON take priority.
    if (joined && ready && !pending && seq && (int32_t)(now - nextReport) >= 0 &&
        (int32_t)(next - now) > 200 && (cfg::Node == 3 || (router && !expired))) {
      nextReport = now + 10000;
      Frame report = statsFrame(session, now, {seq, skipped, errors, ackOK, timeouts, recoveries, recoveryMs});
      if (!radio::send(report, cfg::Node == 3 ? 0 : router))
        emitLine("STATS_SEND_ERROR id=%u session=%lu", cfg::Node, (unsigned long)session);
    }
    // A probe reply can advance next while the SHT30 is still converting.
    if (!pending && !measuring && !buffered && (int32_t)(now - next) >= 0) {
      measuring = true;
      sampleNow();
      next = now + config.interval;
    }
    if (measuring && nextSample(sample)) {
      measuring = false;
      buffered = true;
      sendAt = sample.sampleMs + 50 + 200 * (cfg::Node - 1);
    }
    // Continue servicing relay traffic while waiting for our slot.
    if (buffered && (int32_t)(now - sendAt) >= 0) {
      buffered = false;
      ++samples;
      if (!joined) {
        ++skipped;
        show(everJoined ? REJOINING : SEARCH);
        continue;
      }
      tx = config;
      tx.sampleMs = sample.sampleMs;
      tx.networkMs = synced ? sample.sampleMs + clockOffset : UINT32_MAX;
      tx.temp100 = sample.temp100;
      tx.rh100 = sample.rh100;
      tx.error = sample.error;
      tx.session = session;
      tx.seq = seq + 1;
      if (retry && (int32_t)(now - retry) >= 0) retry = 0;
      target = (cfg::Node != 3 && config.tree && router && !expired && now - seen < cfg::BeaconExpiry && !retry) ? router : 0;
      bool blocked = !ready || (cfg::TREE_STRICT && cfg::Node != 3 && !target);
      const char* reason = !ready && (cfg::Node == 3 || (router && !expired)) ? "LINK_CHECK" :
                           target ? "RELAY" : cfg::Node == 3 ? "OWN_DATA" : !config.tree ? "STAR" :
                           !router ? "NO_BEACON" : expired || now - seen >= cfg::BeaconExpiry ? "BEACON_EXPIRED" :
                           "RETRY_WAIT";
      if (!lastReason || strcmp(lastReason, reason) || lastTarget != target) {
        emitLine("ROUTE_CHANGED ms=%lu id=%u session=%lu seq=%lu via=%s reason=%s router=%u age_ms=%ld retry_ms=%lu fails=%u",
                 (unsigned long)now, cfg::Node, (unsigned long)session, (unsigned long)tx.seq,
                 blocked ? "NONE" : target ? "3" : "0", reason, router, router ? (long)(now - seen) : -1L,
                 retry ? (unsigned long)(retry - now) : 0UL, fails);
        lastReason = reason;
        lastTarget = target;
      }
      if (blocked) {
        show(RECOVERING);
        ++skipped;
        emitLine("TREE_WAIT ms=%lu id=%u reason=%s router=%u", (unsigned long)now, cfg::Node, reason, router);
        continue;
      }
      sent = millis();
      pending = radio::send(tx, target);
      if (pending) {
        seq++;
        emitLine("TX id=%u session=%lu seq=%lu via=%u T=%.2f RH=%.2f error=%u", cfg::Node,
                 (unsigned long)session, (unsigned long)seq, target ? 3 : 0, tx.temp100 / 100.,
                 tx.rh100 / 100., tx.error);
      } else {
        if (cfg::TREE_STRICT) invalidate();
        else if (target) retry = now + 15000;
        ++errors;
        startRecovery(now);
        emitLine("SEND_ERROR id=%u session=%lu seq=%lu addr=%u", cfg::Node, (unsigned long)session,
                 (unsigned long)tx.seq, target);
      }
    }
    bool lost = now - lastOK > 3UL * config.interval + 1500;
    bool searching = !ready;
    show(!joined ? (everJoined ? REJOINING : SEARCH) : searching ? RECOVERING :
         lost ? LOST : tx.error ? SENSOR_FAIL : recovering || !config.previousSeq ? RECOVERING : READY);
    if (!cfg::TREE_STRICT && now - lastOK > max(90000UL, 5UL * config.interval)) ESP.restart();
    delay(5);
  }
}
void startNode() {
  show(SEARCH);
  if (!radio::begin()) {
    show(LOST);
    delay(3000);
    ESP.restart();
  }
  if (xTaskCreate(run, "NodeRadio", 8192, nullptr, 3, nullptr) != pdPASS) abort();
}
