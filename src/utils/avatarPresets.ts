export interface AvatarPreset {
  key: string;
  label: string;
  emoji: string;
  color: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { key: 'avatar:father', label: 'Father', emoji: '👨', color: '#3A86FF' },
  { key: 'avatar:mother', label: 'Mother', emoji: '👩', color: '#DB2777' },
  { key: 'avatar:brother', label: 'Brother', emoji: '👦', color: '#0FA39A' },
  { key: 'avatar:sister', label: 'Sister', emoji: '👧', color: '#8B2FC9' },
  { key: 'avatar:son', label: 'Son', emoji: '🧑', color: '#1B8A4E' },
  { key: 'avatar:daughter', label: 'Daughter', emoji: '👱‍♀️', color: '#E11D48' },
  { key: 'avatar:grandpa', label: 'Grandpa', emoji: '👴', color: '#5E607D' },
  { key: 'avatar:grandma', label: 'Grandma', emoji: '👵', color: '#CC5500' },
  { key: 'avatar:uncle', label: 'Uncle', emoji: '🧔', color: '#141527' },
  { key: 'avatar:aunt', label: 'Aunt', emoji: '👩‍🦱', color: '#9C27B0' },
  { key: 'avatar:baby', label: 'Baby', emoji: '👶', color: '#D98E04' },
  { key: 'avatar:family', label: 'Family', emoji: '👨‍👩‍👧‍👦', color: '#FF6B00' },
];

export function resolveAvatarPreset(key?: string): AvatarPreset {
  return AVATAR_PRESETS.find((p) => p.key === key) ?? AVATAR_PRESETS[0];
}
