import { X } from 'lucide-react';
import { cx } from '../../lib/cx';
import { HandQueue } from '../moderation/HandQueue';
import { ParticipantsPanel } from '../moderation/ParticipantsPanel';
import type { PanelId } from './ControlDock';
import { useHandQueue, useParticipantList, useSelfRole } from './roomStore';
import s from './classroom.module.css';

interface SidePanelProps {
  panel: PanelId;
  onPanel: (p: PanelId) => void;
  onInvite: () => void;
  onClose: () => void;
}

export function SidePanel({ panel, onPanel, onInvite, onClose }: SidePanelProps) {
  const isHost = useSelfRole() === 'host';
  const count = useParticipantList().length;
  const hands = useHandQueue().length;

  return (
    <aside className={s.panel} aria-label="Painel lateral">
      <header className={s.panelHead}>
        <div className={s.tabs} role="tablist">
          <button role="tab" aria-selected={panel === 'people'} className={cx(s.tab, panel === 'people' && s.tabActive)} onClick={() => onPanel('people')}>
            Pessoas <span className={s.tabCount}>{count}</span>
          </button>
          {isHost && (
            <button role="tab" aria-selected={panel === 'hands'} className={cx(s.tab, panel === 'hands' && s.tabActive)} onClick={() => onPanel('hands')}>
              Mãos <span className={cx(s.tabCount, hands > 0 && s.tabCountWarn)}>{hands}</span>
            </button>
          )}
        </div>
        <button className={s.panelClose} onClick={onClose} aria-label="Fechar painel">
          <X size={18} />
        </button>
      </header>
      <div className={s.panelScroll} role="tabpanel">
        {panel === 'hands' && isHost ? <HandQueue /> : <ParticipantsPanel onInvite={onInvite} />}
      </div>
    </aside>
  );
}
