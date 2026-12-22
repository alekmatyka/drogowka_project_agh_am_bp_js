import { useState } from 'react';
import type { FocusEvent, MouseEvent, ReactNode } from 'react';

interface Props {
  title: string;
  meta?: ReactNode;
  info?: string;
}

export default function PanelHead({ title, meta, info }: Props) {
  const [opensUp, setOpensUp] = useState(false);

  const placeTip = (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    const icon = event.currentTarget.getBoundingClientRect();
    const box = event.currentTarget.closest('.sidebar-body')?.getBoundingClientRect();
    const top = box?.top ?? 0;
    const height = box?.height ?? window.innerHeight;
    setOpensUp(icon.top - top > height / 2);
  };

  return (
    <div className="panel-head">
      <h2>{title}</h2>
      {meta ? <span className="panel-meta">{meta}</span> : null}
      {info ? (
        <span
          className={`info${opensUp ? ' up' : ''}`}
          tabIndex={0}
          data-tip={info}
          aria-label={info}
          onMouseEnter={placeTip}
          onFocus={placeTip}
        >
          i
        </span>
      ) : null}
    </div>
  );
}
