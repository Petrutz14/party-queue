const MAX_SAMPLES = 12;
const CLOCK_SLACK_MS = 5;

// NTP-style estimate of the server clock. The fastest round trip has the least
// room for asymmetric network delay, so its offset is the one we trust.
export class ClockSync {
  samples = [];
  best = null;

  addSample(t0, serverTime, t1) {
    const rtt = t1 - t0;
    const sample = { rtt, offset: serverTime + rtt / 2 - t1 };
    // Each offset is accurate to half its round trip. Samples that disagree by more mean a
    // clock jumped (some devices freeze theirs while asleep), so the older ones are useless.
    this.samples = this.samples.filter(
      (s) => Math.abs(s.offset - sample.offset) <= (s.rtt + rtt) / 2 + CLOCK_SLACK_MS,
    );
    this.samples.push(sample);
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    this.best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
  }

  reset() {
    this.samples = [];
  }

  get synced() {
    return this.best !== null;
  }

  now() {
    return performance.now() + (this.best?.offset ?? 0);
  }

  toLocal(serverTime) {
    return serverTime - this.best.offset;
  }
}
