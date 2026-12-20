import type { ComponentPropsWithoutRef, CSSProperties } from 'react';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'min' | 'max' | 'value'> & {
  min: number;
  max: number;
  value: number;
};

export default function SettingsRange({ min, max, value, className, style, ...props }: Props) {
  const progress = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  return (
    <input {...props} type="range" min={min} max={max} value={value}
      className={'tl-range ' + (className ?? '')}
      style={{ ...style, '--progress': progress * 100 + '%' } as CSSProperties} />
  );
}
