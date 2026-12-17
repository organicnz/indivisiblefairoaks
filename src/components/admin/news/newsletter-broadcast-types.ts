export type NewsletterBroadcastStep = 'review' | 'confirm' | 'sent';

export interface NewsletterBroadcastAudience {
  count: number;
  excludedCount: number;
}
