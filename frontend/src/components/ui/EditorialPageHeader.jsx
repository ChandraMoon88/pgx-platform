import React from "react";

/**
 * Shared Awwwards-caliber Editorial Page Header.
 * - Desktop (>= 768px): horizontal split with kicker, bold fluid display title, subtitle, and right-aligned actions.
 * - Mobile (< 768px): strict vertical stack with full-width heading/description and stacked/wrapped actions below.
 */
export default function EditorialPageHeader({
  icon,
  kicker,
  title,
  subtitle,
  actions,
  className = "",
}) {
  return (
    <header className={`editorial-page-header${className ? ` ${className}` : ""}`}>
      <div className="editorial-header-left">
        {icon && <div className="uam-header-icon-box">{icon}</div>}
        <div className="editorial-header-text">
          {kicker && <div className="editorial-kicker">{kicker}</div>}
          <h1 className="fluid-display">{title}</h1>
          {subtitle && <p className="editorial-subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="editorial-header-actions">{actions}</div>}
    </header>
  );
}
