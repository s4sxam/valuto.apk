import {
  BellRing,
  Flame,
  Sparkles,
  Trophy,
  Wind,
} from 'lucide-react';
import { NotificationMood } from '../domain/notificationEngine';

export function getMoodIcon(mood: NotificationMood) {
  switch (mood) {
    case 'motivation':
      return Flame;
    case 'calm':
      return Wind;
    case 'playful':
      return Sparkles;
    case 'reminder':
      return BellRing;
    case 'celebration':
      return Trophy;
  }
}
