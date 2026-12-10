import { Check, Circle } from 'pixelarticons/react';
import { PASSWORD_RULES } from '@eenv/shared/auth';
import { cn } from '@/lib/utils';

/** Live checklist of the shared password rules. */
export function PasswordRules({ password }: { password: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs" aria-label="Règles du mot de passe">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(password);
        const Icon = ok ? Check : Circle;
        return (
          <li
            key={rule.label}
            className={cn('flex items-center gap-1.5', ok ? 'text-brand-text' : 'text-label-2')}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden />
            {rule.label}
            <span className="sr-only">{ok ? ' : respectée' : ' : à respecter'}</span>
          </li>
        );
      })}
    </ul>
  );
}
