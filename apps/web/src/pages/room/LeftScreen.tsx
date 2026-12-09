import { useNavigate } from 'react-router-dom';
import { Home, RotateCcw } from 'lucide-react';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Brand';
import s from './room.module.css';

interface LeftScreenProps {
  title: string;
  reason: string;
  /** Ausente quando não há sala para onde voltar (link inválido). */
  onRejoin?: () => void;
}

export function LeftScreen({ title, reason, onRejoin }: LeftScreenProps) {
  const navigate = useNavigate();
  return (
    <div className={`theme-dark ${s.page} ${s.centered}`}>
      <section className={s.leftCard} aria-live="polite">
        <Logo variant="emblem" tone="light" height={56} />
        <h1 className={s.leftTitle}>{title}</h1>
        <p className={s.leftReason}>{reason}</p>
        <div className={s.leftActions}>
          {onRejoin && (
            <Button icon={<RotateCcw size={18} />} onClick={onRejoin}>
              Voltar para a aula
            </Button>
          )}
          <Button variant={onRejoin ? 'secondary' : 'primary'} icon={<Home size={18} />} onClick={() => navigate('/')}>
            Ir para o início
          </Button>
        </div>
      </section>
    </div>
  );
}
