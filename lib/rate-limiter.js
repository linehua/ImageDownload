// Token bucket rate limiter to avoid overwhelming Etsy

class RateLimiter {
  constructor(tokensPerSecond = 0.67) {
    // default: ~1 token per 1.5 seconds
    this.capacity = 60;
    this.tokens = this.capacity;
    this.refillRate = tokensPerSecond;
    this.lastRefill = Date.now();
  }

  _refill() {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillRate);
    this.lastRefill = now;
  }

  async acquire(count = 1) {
    this._refill();
    if (this.tokens >= count) {
      this.tokens -= count;
      return;
    }
    // Calculate wait time until enough tokens are available
    const needed = count - this.tokens;
    const waitMs = (needed / this.refillRate) * 1000 + 100; // +100ms buffer
    await sleep(waitMs);
    this.tokens = 0;
    this.lastRefill = Date.now();
  }

  setRate(tokensPerSecond) {
    this.refillRate = tokensPerSecond;
  }
}
