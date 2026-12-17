import { VocabCard, VocabDeck } from '../types';

export const APP_IMAGES = {
  mascotStudy: '/src/assets/images/mascot_study_panda_1797345325058.jpg',
  heroDesk: '/src/assets/images/hero_study_desk_1797345326909.jpg',
  mascotCelebration: '/src/assets/images/mascot_celebration_1797345328058.jpg',
  deckFlatlay: '/src/assets/images/deck_stationery_flatlay_1797345326429.jpg',
} as const;

export const IELTS_TOPICS = [
  'Environment',
  'Education',
  'Technology',
  'Health',
  'Society',
  'Work & Career',
  'Economy',
  'Culture & Media',
  'General Academic',
] as const;

export const IELTS_WORD_PACKS = [
  {
    label: 'Writing Task 2 Core',
    band: 'Band 7.5',
    focus: 'Academic Writing',
    topic: 'General Academic',
    title: 'IELTS Writing Task 2 Boosters',
    words: 'mitigate, exacerbate, ubiquitous, pragmatic, catalyst, unprecedented',
  },
  {
    label: 'Environment & Climate',
    band: 'Band 7.5',
    focus: 'Academic Reading',
    topic: 'Environment',
    title: 'Environment & Sustainability',
    words: 'sustainable, biodiversity, depletion, conservation, renewable, emissions',
  },
  {
    label: 'Technology & Society',
    band: 'Band 8.0',
    focus: 'Academic Writing',
    topic: 'Technology',
    title: 'Tech & Modern Society',
    words: 'automation, proliferation, indispensable, obsolete, innovation, surveillance',
  },
  {
    label: 'Education & Career',
    band: 'Band 7.0',
    focus: 'Speaking Part 2-3',
    topic: 'Education',
    title: 'Education & Career Vocabulary',
    words: 'curriculum, proficiency, holistic, aptitude, articulate, interdisciplinary',
  },
];

export const STARTER_DECK_ID = 'starter-ielts-core';

export const STARTER_DECK: VocabDeck = {
  id: STARTER_DECK_ID,
  ownerId: 'local-guest',
  title: 'IELTS Band 7.5+ Academic Core',
  description:
    'High-impact English words grouped by word class, with Vietnamese translations and Band 8 IELTS exam examples.',
  language: 'Band 7.5 · Academic Writing',
  topic: 'General Academic',
  colorTheme: 'rose',
  cardCount: 6,
  masteredCount: 1,
  createdAt: Date.now() - 86400000,
  updatedAt: Date.now() - 3600000,
  isLocal: true,
};

export const STARTER_CARDS: VocabCard[] = [
  {
    id: 'starter-card-1',
    ownerId: 'local-guest',
    deckId: STARTER_DECK_ID,
    word: 'mitigate',
    phonetic: '/ˈmɪt.ɪ.ɡeɪt/',
    partOfSpeech: 'verb',
    vietnameseMeaning: 'giảm nhẹ, làm dịu bớt (tác động tiêu cực)',
    topic: 'Environment',
    definition: 'To make something harmful, severe, or unpleasant less intense or less damaging.',
    exampleSentence:
      'Investing in urban green spaces can significantly mitigate the effects of extreme summer heat.',
    mnemonic:
      'Strong IELTS collocations: "mitigate the impact of", "mitigate risks", "mitigate climate change".',
    synonyms: ['alleviate', 'lessen', 'reduce'],
    quizQuestion:
      'Governments must introduce stricter emission standards to _____ the long-term impact of air pollution.',
    distractors: [
      'To completely cancel or abolish a public policy overnight.',
      'To measure the exact financial cost of a construction project.',
      'To encourage wider public participation in local elections.',
    ],
    mastery: 'mastered',
    reviewCount: 2,
  },
  {
    id: 'starter-card-2',
    ownerId: 'local-guest',
    deckId: STARTER_DECK_ID,
    word: 'exacerbate',
    phonetic: '/ɪɡˈzæs.ə.beɪt/',
    partOfSpeech: 'verb',
    vietnameseMeaning: 'làm trầm trọng thêm, khiến vấn đề tệ hơn',
    topic: 'Society',
    definition: 'To make an existing problem, bad situation, or negative feeling noticeably worse.',
    exampleSentence:
      'Unregulated urban sprawl can exacerbate traffic congestion and lengthen daily commute times.',
    mnemonic:
      'Use as the opposite of "mitigate" in Task 2 essays: "exacerbate inequalities" or "exacerbate the shortage".',
    synonyms: ['aggravate', 'worsen', 'intensify'],
    quizQuestion:
      'Cutting funding for public transport is likely to _____ congestion in major metropolitan areas.',
    distractors: [
      'To resolve a long-standing disagreement through peaceful compromise.',
      'To provide extra financial support for struggling small businesses.',
      'To carefully examine statistical evidence before forming a conclusion.',
    ],
    mastery: 'learning',
    reviewCount: 1,
  },
  {
    id: 'starter-card-3',
    ownerId: 'local-guest',
    deckId: STARTER_DECK_ID,
    word: 'ubiquitous',
    phonetic: '/juːˈbɪk.wɪ.təs/',
    partOfSpeech: 'adjective',
    vietnameseMeaning: 'phổ biến khắp nơi, có mặt ở mọi nơi',
    topic: 'Technology',
    definition: 'Seeming to be present everywhere at the same time; extremely common in modern life.',
    exampleSentence:
      'Smartphones have become ubiquitous in classrooms, prompting schools to rethink digital guidelines.',
    mnemonic:
      'Great Band 8 paraphrase for "everywhere" or "very common" in Technology & Media essays.',
    synonyms: ['omnipresent', 'pervasive', 'widespread'],
    quizQuestion:
      'Contactless payment systems have become _____ across retail stores and public transit networks.',
    distractors: [
      'Available only to a small group of highly trained specialists.',
      'Outdated and no longer compatible with modern equipment.',
      'Strictly regulated by international environmental treaties.',
    ],
    mastery: 'new',
    reviewCount: 0,
  },
  {
    id: 'starter-card-4',
    ownerId: 'local-guest',
    deckId: STARTER_DECK_ID,
    word: 'pragmatic',
    phonetic: '/præɡˈmæt.ɪk/',
    partOfSpeech: 'adjective',
    vietnameseMeaning: 'thực tế, thiết thực (tập trung vào hiệu quả)',
    topic: 'General Academic',
    definition:
      'Dealing with problems sensibly and realistically based on practical results rather than abstract theories.',
    exampleSentence:
      'City planners adopted a pragmatic approach by upgrading existing bus routes before building new rail lines.',
    mnemonic:
      'Top collocations for Speaking & Writing: "a pragmatic solution", "take a pragmatic approach".',
    synonyms: ['practical', 'realistic', 'sensible'],
    quizQuestion:
      'Rather than waiting for ideal conditions, the committee proposed a _____ solution that could be funded immediately.',
    distractors: [
      'Driven purely by emotional impulse without considering consequences.',
      'Too complex and theoretical to apply in everyday life.',
      'Resistant to any form of technological or social progress.',
    ],
    mastery: 'new',
    reviewCount: 0,
  },
  {
    id: 'starter-card-5',
    ownerId: 'local-guest',
    deckId: STARTER_DECK_ID,
    word: 'catalyst',
    phonetic: '/ˈkæt.əl.ɪst/',
    partOfSpeech: 'noun',
    vietnameseMeaning: 'chất xúc tác, động lực thúc đẩy thay đổi',
    topic: 'Education',
    definition: 'An event, person, or factor that causes an important change or development to happen quickly.',
    exampleSentence:
      'Affordable broadband internet acted as a powerful catalyst for remote work and online education.',
    mnemonic:
      'Always pair with "for": "act as a catalyst for change / innovation / economic growth".',
    synonyms: ['impetus', 'spark', 'stimulus'],
    quizQuestion:
      'The new scholarship programme served as a _____ for greater diversity in engineering faculties.',
    distractors: [
      'A strict legal barrier that prevents new companies from entering a market.',
      'A detailed summary of past research findings published in a journal.',
      'A temporary decline in consumer confidence during an economic slowdown.',
    ],
    mastery: 'new',
    reviewCount: 0,
  },
  {
    id: 'starter-card-6',
    ownerId: 'local-guest',
    deckId: STARTER_DECK_ID,
    word: 'unprecedented',
    phonetic: '/ʌnˈpres.ɪ.den.tɪd/',
    partOfSpeech: 'adjective',
    vietnameseMeaning: 'chưa từng có tiền lệ, chưa từng xảy ra trước đây',
    topic: 'Environment',
    definition: 'Never having happened, been done, or been known before in history.',
    exampleSentence:
      'Global cities are experiencing an unprecedented rate of demographic shift toward older populations.',
    mnemonic:
      'Classic Task 1 & Task 2 collocations: "at an unprecedented rate", "unprecedented scale", "unprecedented level".',
    synonyms: ['unparalleled', 'unheard-of', 'extraordinary'],
    quizQuestion:
      'Advances in renewable energy storage have progressed at an _____ pace over the past decade.',
    distractors: [
      'Following a predictable pattern observed every single year.',
      'Carefully postponed until additional funding becomes available.',
      'Restricted to rural communities far from major industrial hubs.',
    ],
    mastery: 'new',
    reviewCount: 0,
  },
];
