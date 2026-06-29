// Countdown timer with auto-lock and UI updates

class ExperimentTimer {
  constructor(totalSeconds, onTick, onExpire) {
    this.total = totalSeconds;
    this.remaining = totalSeconds;
    this.onTick = onTick;
    this.onExpire = onExpire;
    this.intervalId = null;
    this.paused = false;
    this.startTime = Date.now();
  }

  start() {
    this.startTime = Date.now();
    this.intervalId = setInterval(() => this._tick(), 200); // 200ms resolution
    this._updateUI();
  }

  pause() {
    this.paused = true;
    this._pausedAt = Date.now();
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
  }

  resume() {
    if (!this.paused) return;
    // Compensate for paused duration
    var pauseDuration = Date.now() - (this._pausedAt || this.startTime);
    this.startTime += pauseDuration;
    this.paused = false;
    this.intervalId = setInterval(() => this._tick(), 200);
  }

  reset(newTotal) {
    if (this.intervalId) clearInterval(this.intervalId);
    this.total = newTotal || this.total;
    this.remaining = this.total;
    this.paused = false;
    this.intervalId = null;
  }

  _tick() {
    if (this.paused) return;
    const elapsed = Math.floor((Date.now() - this.startTime) / 1000);
    this.remaining = Math.max(0, this.total - elapsed);
    this._updateUI();

    if (this.onTick) this.onTick(this.remaining, this.total);

    if (this.remaining <= 0) {
      this.pause();
      if (this.onExpire) this.onExpire();
    }
  }

  _updateUI() {
    const el = document.getElementById('timer-display');
    if (!el) return;
    const mins = Math.floor(this.remaining / 60);
    const secs = this.remaining % 60;
    el.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    // Color coding
    el.className = 'timer';
    if (this.remaining <= 60) el.classList.add('danger');
    else if (this.remaining <= 180) el.classList.add('warning');
  }

  getElapsed() {
    return this.total - this.remaining;
  }

  destroy() {
    if (this.intervalId) clearInterval(this.intervalId);
  }
}
