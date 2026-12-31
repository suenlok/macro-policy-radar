import { useState } from 'react';
import type { FiscalLoadOrigin, FiscalSnapshot } from '../../types/fiscal';
import type { FiscalAlertHit } from '../../lib/fiscalAlerts';
import { Segmented } from '../../components/ui';
import { FiscalOverviewPage } from './FiscalOverviewPage';
import { ProvincesPage } from './ProvincesPage';
import { LocalDebtPage } from './LocalDebtPage';

type Sub = 'overview' | 'provinces' | 'debt';

export function FiscalTab({
  data,
  origin,
  fetchedAt,
  alerts,
  onGoBriefing,
}: {
  data: FiscalSnapshot;
  origin: FiscalLoadOrigin | null;
  fetchedAt: string | null;
  alerts: FiscalAlertHit[];
  onGoBriefing: () => void;
}) {
  const [sub, setSub] = useState<Sub>('overview');

  return (
    <div className="engine-fiscal">
      <div className="flex justify-center pt-3">
        <Segmented
          id="fiscal-sub"
          value={sub}
          onChange={setSub}
          options={[
            { value: 'overview', label: '全国两本账' },
            { value: 'provinces', label: '31省排行' },
            { value: 'debt', label: '地方债' },
          ]}
        />
      </div>
      {sub === 'overview' && (
        <FiscalOverviewPage
          data={data}
          origin={origin}
          fetchedAt={fetchedAt}
          alerts={alerts}
          onNavigateReport={onGoBriefing}
        />
      )}
      {sub === 'provinces' && <ProvincesPage data={data} />}
      {sub === 'debt' && <LocalDebtPage data={data} />}
    </div>
  );
}
