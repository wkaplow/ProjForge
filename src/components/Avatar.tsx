import { useState } from 'react';
import { TeamMember } from '../types/requirements';

interface AvatarProps {
  member: TeamMember | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  showName?: boolean;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-5 h-5 text-[10px]',
  sm: 'w-6 h-6 text-[11px]',
  md: 'w-8 h-8 text-xs',
};

export function Avatar({ member, size = 'sm', showName = false }: AvatarProps) {
  const [imgError, setImgError] = useState(false);

  if (!member) {
    return (
      <span className="inline-flex items-center gap-2 text-slate-400">
        <span
          className={`${SIZE_CLASSES[size]} inline-flex items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-400 font-medium shrink-0`}
          aria-hidden="true"
        >
          ?
        </span>
        {showName && <span className="text-xs text-slate-400 truncate">Unassigned</span>}
      </span>
    );
  }

  const showImage = Boolean(member.avatarUrl) && !imgError;

  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      {showImage ? (
        <img
          src={member.avatarUrl}
          alt={member.name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover border border-slate-200 shrink-0`}
        />
      ) : (
        <span
          className={`${SIZE_CLASSES[size]} inline-flex items-center justify-center rounded-full bg-slate-200 text-slate-700 font-semibold shrink-0`}
          aria-hidden="true"
        >
          {member.initials}
        </span>
      )}
      {showName && (
        <span className="text-xs font-medium text-slate-700 truncate">{member.name}</span>
      )}
    </span>
  );
}
