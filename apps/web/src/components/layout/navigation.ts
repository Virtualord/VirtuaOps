import {
  BookOpen,
  ChartNoAxesCombined,
  Inbox,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permission: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Overview', icon: LayoutDashboard, permission: 'analytics:read' },
  { href: '/tickets', label: 'Tickets', icon: Inbox, permission: 'tickets:read' },
  { href: '/customers', label: 'Customers', icon: Users, permission: 'customers:read' },
  { href: '/orders', label: 'Orders', icon: Package, permission: 'orders:read' },
  { href: '/ai-runs', label: 'AI runs', icon: Sparkles, permission: 'ai:read' },
  { href: '/approvals', label: 'Approvals', icon: ShieldCheck, permission: 'approvals:read' },
  { href: '/knowledge', label: 'Knowledge', icon: BookOpen, permission: 'knowledge:read' },
  {
    href: '/analytics',
    label: 'Analytics',
    icon: ChartNoAxesCombined,
    permission: 'analytics:read',
  },
  { href: '/team', label: 'Team', icon: UsersRound, permission: 'team:read' },
  { href: '/audit', label: 'Audit log', icon: ScrollText, permission: 'audit:read' },
  { href: '/settings', label: 'Settings', icon: Settings, permission: 'organization:read' },
];

export function navItemForPath(pathname: string): NavItem | undefined {
  return [...NAV_ITEMS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)));
}
