/**
 * A bounded pool of running tasks.
 *
 * Ingress must never wait for a task: the first version awaited each one inside
 * the Telegram poll loop, so a long task blocked every later message — including
 * /status and /cancel, the two you most want while something is stuck.
 *
 * Concurrency is bounded rather than unlimited because every running session
 * bills runtime. An unbounded pool turns a bad day into a bad invoice.
 */

export interface Job {
  /** Identifies the job in logs, and keeps a chat from queueing the same work twice. */
  key: string;
  run(): Promise<void>;
}

export class Queue {
  private readonly pending: Job[] = [];
  private readonly running = new Set<string>();
  private draining = false;

  constructor(
    private readonly limit: number,
    private readonly onError: (key: string, error: unknown) => void,
  ) {}

  get busy(): number {
    return this.running.size;
  }

  get waiting(): number {
    return this.pending.length;
  }

  /** Queues a job. Returns false when the same key is already queued or running. */
  add(job: Job): boolean {
    if (this.running.has(job.key) || this.pending.some((queued) => queued.key === job.key)) return false;
    this.pending.push(job);
    void this.pump();
    return true;
  }

  private async pump(): Promise<void> {
    // One pump at a time, so two callers can't start the same job.
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.pending.length > 0 && this.running.size < this.limit) {
        const job = this.pending.shift()!;
        this.running.add(job.key);
        // Deliberately not awaited: the pool runs jobs, the caller carries on.
        void job
          .run()
          .catch((error: unknown) => this.onError(job.key, error))
          .finally(() => {
            this.running.delete(job.key);
            void this.pump();
          });
      }
    } finally {
      this.draining = false;
    }
  }

  /** Waits for everything in flight to finish, for a clean shutdown. */
  async settle(): Promise<void> {
    while (this.running.size > 0 || this.pending.length > 0) {
      await new Promise<void>((done) => setTimeout(done, 100));
    }
  }
}
