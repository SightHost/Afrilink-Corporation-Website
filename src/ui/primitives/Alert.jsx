// @ts-check
// Alert (DESIGN.md `alert`): tone tint, 4px left rule in the tone colour and a
// leading icon. Danger alerts are role="alert"; the rest role="status".
import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { Button } from './Button.jsx';

export const alertTones = {
  info: 'bg-status-info-bg text-status-info-fg border-status-info-fg',
  success: 'bg-status-success-bg text-status-success-fg border-status-success-fg',
  warning: 'bg-status-warning-bg text-status-warning-fg border-status-warning-fg',
  danger: 'bg-status-danger-bg text-status-danger-fg border-status-danger-fg',
};
const icons = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: AlertCircle };

/**
 * @param {{
 *   tone?: keyof typeof alertTones, title?: React.ReactNode, action?: React.ReactNode,
 *   onDismiss?: () => void, className?: string, children?: React.ReactNode,
 * } & Record<string, any>} props
 */
export function Alert({ tone = 'info', title, action, onDismiss, className, children, ...rest }) {
  const Icon = icons[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-md border-l-4 px-4 py-3 text-body-sm', alertTones[tone], className)} {...rest}>
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children}
        {action && <div className="mt-2">{action}</div>}
      </div>
      {onDismiss && (
        <Button variant="plain" iconOnly aria-label="Dismiss" onPress={onDismiss} className="-m-1 rounded-full p-1">
          <X aria-hidden="true" className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
