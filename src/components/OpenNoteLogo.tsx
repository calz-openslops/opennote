import React from 'react';
import darkInkLogo from './logos/opennote_dark_wordmark.png';
import lightInkLogo from './logos/opennote_light_wordmark.png';
import darkInkShortcut from './logos/opennote_dark_shortcut.png';
import lightInkShortcut from './logos/opennote_light_shortcut.png';
import type { ThemeMode } from '../types';

interface OpenNoteLogoProps {
  /**
   * Optional explicit theme override. When omitted, automatically follows
   * Tailwind's `.dark` class on `<html>` with zero layout shift.
   */
  theme?: ThemeMode;
  /**
   * 'full' renders the main `opennote.` wordmark; 'shortcut' renders the compact `note.` mark.
   */
  variant?: 'full' | 'shortcut';
  className?: string;
  alt?: string;
}

/**
 * Renders the official opennote brand marks from `src/components/logos`:
 * - Light theme uses the dark-ink mark (`opennote_logo_final_dark*.png`)
 * - Dark theme uses the light-ink mark (`opennote_logo_final_light*.png`)
 */
export const OpenNoteLogo: React.FC<OpenNoteLogoProps> = ({
  theme,
  variant = 'full',
  className = 'h-5 w-auto',
  alt = 'opennote',
}) => {
  const darkInkSrc = variant === 'shortcut' ? darkInkShortcut : darkInkLogo;
  const lightInkSrc = variant === 'shortcut' ? lightInkShortcut : lightInkLogo;

  if (theme) {
    return (
      <img
        src={theme === 'dark' ? lightInkSrc : darkInkSrc}
        alt={alt}
        draggable={false}
        className={`select-none object-contain ${className}`}
      />
    );
  }

  return (
    <span className="inline-flex items-center shrink-0">
      <img
        src={darkInkSrc}
        alt={alt}
        draggable={false}
        className={`block dark:hidden select-none object-contain ${className}`}
      />
      <img
        src={lightInkSrc}
        alt={alt}
        draggable={false}
        className={`hidden dark:block select-none object-contain ${className}`}
      />
    </span>
  );
};
