// @ts-check
// Sidebar (EXPERIENCE.md "Navigation chrome", DESIGN.md `admin-sidebar`): the
// navy navigation column shared by PortalShell and, later, AdminShell. Logo
// at the top, grouped items with lucide icons, an account menu and a footer
// at the bottom. The active item has a gold left bar, bold text and
// aria-current="page", so it is never shown by colour alone (INV-14).
import React, { useId } from 'react';
import { cn } from '../lib/cn.js';
import { Button, focusRingInverse } from '../primitives/Button.jsx';

/**
 * @typedef {object} SidebarItem
 * @property {string} href
 * @property {string} label
 * @property {React.ComponentType<any>} [icon] a lucide icon
 * @property {boolean} [active]
 */

/**
 * @typedef {object} SidebarGroup
 * @property {string} [label] group heading (e.g. "Company"); none for the first group
 * @property {SidebarItem[]} items
 */

/**
 * @param {{
 *   groups: SidebarGroup[],
 *   label?: string,
 *   logoSrc?: string,
 *   logoAlt?: string,
 *   header?: React.ReactNode,
 *   accountMenu?: React.ReactNode,
 *   footer?: React.ReactNode,
 *   onNavigate?: () => void,
 *   className?: string,
 * }} props `label` names the nav landmark; `onNavigate` runs after an item is pressed (the drawer closes)
 */
export function Sidebar({ groups, label = 'Main', logoSrc, logoAlt = 'Afrilink', header, accountMenu, footer, onNavigate, className }) {
  const baseId = useId();
  return (
    <div className={cn('flex h-full w-admin-sidebar flex-col bg-surface-inverse text-text-on-inverse', className)}>
      {logoSrc && (
        <div className="px-6 pb-6 pt-8">
          <img src={logoSrc} alt={logoAlt} className="h-9 w-auto" />
        </div>
      )}
      {header}
      <nav aria-label={label} className="flex-1 space-y-6 px-3 pb-6">
        {groups.map((group, gi) => {
          const headingId = `${baseId}-group-${gi}`;
          return (
            <div key={group.label ?? gi}>
              {group.label && (
                <p id={headingId} className="mb-2 px-3 text-caption text-text-accent-on-inverse">
                  {group.label}
                </p>
              )}
              <ul className="space-y-1" aria-labelledby={group.label ? headingId : undefined}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Button
                        variant="plain"
                        href={item.href}
                        aria-current={item.active ? 'page' : undefined}
                        onPress={onNavigate}
                        className={cn(
                          'flex min-h-control-md w-full items-center justify-start gap-3 rounded-none rounded-r-full border-l-4 px-3 text-left text-body-sm',
                          focusRingInverse,
                          item.active
                            ? 'border-afrilink-gold bg-text-on-inverse/10 font-bold text-text-on-inverse'
                            : 'border-transparent font-medium text-text-on-inverse/85 data-[hovered]:bg-text-on-inverse/5 data-[hovered]:text-text-on-inverse'
                        )}
                      >
                        {Icon && <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />}
                        <span>{item.label}</span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      {accountMenu && <div className="border-t border-text-on-inverse/15 px-3 py-4">{accountMenu}</div>}
      {footer && <div className="border-t border-text-on-inverse/15 px-6 py-4">{footer}</div>}
    </div>
  );
}
