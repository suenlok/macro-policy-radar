import { useState } from 'react';
import type { LiquiditySnapshot, LoadOrigin } from '../../types/liquidity';
import type { AlertHit } from '../../lib/alerts';
import { Segmented } from '../../components/ui';
import { RadarPage } from '../RadarPage';
import { MaturityWallPage } from '../MaturityWallPage';
import { TrendsPage } from '../TrendsPage';

type Sub = 'radar' | 'wall' | 'trend';

export function LiquidityTab({
  data,
  origin,
  fetchedAt,
  alerts,
  onGoBriefing,
}: {
  data: LiquiditySnapshot;
  origin: LoadOrigin | null;
  fetchedAt: string | null;
  alerts: AlertHit[];
  onGoBriefing: () => void;
}) {
  const [sub, setSub] = useState<Sub>('radar');

  return (
    <div>
      <div className="flex justify-center pt-3">
        <Segmented
          id="liq-sub"
          value={sub}
          onChange={setSub}
          options={[
            { value: 'radar', label: '今日雷达' },
            { value: 'wall', label: '到期压力墙' },
            { value: 'trend', label: '资金趋势' },
          ]}
        />
      </div>
      {sub === 'radar' && (
        <RadarPage
          data={data}
          origin={origin}
          fetchedAt={fetchedAt}
          alerts={alerts}
          onNavigate={(k) => {
            if (k === 'wall' || k === 'trend') setSub(k);
            else if (k === 'report') onGoBriefing();
          }}
        />
      )}
      {sub === 'wall' && <MaturityWallPage data={data} />}
      {sub === 'trend' && <TrendsPage data={data} />}
    </div>
  );
}
