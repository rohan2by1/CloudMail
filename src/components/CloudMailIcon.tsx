interface CloudMailIconProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  xs: 'h-6 w-6 rounded-lg p-0.5',
  sm: 'h-7 w-7 rounded-lg p-1',
  md: 'h-9 w-9 rounded-xl p-1',
  lg: 'h-10 w-10 rounded-xl p-1',
} as const;

export function CloudMailIcon({ size = 'md', className = '' }: CloudMailIconProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-white ring-1 ring-slate-200/90 dark:bg-zinc-100 dark:ring-zinc-700 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src="/icon-192.png"
        alt=""
        aria-hidden="true"
        className="h-full w-full object-contain"
      />
    </span>
  );
}
