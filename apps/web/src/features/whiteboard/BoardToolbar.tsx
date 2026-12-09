import { Eraser, Highlighter, PenLine, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { BOARD_COLORS, type BoardTool } from '@novera/shared';
import { cx } from '../../lib/cx';
import s from './whiteboard.module.css';

const TOOLS: Array<{ id: BoardTool; label: string; icon: LucideIcon }> = [
  { id: 'pen', label: 'Caneta', icon: PenLine },
  { id: 'highlighter', label: 'Marca-texto', icon: Highlighter },
  { id: 'eraser', label: 'Borracha', icon: Eraser },
];
const SIZE_LABELS = ['Fina', 'Média', 'Grossa'];

interface BoardToolbarProps {
  tool: BoardTool;
  onTool: (tool: BoardTool) => void;
  color: string;
  onColor: (color: string) => void;
  sizeIndex: number;
  onSize: (index: number) => void;
  onUndo: () => void;
  /** Só o anfitrião limpa o quadro. */
  onClear?: () => void;
}

export function BoardToolbar({ tool, onTool, color, onColor, sizeIndex, onSize, onUndo, onClear }: BoardToolbarProps) {
  return (
    <div className={s.toolbar} role="toolbar" aria-label="Ferramentas do quadro" aria-orientation="vertical">
      <div className={s.group} role="radiogroup" aria-label="Ferramenta">
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="radio"
            aria-checked={tool === id}
            className={cx(s.tool, tool === id && s.toolActive)}
            onClick={() => onTool(id)}
            title={label}
            aria-label={label}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>

      <div className={s.divider} />

      <div className={cx(s.group, s.swatches)} role="radiogroup" aria-label="Cor">
        {BOARD_COLORS.map((c) => (
          <button
            key={c.id}
            role="radio"
            aria-checked={color === c.value && tool !== 'eraser'}
            className={cx(s.swatch, color === c.value && tool !== 'eraser' && s.swatchActive)}
            style={{ background: c.value }}
            onClick={() => onColor(c.value)}
            title={c.label}
            aria-label={c.label}
          />
        ))}
      </div>

      <div className={s.divider} />

      <div className={s.group} role="radiogroup" aria-label="Espessura">
        {SIZE_LABELS.map((label, i) => (
          <button
            key={label}
            role="radio"
            aria-checked={sizeIndex === i}
            className={cx(s.tool, sizeIndex === i && s.toolActive)}
            onClick={() => onSize(i)}
            title={`Espessura ${label.toLowerCase()}`}
            aria-label={`Espessura ${label.toLowerCase()}`}
          >
            <span className={s.sizeDot} style={{ width: 4 + i * 5, height: 4 + i * 5 }} />
          </button>
        ))}
      </div>

      <div className={s.divider} />

      <button className={s.tool} onClick={onUndo} title="Desfazer (Ctrl+Z)" aria-label="Desfazer meu último traço">
        <Undo2 size={18} />
      </button>
      {onClear && (
        <button className={cx(s.tool, s.danger)} onClick={onClear} title="Limpar quadro" aria-label="Limpar quadro para todos">
          <Trash2 size={18} />
        </button>
      )}
    </div>
  );
}
