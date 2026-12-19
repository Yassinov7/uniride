import SessionGate from '@/components/SessionGate';
import AppShell from '@/components/AppShell';
export default function StudentLayout({ children }) {
    return <SessionGate role="student"><AppShell role="student">{children}</AppShell></SessionGate>;
}
