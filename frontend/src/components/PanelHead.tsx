import type { ReactNode } from 'react';

interface Props {
  title: string;
  meta?: ReactNode;
  info?: string;
}

export default function PanelHead({ title, meta, info }: Props) {
  return (
    <div className="panel-head">
      <h2>{title}</h2>
      {meta ? <span className="panel-meta">{meta}</span> : null}
      {info ? <span className="info" tabIndex={0} data-tip={info} aria-label={info}>i</span> : null}
    </div>
  );
}
