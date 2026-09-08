export type BillingCycle = 'monthly' | 'annual';

export interface Plan {
  name: string;
  /** Price per cycle, already formatted. Free plans repeat the same value. */
  price: Record<BillingCycle, string>;
  /** What the price buys, shown beside it. */
  cadence: Record<BillingCycle, string>;
  summary: string;
  action: { label: string; href: string; variant: 'primary' | 'secondary' };
}
