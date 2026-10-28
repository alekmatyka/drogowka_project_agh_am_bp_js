import { useEffect, useRef } from 'react';

export interface MapContextMenuItem {
  label: string;
  onSelect: () => void;
}

interface Props {
  point: [number, number];
  size: [number, number];
  title: string;
  items: MapContextMenuItem[];
  onClose: () => void;
}

const MENU_WIDTH = 230;
const ITEM_HEIGHT = 29;

export default function MapContextMenu({ point, size, title, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('wheel', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('wheel', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const menuHeight = (items.length + 1) * ITEM_HEIGHT;

  return (
    <div
      ref={ref}
      className="context-menu"
      style={{
        left: point[0] + MENU_WIDTH > size[0] ? point[0] - MENU_WIDTH : point[0],
        top: point[1] + menuHeight > size[1] ? Math.max(0, point[1] - menuHeight) : point[1],
        width: MENU_WIDTH,
      }}
      onContextMenu={event => event.preventDefault()}
    >
      <div className="context-menu-title">{title}</div>
      {items.map(item => (
        <button
          key={item.label}
          type="button"
          onClick={() => {
            item.onSelect();
            onClose();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
