import { expect, test } from "vitest";
import { Queue } from "../src/queue.js";

const never = () => new Promise<void>(() => {});
const settle = () => new Promise<void>((done) => setTimeout(done, 20));

test("adding a job does not wait for it — the bug this exists to fix", async () => {
  // The first version awaited each task inside the poll loop, so a long task
  // blocked every later message. add() must return while the job runs.
  const queue = new Queue(2, () => {});
  const started: string[] = [];
  queue.add({ key: "slow", run: async () => { started.push("slow"); await never(); } });
  expect(queue.busy).toBe(1);

  // A command arriving behind it is still answerable: nothing is blocked.
  expect(queue.waiting).toBe(0);
  await settle();
  expect(started).toEqual(["slow"]);
});

test("runs up to the limit, then queues the rest", async () => {
  const queue = new Queue(2, () => {});
  // A gate every job waits on, including ones that start after it opens —
  // releasing per-job resolvers leaves the last job waiting forever.
  let open = false;
  const gate = () =>
    new Promise<void>((done) => {
      const tick = () => (open ? done() : setTimeout(tick, 5));
      tick();
    });

  const started: string[] = [];
  for (const key of ["a", "b", "c", "d"]) {
    queue.add({ key, run: async () => { started.push(key); await gate(); } });
  }
  await settle();
  expect(queue.busy).toBe(2);
  expect(queue.waiting).toBe(2);
  // Only the first two ran; the rest are holding.
  expect(started).toEqual(["a", "b"]);

  open = true;
  await queue.settle();
  expect(queue.busy).toBe(0);
  expect(queue.waiting).toBe(0);
  expect(started).toEqual(["a", "b", "c", "d"]);
});

test("refuses a key that is already queued or running", async () => {
  const queue = new Queue(1, () => {});
  expect(queue.add({ key: "same", run: never })).toBe(true);
  // Running: a reply arriving twice must not start the work twice.
  expect(queue.add({ key: "same", run: never })).toBe(false);
  expect(queue.add({ key: "other", run: never })).toBe(true);
  // Queued but not yet running: still a duplicate.
  expect(queue.add({ key: "other", run: never })).toBe(false);
  await settle();
  expect(queue.busy).toBe(1);
});

test("a failing job is reported and frees its slot", async () => {
  const failures: string[] = [];
  const queue = new Queue(1, (key) => failures.push(key));
  queue.add({ key: "bad", run: async () => { throw new Error("push rejected"); } });
  await settle();
  expect(failures).toEqual(["bad"]);
  expect(queue.busy).toBe(0);
  // The slot is usable again, so one bad task doesn't wedge the pool.
  expect(queue.add({ key: "next", run: never })).toBe(true);
  await settle();
  expect(queue.busy).toBe(1);
});
