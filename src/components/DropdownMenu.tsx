import React, { useEffect, useRef } from 'react';

interface DropdownMenuProps {
  isOpen: boolean;
  onClose: () => void;
  align?: 'left' | 'right';
  widthClass?: string;
  trigger: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Reusable accessible popover menu for v0.0.6's streamlined dropdown navigation.
 * Closes automatically on outside click or Escape key.
 */
export const DropdownMenu: React.FC<DropdownMenuProps> = ({
  isOpen,
  onClose,
  align = 'right',
  widthClass = 'w-60',
  trigger,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {trigger}
      {isOpen && (
        <div
          role="menu"
          className={`absolute top-full mt-1.5 z-40 ${widthClass} ${
            align === 'left' ? 'left-0' : 'right-0'
          } rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 text-xs text-slate-700 dark:text-slate-200`}
        >
          {children}
        </div>
      )}
    </div>
  );
};

interface DropdownItemProps {
  icon?: React.ReactNode;
  label: React.ReactNode;
  hint?: React.ReactNode;
  danger?: boolean;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export const DropdownItem: React.FC<DropdownItemProps> = ({
  icon,
  label,
  hint,
  danger,
  active,
  disabled,
  onClick,
}) => (
  <button
    type="button"
    role="menuitem"
    disabled={disabled}
    onClick={onClick}
    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors disabled:opacity-45 disabled:pointer-events-none ${
      danger
        ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
        : active
          ? 'bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium'
          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
    }`}
  >
    <span className="inline-flex items-center gap-2.5 min-w-0">
      {icon && <span className="shrink-0 opacity-85">{icon}</span>}
      <span className="truncate">{label}</span>
    </span>
    {hint && (
      <span className="text-[11px] text-slate-400 dark:text-slate-400 shrink-0 font-mono">
        {hint}
      </span>
    )}
  </button>
);

export const DropdownDivider: React.FC = () => (
  <div className="my-1.5 h-px bg-slate-200/80 dark:bg-slate-800" role="separator" />
);

export const DropdownSectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-400">
    {children}
  </div>
);
