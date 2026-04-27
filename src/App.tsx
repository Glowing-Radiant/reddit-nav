/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Keyboard, 
  Accessibility, 
  MessageSquare, 
  ArrowRight, 
  Download, 
  Info,
  CircleCheck,
  Layout,
  Terminal,
  Heading2,
  Heading3,
  Heading4
} from 'lucide-react';

interface MockComment {
  id: string;
  author: string;
  content: string;
  depth: number;
  replies?: MockComment[];
}

interface CommentCardProps {
  comment: any;
  isEnhanced: boolean;
  key?: string | number;
}

const MOCK_THREAD: MockComment[] = [
  {
    id: '1',
    author: 'PizzaLover42',
    content: "I think pineapple on pizza is actually a culinary masterpiece because of the contrast between sweet and salty.",
    depth: 0,
    replies: [
      {
        id: '1-1',
        author: 'ChefGordon',
        content: "You're a donut! The acidity ruins the cheese base.",
        depth: 1,
        replies: [
          {
            id: '1-1-1',
            author: 'PizzaLover42',
            content: "Respectfully disagree, Gordon. It's all about balance.",
            depth: 2
          }
        ]
      },
      {
        id: '1-2',
        author: 'FruitFanatic',
        content: "Wait until you try peaches on pizza...",
        depth: 1
      }
    ]
  },
  {
    id: '2',
    author: 'DoughDestroyer',
    content: "The real issue is the crust thickness, not the toppings.",
    depth: 0
  }
];

const CommentCard = ({ comment, isEnhanced }: CommentCardProps) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const parentAuthor = comment.parentAuthor;
  const depth = comment.depth;

  return (
    <motion.div 
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`border-l-2 mb-4 p-4 rounded-r-lg transition-all ${
        isEnhanced 
          ? 'bg-neutral-900 border-orange-500 shadow-[2px_2px_0px_rgba(0,0,0,1)]' 
          : 'bg-white border-neutral-200'
      } ${isCollapsed && isEnhanced ? 'opacity-60' : ''}`}
      style={{ marginLeft: `${depth * 24}px` }}
    >
      <AnimatePresence mode="wait">
        {isEnhanced && (
          <motion.div
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            className="flex items-center gap-2 mb-2 font-mono text-xs uppercase tracking-wider text-green-400 bg-black/40 px-2 py-1 rounded"
          >
            <button 
              onClick={() => setIsCollapsed(!isCollapsed)}
              aria-expanded={!isCollapsed}
              className="bg-neutral-800 hover:bg-neutral-700 text-orange-500 px-1.5 py-0.5 rounded border border-neutral-700 flex items-center justify-center font-bold mr-1 min-w-[24px]"
            >
              {isCollapsed ? '+' : '-'}
            </button>
            {depth === 0 ? <Heading2 size={12} /> : depth === 1 ? <Heading3 size={12} /> : <Heading4 size={12} />}
            <span>Level {depth}: {comment.author} {parentAuthor ? `replied to ${parentAuthor}` : 'started a thread'}</span>
            {isCollapsed && (
              <span className="text-[10px] text-neutral-500 ml-2 italic">
                (Content hidden)
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div animate={{ height: isCollapsed && isEnhanced ? 0 : 'auto', opacity: isCollapsed && isEnhanced ? 0 : 1 }} className="overflow-hidden">
        <div className="flex items-center gap-2 mb-1">
          <span className={`font-bold text-sm ${isEnhanced ? 'text-orange-400' : 'text-neutral-900'}`}>
            u/{comment.author}
          </span>
          <span className="text-xs text-neutral-500">2h ago</span>
        </div>
        
        <p className={`text-sm ${isEnhanced ? 'text-neutral-300 leading-relaxed' : 'text-neutral-700'}`}>
          {comment.content}
        </p>
      </motion.div>
    </motion.div>
  );
};

export default function App() {
  const [isEnhanced, setIsEnhanced] = useState(false);

  const flatComments = (comments: MockComment[], parentAuthor: string | null = null): any[] => {
    return comments.flatMap(c => {
      const current = { ...c, parentAuthor };
      return [current, ...flatComments(c.replies || [], c.author)];
    });
  };

  return (
    <div className="min-h-screen bg-[#fafafa] text-neutral-900 font-sans selection:bg-orange-200">
      {/* Header */}
      <header className="border-b border-neutral-200 bg-white/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-orange-500 p-2 rounded-lg shadow-lg shadow-orange-200">
              <Accessibility className="text-white" size={20} />
            </div>
            <h1 className="font-bold tracking-tight text-lg">Reddit Accessibility <span className="text-orange-500">Enhancer</span></h1>
          </div>
          <nav className="flex items-center gap-6 text-sm font-medium text-neutral-500">
            <a href="#how-it-works" className="hover:text-orange-500 transition-colors">How it works</a>
            <a href="#simulator" className="hover:text-orange-500 transition-colors">Simulator</a>
            <button className="bg-neutral-900 text-white px-4 py-2 rounded-full flex items-center gap-2 hover:bg-neutral-800 transition-all text-xs font-semibold">
              <Download size={14} /> Install
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-12">
        {/* Hero Section */}
        <section className="mb-20 text-center max-w-2xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="inline-block px-3 py-1 bg-orange-100 text-orange-700 text-xs font-bold rounded-full mb-4 uppercase tracking-widest">
              Built for Accessibility
            </span>
            <h2 className="text-4xl font-extrabold mb-6 leading-tight tracking-tighter sm:text-5xl text-neutral-900">
              Browsing Reddit shouldn't be <span className="italic">guesswork.</span>
            </h2>
            <p className="text-lg text-neutral-600 mb-10 leading-relaxed">
              Standard Reddit threads are difficult for screen reader users to navigate. 
              Our extension transforms nested comments into a <strong>logical heading structure</strong>, 
              providing clear landmarks and attribution for every reply.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button 
                onClick={() => document.getElementById('simulator')?.scrollIntoView({ behavior: 'smooth' })}
                className="bg-orange-500 text-white px-8 py-3 rounded-xl font-bold shadow-xl shadow-orange-200 hover:-translate-y-1 transition-all flex items-center gap-2"
              >
                Try the Simulator <ArrowRight size={18} />
              </button>
              <button className="bg-white border border-neutral-200 px-8 py-3 rounded-xl font-bold hover:bg-neutral-50 transition-all">
                View Code
              </button>
            </div>
          </motion.div>
        </section>

        {/* Features Grid */}
        <section id="how-it-works" className="grid md:grid-cols-3 gap-8 mb-24">
          <div className="bg-white p-8 rounded-2xl border border-neutral-200 hover:shadow-xl transition-all group">
            <div className="bg-blue-50 w-12 h-12 rounded-xl flex items-center justify-center mb-6 text-blue-600 group-hover:scale-110 transition-transform">
              <Heading2 size={24} />
            </div>
            <h3 className="font-bold text-lg mb-3 font-sans">Semantic Heading Hierarchy</h3>
            <p className="text-sm text-neutral-500 leading-relaxed">
              Converts nested depths into H2, H3, H4 tags, allowing screen reader users to jump between levels using standard shortcuts.
            </p>
          </div>
          <div className="bg-white p-8 rounded-2xl border border-neutral-200 hover:shadow-xl transition-all group">
            <div className="bg-green-50 w-12 h-12 rounded-xl flex items-center justify-center mb-6 text-green-600 group-hover:scale-110 transition-transform">
              <MessageSquare size={24} />
            </div>
            <h3 className="font-bold text-lg mb-3 text-neutral-900">Contextual Attribution</h3>
            <p className="text-sm text-neutral-500 leading-relaxed">
              Adds explicit labels like "User A replying to User B" so you never lose track of the conversation flow.
            </p>
          </div>
          <div className="bg-white p-8 rounded-2xl border border-neutral-200 hover:shadow-xl transition-all group">
            <div className="bg-purple-50 w-12 h-12 rounded-xl flex items-center justify-center mb-6 text-purple-600 group-hover:scale-110 transition-transform">
              <Keyboard size={24} />
            </div>
            <h3 className="font-bold text-lg mb-3">Assistive Navigation</h3>
            <p className="text-sm text-neutral-500 leading-relaxed">
              Designed specifically to reduce cognitive load and parsing time for users relying on keyboard and voice navigation.
            </p>
          </div>
        </section>

        {/* Simulator Section */}
        <section id="simulator" className="mb-24">
          <div className="bg-white rounded-3xl border border-neutral-200 shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between">
              <div>
                <h3 className="font-bold flex items-center gap-2">
                  <Terminal size={18} className="text-neutral-400" />
                  Live Transformation Simulator
                </h3>
                <p className="text-xs text-neutral-500">Toggle the switch to see how the extension modifies Reddit's DOM.</p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-xs font-bold ${!isEnhanced ? 'text-orange-500' : 'text-neutral-400'}`}>Standard</span>
                <button 
                  onClick={() => setIsEnhanced(!isEnhanced)}
                  className={`w-14 h-8 rounded-full p-1 transition-colors relative ${isEnhanced ? 'bg-orange-500' : 'bg-neutral-300'}`}
                >
                  <motion.div 
                    animate={{ x: isEnhanced ? 24 : 0 }}
                    className="w-6 h-6 bg-white rounded-full shadow-sm"
                  />
                </button>
                <span className={`text-xs font-bold ${isEnhanced ? 'text-orange-500' : 'text-neutral-400'}`}>Enhanced</span>
              </div>
            </div>
            <div className="p-8 bg-[#fdfdfd] min-h-[400px]">
              <div className="max-w-3xl mx-auto">
                <div className="mb-8 pb-4 border-b border-neutral-100">
                  <h4 className="text-2xl font-bold mb-2 text-neutral-900">Wait, pineapple on pizza?</h4>
                  <div className="flex items-center gap-3 text-xs text-neutral-500">
                    <span>Posted in r/food</span>
                    <span>•</span>
                    <span>4.2k upvotes</span>
                  </div>
                </div>
                
                {flatComments(MOCK_THREAD).map((comment) => (
                  <CommentCard key={comment.id} comment={comment} isEnhanced={isEnhanced} />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Source Code View */}
        <section className="mb-24">
          <h3 className="text-2xl font-bold mb-6 flex items-center gap-2">
            <Terminal className="text-orange-500" />
            Extension Source Code
          </h3>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-6">
              <div className="bg-neutral-900 rounded-2xl p-6 overflow-hidden border border-neutral-800">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-mono text-neutral-500">content.js</span>
                  <div className="flex gap-1">
                    <div className="w-2 h-2 rounded-full bg-red-500/50" />
                    <div className="w-2 h-2 rounded-full bg-yellow-500/50" />
                    <div className="w-2 h-2 rounded-full bg-green-500/50" />
                  </div>
                </div>
                <pre className="text-[10px] sm:text-xs text-neutral-400 font-mono overflow-x-auto max-h-[300px]">
{`/**
 * Reddit Accessibility Enhancer
 * Semantic Heading Injection + Collapse Logic
 */
function processComment(commentEl) {
  const author = getAuthor(commentEl);
  const depth = getDepth(commentEl);
  
  const h = document.createElement('h' + (depth + 2));
  h.className = 'reddit-acc-heading';

  const toggle = document.createElement('button');
  toggle.textContent = '[-]';
  toggle.onclick = () => {
    const collapsed = commentEl.classList.toggle('reddit-acc-collapsed');
    toggle.textContent = collapsed ? '[+]' : '[-]';
    announce(collapsed ? 'Collapsed' : 'Expanded');
  };

  h.append(toggle);
  h.append(\`\${author}\`);
  commentEl.prepend(h);
}`}
                </pre>
              </div>
              <div className="bg-neutral-900 rounded-2xl p-6 overflow-hidden border border-neutral-800">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-mono text-neutral-500">manifest.json</span>
                </div>
                <pre className="text-[10px] sm:text-xs text-neutral-400 font-mono">
{`{
  "manifest_version": 3,
  "name": "Reddit Acc Enhancer",
  "permissions": ["activeTab"],
  "content_scripts": [{
    "matches": ["*://*.reddit.com/*"],
    "js": ["content.js"],
    "css": ["styles.css"]
  }]
}`}
                </pre>
              </div>
            </div>
            
            <div className="bg-neutral-900 rounded-2xl p-6 overflow-hidden border border-neutral-800">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-mono text-neutral-500">styles.css</span>
              </div>
              <pre className="text-[10px] sm:text-xs text-neutral-400 font-mono overflow-x-auto">
{`.reddit-acc-heading {
  display: flex;
  align-items: center;
  background: #1a1a1a;
  color: #00ff00;
  border-left: 4px solid #ff4500;
}

.reddit-acc-collapsed > *:not(.reddit-acc-heading) {
  display: none !important;
}

.reddit-acc-collapsed::after {
  content: " (Thread hidden)";
  color: #ffb000;
  font-size: 0.7rem;
}

.reddit-acc-toggle {
  background: #333;
  color: #ff4500;
  cursor: pointer;
  margin-right: 8px;
}`}
              </pre>
            </div>
          </div>
        </section>

        {/* Setup Instructions */}
        <section className="bg-neutral-900 rounded-3xl p-10 text-white relative overflow-hidden">
          <div className="relative z-10">
            <h3 className="text-3xl font-bold mb-8 flex items-center gap-3">
              <CircleCheck className="text-green-400" />
              Easy Installation
            </h3>
            <div className="grid md:grid-cols-2 gap-12">
              <div className="space-y-6">
                <div className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center font-bold text-orange-400">1</div>
                  <div>
                    <h4 className="font-bold mb-1">Download Extension Files</h4>
                    <p className="text-sm text-neutral-400">Save the <code>manifest.json</code>, <code>content.js</code>, and <code>styles.css</code> files to a folder on your computer.</p>
                  </div>
                </div>
                <div className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center font-bold text-orange-400">2</div>
                  <div>
                    <h4 className="font-bold mb-1">Open Extensions Page</h4>
                    <p className="text-sm text-neutral-400">Go to <code>chrome://extensions</code> in your browser and enable "Developer mode".</p>
                  </div>
                </div>
                <div className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center font-bold text-orange-400">3</div>
                  <div>
                    <h4 className="font-bold mb-1">Load Unpacked</h4>
                    <p className="text-sm text-neutral-400">Click "Load unpacked" and select the folder containing your extension files.</p>
                  </div>
                </div>
              </div>
              <div className="bg-neutral-800 rounded-2xl p-6 border border-neutral-700">
                <div className="flex items-center gap-2 mb-4 text-xs font-mono text-neutral-500">
                  <Info size={14} /> Technical Preview
                </div>
                <p className="text-sm text-neutral-300 leading-relaxed mb-6">
                  This extension is designed to work with both standard Reddit and "New Reddit". It uses <code>MutationObserver</code> to ensure that content is processed even as you scroll and new comments load asynchronously.
                </p>
                <div className="flex gap-2">
                  <div className="px-3 py-1 bg-neutral-700 rounded text-[10px] uppercase font-bold tracking-widest text-neutral-400">v1.0 Stable</div>
                  <div className="px-3 py-1 bg-green-900/30 rounded text-[10px] uppercase font-bold tracking-widest text-green-400">WCAG Compliant</div>
                </div>
              </div>
            </div>
          </div>
          {/* Decorative elements */}
          <div className="absolute -right-20 -bottom-20 w-80 h-80 bg-orange-500/10 rounded-full blur-[100px]" />
          <div className="absolute top-10 right-10 opacity-10">
            <Layout size={200} />
          </div>
        </section>
      </main>

      <footer className="border-top border-neutral-200 py-12 mt-12 bg-white">
        <div className="max-w-5xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3 grayscale opacity-60">
            <Accessibility size={20} />
            <h1 className="font-bold tracking-tight text-sm">Reddit Accessibility <span className="text-orange-500">Enhancer</span></h1>
          </div>
          <p className="text-xs text-neutral-400">© 2024 Reddit Accessibility Project. Built to empower inclusivity.</p>
          <div className="flex gap-6 text-xs font-bold text-neutral-400 uppercase tracking-widest">
            <a href="#" className="hover:text-neutral-900">Privacy</a>
            <a href="#" className="hover:text-neutral-900">Source</a>
            <a href="#" className="hover:text-neutral-900">Help</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
