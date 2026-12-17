import RefreshIcon from '@hugeicons/core-free-icons/RefreshIcon';

import { Button, Icon } from '@/shared/ui/kit';

import { WarmthLegendItems } from './WarmthLegend';

export type MapReviewBarProps = {
  dueCount: number;
  canReview: boolean;
  onReview: () => void;
  /** Tooltip when the CTA is disabled. */
  emptyHint?: string;
};

const DEFAULT_EMPTY_HINT = 'Пока нечего повторять. Пройдите уроки или загляните позже.';

/** Compact pill: title · warmth legend · review CTA with icon + count. */
export function MapReviewBar({
  dueCount,
  canReview,
  onReview,
  emptyHint = DEFAULT_EMPTY_HINT,
}: MapReviewBarProps) {
  return (
    <aside
      className="bg-card ring-foreground/5 flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2 ring-1"
      aria-label="Повторение"
    >
      <span className="text-muted-foreground shrink-0 text-xs font-medium">Повторение</span>
      <span className="bg-border hidden h-4 w-px sm:block" aria-hidden />
      <WarmthLegendItems className="min-w-0 flex-1" />
      <Button
        type="button"
        variant={canReview ? 'default' : 'outline'}
        size="sm"
        className="ml-auto h-8 gap-1.5 rounded-lg px-2.5"
        disabled={!canReview}
        title={canReview ? undefined : emptyHint}
        onClick={onReview}
      >
        <span aria-hidden className="inline-flex">
          <Icon icon={RefreshIcon} size={15} />
        </span>
        <span className="tabular-nums" aria-hidden>
          {canReview ? dueCount : '—'}
        </span>
        <span className="sr-only">{canReview ? `Повторение (${dueCount})` : 'Повторение'}</span>
      </Button>
    </aside>
  );
}
