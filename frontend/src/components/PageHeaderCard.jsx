import React from "react";

/**
 * Shared mobile-first page header / hero card.
 * - Mobile (< 768px): stacks icon + badge + title + description full width, actions full width below.
 * - Desktop (>= 768px): horizontal row with actions aligned right.
 */
export default function PageHeaderCard({
  icon,
  badge,
  title,
  subtitle,
  actions,
  className = "",
}) {
  return (
    <div className={`pgx-page-header${className ? ` ${className}` : ""}`}>
      <div className="pgx-page-header-left">
        {icon && <div className="uam-header-icon-box">{icon}</div>}
        <div className="pgx-page-header-text">
          {badge && <div className="uam-header-badge">{badge}</div>}
          <h1 className="uam-title">{title}</h1>
          {subtitle && <p className="uam-subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="pgx-page-header-actions">{actions}</div>}
    </div>
  );
}
