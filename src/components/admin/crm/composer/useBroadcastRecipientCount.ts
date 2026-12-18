'use client';

import { useEffect, useState } from 'react';
import { getBroadcastRecipientCount } from '@/lib/actions/crm';

/**
 * Debounced audience size for the current targeting chips.
 *
 * `getBroadcastRecipientCount` is an uncapped `count: 'exact'` over
 * `crm_contacts`, so it runs 300ms after the last chip click rather than on
 * every click. A failed count is never reported as zero: `countFailed` tells
 * the composer the audience is unknown, not empty.
 */
export function useBroadcastRecipientCount(
  selectedStatuses: string[],
  selectedDistricts: string[],
  selectedTags: string[]
) {
  const [recipientCount, setRecipientCount] = useState<number | null>(null);
  const [excludedCount, setExcludedCount] = useState(0);
  const [calculatingCount, setCalculatingCount] = useState(false);
  const [countFailed, setCountFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchCount = async () => {
      setCalculatingCount(true);
      try {
        const count = await getBroadcastRecipientCount({
          targetStatus: selectedStatuses,
          targetDistricts: selectedDistricts,
          targetTags: selectedTags,
        });
        if (active) {
          setRecipientCount(count.count);
          setExcludedCount(count.excludedCount);
          setCountFailed(false);
        }
      } catch {
        if (active) {
          // Zero would be a lie: the audience is unknown, not empty. Keep the
          // last good number hidden and tell the author the count could not be
          // taken — an empty badge reads as "no one matches".
          setRecipientCount(null);
          setCountFailed(true);
        }
      } finally {
        if (active) setCalculatingCount(false);
      }
    };

    const timer = setTimeout(fetchCount, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selectedStatuses, selectedDistricts, selectedTags]);

  return { recipientCount, excludedCount, calculatingCount, countFailed };
}
