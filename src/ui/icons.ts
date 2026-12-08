/**
 * Line icons (Lucide, ISC). One stroke weight everywhere; color follows the
 * text (currentColor). Only the icons imported here end up in the bundle.
 */
import {
  BedDouble, Bus, CalendarDays, Check, ChevronDown, Cloud, CloudOff, Compass, Eye, Footprints,
  Globe, Link, MapPin, MapPinOff, Map as MapIcon, MonitorSmartphone, Moon, Navigation, Pencil, Plane,
  Plus, RefreshCw, Search, Settings2, StickyNote, Sun, Utensils, Van, Wallet,
} from 'lucide';
import type { ItemType } from '../domain/schema';

type IconNode = [tag: string, attrs: Record<string, string | number | undefined>][];

const ICONS = {
  plane: Plane, bus: Bus, van: Van, bed: BedDouble, boot: Footprints, compass: Compass,
  food: Utensils, note: StickyNote, sun: Sun, moon: Moon, globe: Globe, calendar: CalendarDays,
  map: MapIcon, settings: Settings2, plus: Plus, link: Link, devices: MonitorSmartphone,
  pencil: Pencil, search: Search, pin: MapPin, nopin: MapPinOff, check: Check, down: ChevronDown,
  cloud: Cloud, cloudoff: CloudOff, sync: RefreshCw, eye: Eye, wallet: Wallet, navigate: Navigation,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

/** Inline SVG markup. `label` makes it announced; otherwise it is decorative. */
export function icon(name: IconName, opts: { size?: number; label?: string } = {}): string {
  const size = opts.size ?? 20;
  const body = (ICONS[name] as IconNode)
    .map(([tag, attrs]) =>
      `<${tag} ${Object.entries(attrs).filter(([, v]) => v != null).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('');
  const a11y = opts.label ? `role="img" aria-label="${opts.label}"` : 'aria-hidden="true"';
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
}

const TYPE_ICON: Record<ItemType, IconName> = {
  flight: 'plane', bus: 'bus', transfer: 'van', stay: 'bed',
  activity: 'boot', tour: 'compass', food: 'food', note: 'note',
};

export const typeIcon = (t: ItemType, size?: number): string => icon(TYPE_ICON[t], { size });
