import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import ProfileSettings from '../views/settings/ProfileSettings';
import SecuritySettings from '../views/settings/SecuritySettings';
import ImportSettings from '../views/settings/ImportSettings';
import ExportSettings from '../views/settings/ExportSettings';
import AboutSettings from '../views/settings/AboutSettings';
import BudgetSettings from '../views/settings/BudgetSettings';
import SourcePrioritySettings from '../views/settings/SourcePrioritySettings';

type Section = 'profile' | 'security' | 'ai' | 'import' | 'cloud' | 'social' | 'budget' | 'priority' | 'export' | 'about' | 'macos';

const BASE_SECTIONS: { id: Section; label: string; icon: string }[] = [
  { id: 'profile', label: 'Profile', icon: '👤' },
  { id: 'security', label: 'Security', icon: '🔐' },
  { id: 'ai', label: 'AI', icon: '✨' },
  { id: 'import', label: 'Import', icon: '📥' },
  { id: 'cloud', label: 'Cloud', icon: '☁️' },
  { id: 'social', label: 'Social', icon: '🔗' },
  { id: 'budget', label: 'Budget', icon: '💰' },
  { id: 'priority', label: 'Priority', icon: '🔄' },
  { id: 'export', label: 'Export', icon: '📤' },
  { id: 'about', label: 'About', icon: 'ℹ️' },
];

const MACOS_SECTION: { id: Section; label: string; icon: string } = {
  id: 'macos',
  label: 'macOS',
  icon: '',
};

export default function Settings() {
  const [activeSection, setActiveSection] = useState<Section>('profile');
  const [params] = useSearchParams();
  const linked = params.get('section');
  useEffect(() => {
    if (linked === 'security') setActiveSection('security');
  }, [linked]);
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    setIsMac(navigator.userAgent.includes('Mac'));
  }, []);

  const sections = isMac ? [...BASE_SECTIONS, MACOS_SECTION] : BASE_SECTIONS;

  const renderContent = () => {
    switch (activeSection) {
      case 'profile': return <ProfileSettings />;
      case 'security': return <SecuritySettings />;
      case 'ai': return <ExternalPreview title="AI processing" />;
      case 'import': return <ImportSettings />;
      case 'cloud': return <ExternalPreview title="Cloud storage" />;
      case 'social': return <ExternalPreview title="Social accounts" />;
      case 'budget': return <BudgetSettings />;
      case 'priority': return <SourcePrioritySettings />;
      case 'export': return <ExportSettings />;
      case 'about': return <AboutSettings />;
      case 'macos': return <ExternalPreview title="System-wide indexing and capture" />;
    }
  };

  return (
    <div className="flex h-full">
      {/* Sidebar */}
      <nav className="w-44 shrink-0 border-r border-slate-700/50 flex flex-col gap-0.5 p-2 overflow-y-auto">
        <p className="text-xs text-slate-500 uppercase tracking-wide px-3 py-2 font-medium">Settings</p>
        {sections.map((s) => (
          <button
            key={s.id}
            onClick={() => setActiveSection(s.id)}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors text-left w-full ${
              activeSection === s.id
                ? 'bg-indigo-600/30 text-white font-medium'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/30'
            }`}
          >
            {s.icon && <span>{s.icon}</span>}
            {s.label}
          </button>
        ))}
      </nav>

      {/* Content area */}
      <main className="flex-1 overflow-y-auto p-6 max-w-xl">
        {renderContent()}
      </main>
    </div>
  );
}

function ExternalPreview({ title }: { title: string }) {
  return <section className="space-y-3"><h2 className="text-lg font-semibold text-white">{title}</h2>
    <p className="text-slate-400 text-sm">Coming after security and consent validation. This preview will not connect accounts or send archive contents to AI providers.</p>
    <p className="text-slate-500 text-xs">You can already create entries and use local, manually selected files.</p></section>;
}
