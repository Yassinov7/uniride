import SessionGate from '@/components/SessionGate';
import AppShell from '@/components/AppShell';
export default function DriverLayout({ children }) {
    return <SessionGate role="driver"><AppShell role="driver">{children}</AppShell></SessionGate>;
}
