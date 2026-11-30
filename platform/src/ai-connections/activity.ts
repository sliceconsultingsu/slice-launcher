/** Separate keys keep a successful request and simultaneous token renewal independent. */
export type Activity = {
  lastUsedAt: string | null;
  renewedAt: string | null;
  tokenLifetime?: number;
};
const TOUCH_INTERVAL_MS = 5 * 60_000;
const key = (userId: string, grantId: string) => `slice-activity:${userId}:${grantId}`;
const successKey = (userId: string, grantId: string) => `slice-success:${userId}:${grantId}`;

export class ActivityStore {
  constructor(
    private readonly kv: KVNamespace,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async get(userId: string, grantId: string): Promise<Activity> {
    const [record, lastUsedAt] = await Promise.all([
      this.kv.get(key(userId, grantId)),
      this.kv.get(successKey(userId, grantId)),
    ]);
    // Historical lastUsedAt included failed requests and cannot establish a success.
    const issuance = record ? (JSON.parse(record) as Partial<Activity>) : {};
    return {
      lastUsedAt,
      renewedAt: issuance.renewedAt ?? null,
      tokenLifetime: issuance.tokenLifetime,
    };
  }

  async touch(userId: string, grantId: string): Promise<void> {
    const path = successKey(userId, grantId);
    const last = await this.kv.get(path);
    const now = this.now();
    if (last && now.getTime() - Date.parse(last) < TOUCH_INTERVAL_MS) return;
    await this.kv.put(path, now.toISOString());
  }

  async renewed(userId: string, grantId: string, tokenLifetime: number): Promise<void> {
    await this.kv.put(
      key(userId, grantId),
      JSON.stringify({ renewedAt: this.now().toISOString(), tokenLifetime }),
    );
  }

  async remove(userId: string, grantId: string): Promise<void> {
    await Promise.all([
      this.kv.delete(key(userId, grantId)),
      this.kv.delete(successKey(userId, grantId)),
    ]);
  }
}
