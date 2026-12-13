/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  Database,
  Edit3,
  Headphones,
  Languages,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AdminLoginTab } from './components/AdminLoginTab';
import { DataManagementTab } from './components/DataManagementTab';
import { FillBlankTab } from './components/FillBlankTab';
import { FlashcardTab } from './components/FlashcardTab';
import { ListeningTab } from './components/ListeningTab';
import { SituationalQuizTab } from './components/SituationalQuizTab';
import { TranslationTab } from './components/TranslationTab';
import { fetchCurrentAdmin, fetchTopics, fetchVocabulary, logoutAdmin } from './lib/api';
import type { AdminUser, Topic, VocabItem } from './types';

type TabId = 'listen' | 'flashcards' | 'translate' | 'fillblank' | 'quiz' | 'data' | 'admin-login';

const studyTabs = [
  { id: 'flashcards' as const, label: 'Flashcards', icon: Layers, color: 'bg-cyan-300' },
  { id: 'translate' as const, label: 'Dịch', icon: Languages, color: 'bg-pink-300' },
  { id: 'fillblank' as const, label: 'Điền từ', icon: Edit3, color: 'bg-violet-300' },
  { id: 'quiz' as const, label: 'Quiz', icon: CheckSquare, color: 'bg-yellow-300' },
  // Listening belongs to the topic, like the other study tabs: same topic id, last position.
  { id: 'listen' as const, label: 'Nghe', icon: Headphones, color: 'bg-orange-300' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('flashcards');
  const [topics, setTopics] = useState<Topic[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);
  const [loadedTopicId, setLoadedTopicId] = useState<number | null>(null);
  const [vocabData, setVocabData] = useState<VocabItem[]>([]);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isVocabularyLoading, setIsVocabularyLoading] = useState(false);
  const [topicsError, setTopicsError] = useState('');
  const [vocabularyError, setVocabularyError] = useState('');
  const [vocabularyRefresh, setVocabularyRefresh] = useState(0);

  const loadTopics = useCallback(async () => {
    setTopicsError('');
    try {
      const nextTopics = await fetchTopics();
      setTopics(nextTopics);
      return nextTopics;
    } catch {
      setTopicsError('Không thể tải danh sách chủ đề từ database.');
      return null;
    }
  }, []);

  useEffect(() => {
    let isCurrent = true;
    Promise.allSettled([fetchTopics(), fetchCurrentAdmin()])
      .then((results) => {
        if (!isCurrent) return;
        const topicsResult = results[0];
        const sessionResult = results[1];

        if (topicsResult.status === 'fulfilled') {
          setTopics(topicsResult.value);
        } else {
          setTopicsError('Không thể tải danh sách chủ đề từ database.');
        }
        if (sessionResult.status === 'fulfilled') setAdmin(sessionResult.value);
      })
      .finally(() => {
        if (isCurrent) setIsInitialLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (selectedTopicId === null) {
      setVocabData([]);
      setLoadedTopicId(null);
      setVocabularyError('');
      setIsVocabularyLoading(false);
      return;
    }

    const controller = new AbortController();
    setVocabData([]);
    setLoadedTopicId(null);
    setVocabularyError('');
    setIsVocabularyLoading(true);

    fetchVocabulary(selectedTopicId, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setVocabData(items);
        setLoadedTopicId(selectedTopicId);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setVocabularyError('Không thể tải từ vựng của chủ đề này từ database.');
        console.error(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsVocabularyLoading(false);
      });

    return () => controller.abort();
  }, [selectedTopicId, vocabularyRefresh]);

  const selectedTopic = topics.find((topic) => topic.id === selectedTopicId) || null;
  const isAdminView = activeTab === 'admin-login' || activeTab === 'data';

  const tabs = useMemo(
    () => [
      ...(selectedTopic ? studyTabs : []),
      ...(admin
        ? [{ id: 'data' as const, label: 'Nhập Excel', icon: Database, color: 'bg-lime-300' }]
        : []),
    ],
    [admin, selectedTopic],
  );

  const handleSelectTopic = (topicId: number) => {
    setVocabData([]);
    setLoadedTopicId(null);
    setSelectedTopicId(topicId);
    setActiveTab('flashcards');
  };

  const handleChangeTopic = () => {
    setSelectedTopicId(null);
    setVocabData([]);
    setLoadedTopicId(null);
    setActiveTab('flashcards');
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setAdmin(null);
    setActiveTab('flashcards');
  };

  // Bấm logo VSTEP Master để rời khu admin, về màn học của user.
  const handleGoToStudy = () => {
    setActiveTab('flashcards');
  };

  const handleImported = async () => {
    await loadTopics();
    if (selectedTopicId !== null) setVocabularyRefresh((version) => version + 1);
  };

  const handleRetryVocabulary = () => {
    setVocabularyRefresh((version) => version + 1);
  };

  const renderTopicPicker = () => (
    <section className="bg-white rounded-3xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-6 sm:p-10">
      <div className="max-w-2xl mx-auto text-center mb-8">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-yellow-300 border-[3px] border-slate-900 flex items-center justify-center shadow-[4px_4px_0_0_#0f172a]">
          <BookOpen className="w-8 h-8 stroke-[3]" />
        </div>
        <p className="font-black uppercase tracking-widest text-violet-700 text-sm">Bước đầu tiên</p>
        <h2 className="font-black text-3xl sm:text-4xl text-slate-900 uppercase mt-1">
          Chọn một chủ đề
        </h2>
        <p className="mt-3 font-bold text-slate-600 text-lg">
          Flashcards, dịch, điền từ và quiz sẽ chỉ dùng từ vựng thuộc chủ đề bạn chọn.
        </p>
      </div>

      {topics.length > 0 ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {topics.map((topic, index) => (
            <button
              key={topic.id}
              type="button"
              onClick={() => handleSelectTopic(topic.id)}
              className={`group text-left rounded-2xl border-[3px] border-slate-900 p-5 font-black transition-all shadow-[4px_4px_0_0_#0f172a] hover:translate-y-0.5 hover:shadow-[2px_2px_0_0_#0f172a] ${
                index % 3 === 0
                  ? 'bg-cyan-200'
                  : index % 3 === 1
                    ? 'bg-pink-200'
                    : 'bg-lime-200'
              }`}
            >
              <span className="block text-xl text-slate-900 break-words">{topic.name}</span>
              <span className="block mt-2 text-sm text-slate-700">
                {topic.vocabularyCount.toLocaleString('vi-VN')} từ/cụm từ
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border-[3px] border-slate-900 bg-yellow-100 p-6 text-center font-bold">
          Chưa có chủ đề nào. Admin có thể import file Excel để tạo chủ đề đầu tiên.
        </div>
      )}
    </section>
  );

  return (
    <div className="min-h-screen bg-cyan-50 font-sans p-4 sm:p-8 selection:bg-pink-400 selection:text-white">
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.03]"
        style={{
          backgroundImage: 'radial-gradient(#0f172a 2px, transparent 2px)',
          backgroundSize: '32px 32px',
        }}
      />

      <div className="max-w-5xl mx-auto relative z-10">
        <header className="text-center mb-10 pt-8">
          <div className="flex justify-end mb-5">
            <button
              type="button"
              onClick={() => setActiveTab(admin ? 'data' : 'admin-login')}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white border-[3px] border-slate-900 font-black shadow-[3px_3px_0_0_#0f172a] hover:translate-y-0.5 hover:shadow-[2px_2px_0_0_#0f172a] transition-all"
            >
              <ShieldCheck className="w-5 h-5" />
              {admin ? `Admin · ${admin.email}` : 'Admin'}
            </button>
          </div>

          <div className="inline-block relative">
            <motion.div
              animate={{ rotate: [0, 5, -5, 0] }}
              transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
              className="absolute -top-6 -right-8 text-pink-500"
            >
              <Sparkles className="w-10 h-10 fill-current" />
            </motion.div>
            <h1
              className="text-5xl md:text-7xl font-black uppercase tracking-tighter text-white"
              style={{ WebkitTextStroke: '3px #0f172a', textShadow: '6px 6px 0 #0f172a' }}
            >
              <button
                type="button"
                onClick={handleGoToStudy}
                title="Về trang học"
                aria-label="Về trang học"
                className="uppercase tracking-tighter hover:brightness-110 active:translate-y-0.5 transition-all cursor-pointer"
              >
                VSTEP <span className="text-yellow-300">Master</span>
              </button>
            </h1>
          </div>
          {isAdminView && (
            <p className="mt-3 text-sm font-bold text-slate-700">
              ← Bấm vào tên <span className="uppercase">VSTEP Master</span> để về trang học
            </p>
          )}
          <p className="mt-6 text-xl font-bold text-slate-800 bg-white inline-block px-6 py-2 rounded-full border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a]">
            Vừa học vừa chơi, sợ gì đánh rơi từ vựng! 🚀
          </p>
        </header>

        {selectedTopic && !isAdminView && (
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border-[3px] border-slate-900 bg-yellow-200 px-5 py-4 shadow-[4px_4px_0_0_#0f172a]">
            <div>
              <span className="font-bold text-sm uppercase text-slate-600">Chủ đề đang học</span>
              <p className="font-black text-2xl text-slate-900">{selectedTopic.name}</p>
            </div>
            <button
              type="button"
              onClick={handleChangeTopic}
              className="rounded-xl border-[3px] border-slate-900 bg-white px-4 py-2 font-black shadow-[3px_3px_0_0_#0f172a] hover:translate-y-0.5 hover:shadow-[2px_2px_0_0_#0f172a] transition-all"
            >
              Đổi chủ đề
            </button>
          </div>
        )}

        {tabs.length > 0 && (
          <nav className="mb-12 overflow-x-auto no-scrollbar pb-4 -mx-4 px-4 sm:mx-0 sm:px-0">
            <div className="flex gap-4 min-w-max justify-center">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-3 px-6 py-4 rounded-2xl font-black text-lg border-[3px] border-slate-900 transition-all uppercase tracking-wide ${
                      isActive
                        ? `${tab.color} text-slate-900 shadow-none translate-y-[4px]`
                        : 'bg-white text-slate-900 shadow-[4px_4px_0_0_#0f172a] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#0f172a]'
                    }`}
                  >
                    <Icon className="w-6 h-6 stroke-[3]" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        <main className="min-h-[500px]">
          {activeTab === 'listen' ? (
            <ListeningTab topicId={selectedTopicId} />
          ) : activeTab === 'admin-login' && !admin ? (
            <AdminLoginTab
              onLogin={(user) => {
                setAdmin(user);
                setActiveTab('data');
              }}
            />
          ) : activeTab === 'data' && admin ? (
            <DataManagementTab
              adminEmail={admin.email}
              onImported={handleImported}
              onLogout={handleLogout}
            />
          ) : isInitialLoading ? (
            <div className="bg-white rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-10 text-center font-black text-xl">
              Đang tải danh sách chủ đề...
            </div>
          ) : topicsError ? (
            <div className="bg-pink-200 rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-10 text-center">
              <p className="font-black text-xl mb-5">{topicsError}</p>
              <button
                type="button"
                onClick={loadTopics}
                className="inline-flex items-center gap-2 bg-white px-5 py-3 rounded-xl border-[3px] border-slate-900 font-black shadow-[3px_3px_0_0_#0f172a]"
              >
                <RefreshCw className="w-5 h-5" /> Thử lại
              </button>
            </div>
          ) : !selectedTopic ? (
            renderTopicPicker()
          ) : vocabularyError ? (
            <div className="bg-pink-200 rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-10 text-center">
              <p className="font-black text-xl mb-5">{vocabularyError}</p>
              <button
                type="button"
                onClick={handleRetryVocabulary}
                className="inline-flex items-center gap-2 bg-white px-5 py-3 rounded-xl border-[3px] border-slate-900 font-black shadow-[3px_3px_0_0_#0f172a]"
              >
                <RefreshCw className="w-5 h-5" /> Thử lại
              </button>
            </div>
          ) : isVocabularyLoading || loadedTopicId !== selectedTopicId ? (
            <div className="bg-white rounded-2xl border-[3px] border-slate-900 shadow-[8px_8px_0_0_#0f172a] p-10 text-center font-black text-xl">
              Đang tải từ vựng chủ đề {selectedTopic.name}...
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${activeTab}:${selectedTopicId}`}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.2 }}
              >
                {activeTab === 'flashcards' && <FlashcardTab vocabData={vocabData} />}
                {activeTab === 'translate' && <TranslationTab vocabData={vocabData} />}
                {activeTab === 'fillblank' && <FillBlankTab vocabData={vocabData} />}
                {activeTab === 'quiz' && <SituationalQuizTab vocabData={vocabData} />}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
}
