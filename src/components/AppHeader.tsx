import type { ReactNode } from 'react';

/** Square chip glyph used as the product mark. */
export function BrandGlyph({ size = 22 }: { size?: number }) {
  return (
    <span className="brand-glyph" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 16 16" fill="none">
        <rect x="3" y="3" width="10" height="10" rx="1" stroke="#000" strokeWidth="1.6" />
        <rect x="6" y="6" width="4" height="4" fill="#000" />
        <path d="M6 0.5v2M10 0.5v2M6 13.5v2M10 13.5v2M0.5 6h2M0.5 10h2M13.5 6h2M13.5 10h2" stroke="#000" strokeWidth="1.3" />
      </svg>
    </span>
  );
}

interface AppHeaderProps {
  /** Left side content after the brand (breadcrumb, title, etc.). */
  children?: ReactNode;
  /** Right side actions. */
  actions?: ReactNode;
  onBrandClick?: () => void;
  /** Hide the "CUDA Lab" wordmark text on narrow layouts that need the room. */
  compactBrand?: boolean;
}

export function AppHeader({ children, actions, onBrandClick, compactBrand }: AppHeaderProps) {
  const brand = (
    <span className="brand-mark">
      <BrandGlyph />
      <span className={compactBrand ? 'hide-narrow' : undefined}>CUDA Lab</span>
    </span>
  );

  return (
    <header className="app-topbar">
      <div className="app-topbar-inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          {onBrandClick ? (
            <button type="button" onClick={onBrandClick} aria-label="CUDA Lab home" style={{ padding: 0, display: 'inline-flex' }}>
              {brand}
            </button>
          ) : (
            brand
          )}
          {children && <span className="topbar-divider" />}
          {children}
        </div>
        {actions && <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>{actions}</div>}
      </div>
    </header>
  );
}
