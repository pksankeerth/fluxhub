import React, { useEffect, useState } from 'react';

export interface IllustratedAvatarOption {
  id: string;
  label: string;
  url: string;
  style: 'adventurer' | 'avataaars' | 'lorelei' | 'bottts' | 'fun-emoji';
}

export const CHARACTER_AVATARS: IllustratedAvatarOption[] = [
  {
    id: 'char-nova',
    label: 'Nova',
    style: 'adventurer',
    url: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Nova&backgroundColor=b6e3f4,c0aede',
  },
  {
    id: 'char-kai',
    label: 'Kai',
    style: 'adventurer',
    url: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Kai&backgroundColor=d1d4f9,ffd5dc',
  },
  {
    id: 'char-aria',
    label: 'Aria',
    style: 'lorelei',
    url: 'https://api.dicebear.com/9.x/lorelei/svg?seed=Aria&backgroundColor=c0aede,b6e3f4',
  },
  {
    id: 'char-leo',
    label: 'Leo',
    style: 'adventurer',
    url: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Leo&backgroundColor=ffdfbf,ffd5dc',
  },
  {
    id: 'char-maya',
    label: 'Maya',
    style: 'lorelei',
    url: 'https://api.dicebear.com/9.x/lorelei/svg?seed=Maya&backgroundColor=ffd5dc,ffdfbf',
  },
  {
    id: 'char-zayn',
    label: 'Zayn',
    style: 'avataaars',
    url: 'https://api.dicebear.com/9.x/avataaars/svg?seed=Zayn&backgroundColor=b6e3f4',
  },
  {
    id: 'char-elena',
    label: 'Elena',
    style: 'avataaars',
    url: 'https://api.dicebear.com/9.x/avataaars/svg?seed=Elena&backgroundColor=c0aede',
  },
  {
    id: 'char-milo',
    label: 'Milo',
    style: 'adventurer',
    url: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Milo&backgroundColor=d1d4f9',
  },
  {
    id: 'char-soren',
    label: 'Soren',
    style: 'lorelei',
    url: 'https://api.dicebear.com/9.x/lorelei/svg?seed=Soren&backgroundColor=b6e3f4',
  },
  {
    id: 'char-chloe',
    label: 'Chloe',
    style: 'avataaars',
    url: 'https://api.dicebear.com/9.x/avataaars/svg?seed=Chloe&backgroundColor=ffd5dc',
  },
  {
    id: 'char-rohan',
    label: 'Rohan',
    style: 'avataaars',
    url: 'https://api.dicebear.com/9.x/avataaars/svg?seed=Rohan&backgroundColor=ffdfbf',
  },
  {
    id: 'char-luna',
    label: 'Luna',
    style: 'lorelei',
    url: 'https://api.dicebear.com/9.x/lorelei/svg?seed=Luna&backgroundColor=d1d4f9',
  },
  {
    id: 'char-felix',
    label: 'Felix',
    style: 'adventurer',
    url: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Felix&backgroundColor=b6e3f4',
  },
  {
    id: 'char-nina',
    label: 'Nina',
    style: 'avataaars',
    url: 'https://api.dicebear.com/9.x/avataaars/svg?seed=Nina&backgroundColor=c0aede',
  },
];

export const STYLIZED_AVATARS: IllustratedAvatarOption[] = [
  {
    id: 'sty-spark',
    label: 'Spark',
    style: 'bottts',
    url: 'https://api.dicebear.com/9.x/bottts/svg?seed=Spark&backgroundColor=b6e3f4',
  },
  {
    id: 'sty-bolt',
    label: 'Bolt',
    style: 'bottts',
    url: 'https://api.dicebear.com/9.x/bottts/svg?seed=Bolt&backgroundColor=c0aede',
  },
  {
    id: 'sty-atlas',
    label: 'Atlas',
    style: 'bottts',
    url: 'https://api.dicebear.com/9.x/bottts/svg?seed=Atlas&backgroundColor=d1d4f9',
  },
  {
    id: 'sty-pixel',
    label: 'Pixel',
    style: 'bottts',
    url: 'https://api.dicebear.com/9.x/bottts/svg?seed=Pixel&backgroundColor=ffd5dc',
  },
  {
    id: 'sty-orbit',
    label: 'Orbit',
    style: 'bottts',
    url: 'https://api.dicebear.com/9.x/bottts/svg?seed=Orbit&backgroundColor=ffdfbf',
  },
  {
    id: 'sty-echo',
    label: 'Echo',
    style: 'bottts',
    url: 'https://api.dicebear.com/9.x/bottts/svg?seed=Echo&backgroundColor=b6e3f4',
  },
  {
    id: 'sty-sunny',
    label: 'Sunny',
    style: 'fun-emoji',
    url: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Sunny&backgroundColor=ffdfbf',
  },
  {
    id: 'sty-chill',
    label: 'Chill',
    style: 'fun-emoji',
    url: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Chill&backgroundColor=b6e3f4',
  },
  {
    id: 'sty-breeze',
    label: 'Breeze',
    style: 'fun-emoji',
    url: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Breeze&backgroundColor=c0aede',
  },
  {
    id: 'sty-glow',
    label: 'Glow',
    style: 'fun-emoji',
    url: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Glow&backgroundColor=ffd5dc',
  },
  {
    id: 'sty-zephyr',
    label: 'Zephyr',
    style: 'fun-emoji',
    url: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Zephyr&backgroundColor=d1d4f9',
  },
  {
    id: 'sty-vibe',
    label: 'Vibe',
    style: 'fun-emoji',
    url: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Vibe&backgroundColor=b6e3f4',
  },
  {
    id: 'sty-comet',
    label: 'Comet',
    style: 'bottts',
    url: 'https://api.dicebear.com/9.x/bottts/svg?seed=Comet&backgroundColor=d1d4f9',
  },
  {
    id: 'sty-prism',
    label: 'Prism',
    style: 'fun-emoji',
    url: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=Prism&backgroundColor=c0aede',
  },
];

export const AVATAR_EMOJIS = [
  '🎬', '🍿', '🎥', '🎞️', '🎭', '🎟️',
  '🚀', '🛸', '🌌', '🌟', '⚡', '🔥',
  '🎮', '🕹️', '🎧', '🎵', '🎸', '🎹',
  '🦊', '🐼', '🦁', '🐯', '🐨', '🦉',
  '🐙', '🦋', '🐉', '🦄', '🧸', '🤖',
  '👾', '🧙', '🦸', '🥷', '🧑‍🚀', '🌊',
];

export const AVATAR_COLORS = [
  '#06B6D4',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F43F5E',
  '#F97316',
  '#F59E0B',
  '#10B981',
  '#14B8A6',
];

export function isAvatarImageUrl(value?: string): boolean {
  if (!value) return false;
  return /^(https?:\/\/|data:image\/|\/)/i.test(value.trim());
}

export function preloadIllustratedAvatars(): void {
  if (typeof window === 'undefined') return;
  for (const item of [...CHARACTER_AVATARS, ...STYLIZED_AVATARS]) {
    const img = new window.Image();
    img.decoding = 'async';
    img.src = item.url;
  }
}

export const ProfileAvatarVisual: React.FC<{
  avatar: string;
  alt?: string;
  fallbackEmoji?: string;
  imgClassName?: string;
  emojiClassName?: string;
}> = ({
  avatar,
  alt = 'Profile avatar',
  fallbackEmoji = '🎬',
  imgClassName = 'h-full w-full object-cover',
  emojiClassName = 'leading-none',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatar]);

  if (isAvatarImageUrl(avatar) && !failed) {
    return (
      <img
        src={avatar.trim()}
        alt={alt}
        loading="eager"
        decoding="async"
        onError={() => setFailed(true)}
        className={imgClassName}
      />
    );
  }

  return (
    <span className={emojiClassName}>
      {isAvatarImageUrl(avatar) ? fallbackEmoji : avatar || fallbackEmoji}
    </span>
  );
};
