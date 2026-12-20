import AboutApp from '@/components/AboutApp';
export const metadata = { title: 'About UniRide', robots: { index: false, follow: false } };
export default function Page(){ return <AboutApp base="/student" />; }
