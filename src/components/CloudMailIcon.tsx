interface CloudMailIconProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-10 w-10',
} as const;

export function CloudMailIcon({ size = 'md', className = '' }: CloudMailIconProps) {
  return (
    <img
      src="/icon-192.png"
      alt=""
      aria-hidden="true"
      className={`inline-block shrink-0 object-contain ${SIZE_CLASSES[size]} ${className}`}
    />
  );
}
