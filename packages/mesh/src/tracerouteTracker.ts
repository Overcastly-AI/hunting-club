/**
 * Check signal (MeshClient.traceroute): one stock traceroute at a time, at most one every
 * TRACEROUTE_INTERVAL_MS, and the wait for its answer (the request's id comes back as
 * request_id, from the node), up to TRACEROUTE_TIMEOUT_MS.
 */
import { Mesh, Portnums } from './protobufs';
import { decodeRouteReport, encodeTracerouteRequest } from './codec/traceroute';
import type { TimerHandle } from './runtime';
import type { ClientContext } from './meshClientContext';
import {
  TRACEROUTE_INTERVAL_MS,
  TRACEROUTE_TIMEOUT_MS,
  type SendHandle,
  type TracerouteResult,
} from './meshClientTypes';
import type { SendPacketInit } from './outgoing';

export interface TracerouteTrackerDeps extends Pick<ClientContext, 'timers' | 'now' | 'log'> {
  /** Sends a packet through the send queue (MeshClient.sendPacket). */
  readonly send: (init: SendPacketInit) => SendHandle;
}

interface PendingTraceroute {
  id: number;
  to: number;
  deadline: number;
  timer: TimerHandle;
  resolve: (r: TracerouteResult) => void;
}

export class TracerouteTracker {
  private readonly deps: TracerouteTrackerDeps;
  private lastTracerouteAt = Number.NEGATIVE_INFINITY;
  private pending: PendingTraceroute | undefined;

  constructor(deps: TracerouteTrackerDeps) {
    this.deps = deps;
  }

  /** A traceroute to `to` (another node) on `channel`, unless one went too recently. */
  run(to: number, channel: number): Promise<TracerouteResult> {
    const t = this.deps.now();
    const retryInMs = Math.max(
      this.lastTracerouteAt + TRACEROUTE_INTERVAL_MS - t,
      this.pending ? this.pending.deadline - t : 0,
    );
    if (retryInMs > 0) return Promise.resolve({ status: 'tooSoon', retryInMs });
    this.lastTracerouteAt = t;
    this.deps.log('tx.traceroute', { to });
    const handle = this.deps.send({
      portnum: Portnums.PortNum.TRACEROUTE_APP,
      payload: encodeTracerouteRequest(),
      to,
      channel,
      wantAck: false,
      wantResponse: true,
    });
    return new Promise<TracerouteResult>((resolve) => {
      const settle = (r: TracerouteResult) => {
        if (this.pending?.id !== handle.id) return;
        this.deps.timers.clearTimeout(this.pending.timer);
        this.pending = undefined;
        resolve(r);
      };
      this.pending = {
        id: handle.id,
        to,
        deadline: t + TRACEROUTE_TIMEOUT_MS,
        timer: this.deps.timers.setTimeout(
          () => settle({ status: 'noAnswer' }),
          TRACEROUTE_TIMEOUT_MS,
        ),
        resolve: settle,
      };
      void handle.result.then((r) => {
        if (r.status !== 'sent' && r.status !== 'acked') settle({ status: 'notSent' });
      });
    });
  }

  /** A TRACEROUTE_APP packet: the answer to ours, if it is from the node and names our request. */
  answer(p: Mesh.MeshPacket, data: Mesh.Data): void {
    const pending = this.pending;
    if (!pending || data.requestId !== pending.id || p.from >>> 0 !== pending.to) return;
    const report = decodeRouteReport(data.payload);
    if (!report) return;
    this.deps.log('rx.traceroute', { from: p.from, relays: report.towards.relays.length });
    pending.resolve({ status: 'answered', report });
  }

  /** The client is closing: a traceroute still waiting was not sent. */
  cancel(): void {
    this.pending?.resolve({ status: 'notSent' });
  }
}
