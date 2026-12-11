// Hardcoded starter practice content — never written to Firestore.

export const STARTER_SHADOWING_SETS = [
  {
    id: 'starter-shadow-morning',
    title: 'Morning Routine & Energy',
    category: 'Daily Life',
    isStarter: true,
    type: 'shadowing',
    sentences: [
      'I usually wake up around six thirty and open the window for fresh air.',
      'Before checking my phone, I drink a tall glass of warm water.',
      'A short walk outside helps me clear my mind before work begins.',
      'I like to write down three simple goals for the day ahead.',
      'When my morning feels calm, the rest of the day runs much smoother.',
      'Even ten quiet minutes can make a big difference in my focus.',
    ],
  },
  {
    id: 'starter-shadow-work',
    title: 'Clear Updates at Work',
    category: 'Workplace',
    isStarter: true,
    type: 'shadowing',
    sentences: [
      'Thanks for joining today. Let me share a quick update on my progress.',
      'I finished the first draft yesterday and sent it over for review.',
      'There is one small blocker we need to sort out before Friday.',
      'Could you walk me through your feedback when you have five minutes?',
      'That makes a lot of sense. I will update the document this afternoon.',
      'Let us touch base tomorrow morning to confirm the final timeline.',
    ],
  },
  {
    id: 'starter-shadow-smalltalk',
    title: 'Natural Small Talk',
    category: 'Conversation',
    isStarter: true,
    type: 'shadowing',
    sentences: [
      'How has your week been going so far?',
      'I have been pretty busy, but I managed to catch up on some reading.',
      'Did you do anything relaxing over the weekend?',
      'The weather finally cooled down after such a humid week.',
      'By the way, I heard you tried that new cafe near the station.',
      'It was great catching up with you. Let us talk again soon.',
    ],
  },
  {
    id: 'starter-shadow-ordering',
    title: 'Ordering & Polite Requests',
    category: 'Everyday',
    isStarter: true,
    type: 'shadowing',
    sentences: [
      'Hi, could I get a medium iced coffee with less sugar, please?',
      'Would it be possible to swap the side salad for roasted vegetables?',
      'Excuse me, I think there might be a small mistake on the bill.',
      'Could you please repeat that a little slower? I missed the last part.',
      'I really appreciate your help. Thank you so much for checking.',
      'No rush at all, take your time and let me know when it is ready.',
    ],
  },
  {
    id: 'starter-shadow-interview',
    title: 'Introducing Yourself Confidently',
    category: 'Career',
    isStarter: true,
    type: 'shadowing',
    sentences: [
      'I enjoy solving practical problems and turning complex ideas into clear steps.',
      'Over the past two years, I focused on building reliable habits and teamwork.',
      'One challenge I faced taught me how important clear communication really is.',
      'When I do not know an answer immediately, I break the problem down calmly.',
      'I am excited about this role because it matches my strengths and curiosity.',
      'I look forward to learning from the team and contributing right away.',
    ],
  },
];

export const STARTER_TELEPROMPTER_PARAGRAPHS = [
  {
    id: 'starter-read-habits',
    title: 'Small Daily Habits',
    category: 'Fluency',
    isStarter: true,
    type: 'teleprompter',
    text: "Building a strong speaking habit doesn't require an hour every single day. It's much better to practice for ten focused minutes with real attention. When you read aloud, your mouth and ears learn the natural rhythm of English together. Don't rush through long sentences or worry if you stumble on one tricky word. Just breathe, keep your pace steady, and move forward with confidence. Over three or four weeks, those well-known phrases start feeling effortless in real conversations.",
  },
  {
    id: 'starter-read-remote',
    title: 'Speaking Clearly on Calls',
    category: 'Workplace',
    isStarter: true,
    type: 'teleprompter',
    text: "During online meetings, speaking a little slower actually makes you sound more confident. Many people hurry because they're afraid of wasting everyone's time, yet rushing makes important points harder to follow. Try pausing for one full second after each key idea. You'll notice that listeners stay engaged and ask clearer questions. If you can't remember a fancy term, use two simple words instead. Clear ideas always beat complicated vocabulary in everyday teamwork.",
  },
  {
    id: 'starter-read-city',
    title: 'An Evening Walk in the City',
    category: 'Story',
    isStarter: true,
    type: 'teleprompter',
    text: "Around 6 in the evening, the street near the park slowly changes its mood. Office workers head home while shopkeepers switch on warm yellow lights above their counters. Near the corner bakery, the smell of fresh bread mixes with roasted coffee from across the road. I'm always surprised by how peaceful a busy neighborhood can feel when you simply slow down and observe. Two friends laugh over tea, a cyclist rings a small bell, and the evening breeze cools the warm pavement.",
  },
  {
    id: 'starter-read-learning',
    title: 'Overcoming Speaking Fear',
    category: 'Mindset',
    isStarter: true,
    type: 'teleprompter',
    text: "Most learners understand far more English than they comfortably speak aloud. That gap isn't a sign of weakness; it's simply because listening happens silently while speaking demands real-time recall. When you hesitate, your brain searches for the perfect grammar rule instead of the clearest message. Let go of perfection for the next 20 days. Speak in short, direct sentences, listen to your own tone, and treat every missed word as useful practice rather than a mistake.",
  },
];

export const STARTER_SPEAK_PROMPTS = [
  {
    id: 'prompt-morning',
    prompt: 'Describe your ideal weekend morning from the moment you wake up.',
    starters: [
      'On a perfect weekend morning, I usually...',
      'The best part of my morning is...',
      'After that, I like to spend some time...',
    ],
    helperWords: ['peaceful', 'breakfast', 'unhurried', 'sunlight', 'recharge'],
  },
  {
    id: 'prompt-skill',
    prompt: 'Talk about one skill you want to improve this year and why it matters to you.',
    starters: [
      'One skill I really want to get better at is...',
      'It matters to me because...',
      'To practice it consistently, I plan to...',
    ],
    helperWords: ['consistent', 'confidence', 'milestone', 'practical', 'progress'],
  },
  {
    id: 'prompt-meal',
    prompt: 'Explain how to make your favorite comfort food or drink step by step.',
    starters: [
      'My favorite comfort food is...',
      'First, you start by preparing...',
      'The secret that makes it taste great is...',
    ],
    helperWords: ['ingredients', 'simmer', 'flavor', 'aroma', 'homemade'],
  },
  {
    id: 'prompt-advice',
    prompt: 'What advice would you give to your younger self from five years ago?',
    starters: [
      'If I could talk to myself five years ago, I would say...',
      'Back then, I worried too much about...',
      'Looking back now, I realize that...',
    ],
    helperWords: ['patience', 'mistake', 'perspective', 'grateful', 'lesson'],
  },
  {
    id: 'prompt-place',
    prompt: 'Describe a place in your city or hometown that always makes you feel relaxed.',
    starters: [
      'Whenever I need a break, I love going to...',
      'What makes this place special is...',
      'You can usually hear and see...',
    ],
    helperWords: ['atmosphere', 'familiar', 'crowded', 'breeze', 'corner'],
  },
  {
    id: 'prompt-tech',
    prompt: 'Do smartphones make our daily lives easier or more distracting? Explain your view.',
    starters: [
      'In my opinion, smartphones are helpful when...',
      'On the other hand, they become distracting because...',
      'One habit that helps me stay balanced is...',
    ],
    helperWords: ['convenient', 'notifications', 'attention', 'boundary', 'balance'],
  },
  {
    id: 'prompt-movie',
    prompt: 'Recommend a movie, book, or show you enjoyed without spoiling the ending.',
    starters: [
      'Recently, I really enjoyed watching or reading...',
      'The story follows a character who...',
      'I recommend it because...',
    ],
    helperWords: ['compelling', 'character', 'pacing', 'memorable', 'twist'],
  },
  {
    id: 'prompt-work',
    prompt: 'Describe a small problem you solved recently and how you handled it.',
    starters: [
      'A few days ago, I ran into a problem with...',
      'At first I felt stuck, so I decided to...',
      'In the end, the solution worked because...',
    ],
    helperWords: ['approach', 'calmly', 'adjust', 'outcome', 'reliable'],
  },
];
