import Link from 'next/link';

import { AuthHeroPanel } from '@/components/auth/AuthHeroPanel';
import { BridgeHiveLogo } from '@/components/auth/BridgeHiveLogo';

import '@/components/auth/auth-portal.css';

export type AuthPortalVariant = 'organization' | 'admin';

export function AuthShell({
  variant,
  title,
  description,
  eyebrow,
  children,
  footer,
  formWidth = 'default',
}: {
  variant: AuthPortalVariant;
  title: string;
  description: string;
  eyebrow: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  /** Wider form column for recovery and multi-field flows. */
  formWidth?: 'default' | 'wide';
}) {
  return (
    <div className="auth-portal" data-variant={variant} data-form-width={formWidth}>
      <div className="auth-portal-card">
        <AuthHeroPanel variant={variant} />

        <div className="auth-form-column">
          <span className="auth-form-atmosphere" aria-hidden="true">
            <span className="auth-form-atmosphere-base" />
            <span className="auth-form-atmosphere-mesh" />
            <span className="auth-form-atmosphere-aurora auth-form-atmosphere-aurora--a" />
            <span className="auth-form-atmosphere-aurora auth-form-atmosphere-aurora--b" />
            <span className="auth-form-atmosphere-horizon" />
            <span className="auth-form-atmosphere-orb auth-form-atmosphere-orb--teal" />
            <span className="auth-form-atmosphere-orb auth-form-atmosphere-orb--honey" />
            <span className="auth-form-atmosphere-orb auth-form-atmosphere-orb--sky" />
            <span className="auth-form-atmosphere-beam" />
            <span className="auth-form-atmosphere-sheen" />
            <span className="auth-form-atmosphere-grid" />
            <span className="auth-form-atmosphere-spark auth-form-atmosphere-spark--1" />
            <span className="auth-form-atmosphere-spark auth-form-atmosphere-spark--2" />
            <span className="auth-form-atmosphere-spark auth-form-atmosphere-spark--3" />
            <span className="auth-form-atmosphere-spark auth-form-atmosphere-spark--4" />
            <span className="auth-form-atmosphere-rim" />
          </span>

          <div className="auth-form-card auth-rise">
            <div className="auth-form-card-shell" aria-hidden="true" />
            <div className="auth-form-card-glow" aria-hidden="true" />

            <div className="auth-mobile-brand">
              <BridgeHiveLogo markSize={40} tone="light" />
              <p className="auth-mobile-eyebrow">Healthcare staffing platform</p>
            </div>

            <div className="auth-form-header">
              <p className="auth-form-eyebrow">{eyebrow}</p>
              <h1 className="auth-form-title">{title}</h1>
              <p className="auth-form-description">{description}</p>
            </div>

            <div className="auth-form-body">{children}</div>

            <div className="auth-form-footer">{footer}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthFooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className="auth-footer-link">
      {children}
    </Link>
  );
}
